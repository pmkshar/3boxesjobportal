/**
 * Login API — with 2FA, rate limiting, account lockout, and JWT
 *
 * Flow:
 * 1. Check rate limit (IP-based)
 * 2. Check account lockout
 * 3. Verify email + password against the database
 * 4. If 2FA enabled → return { requires2FA: true, tempToken } (step 1 done)
 * 5. If 2FA NOT enabled → return full access token + user data (login complete)
 *
 * For 2FA step 2, client POSTs /api/auth/login with { tempToken, otp }
 *
 * Accounts live only in the database. When it cannot be reached the route answers
 * 503 — there is no fallback account.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import {
  generateAccessToken, generateRefreshToken,
  verifyToken, verifyTwoFactorToken,
  checkLockoutStatus, shouldLockAccount, getLockoutExpiry,
} from '@/lib/auth'
import { checkRateLimit, getClientIP } from '@/lib/rate-limiter'
import { db } from '@/lib/db'
import { resolveLoginGeo, formatGeoLabel } from '@/lib/ip-geo'
import { withLoginActivityTable, withUserVerificationColumns } from '@/lib/db-selfheal'
import { audit, auditIpFromRequest, auditUserAgentFromRequest } from '@/lib/audit'
import { isEmailConfigured, sendEmail } from '@/lib/email/sender'
import { claimFirstSignIn, notifyFirstSignIn } from '@/lib/first-login'

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'

/**
 * Record where this login came from: one LoginActivity row (IP, city/country resolved
 * automatically from the connection, device parsed from the user agent) plus the
 * last-login columns on the user. When the city differs from the previous login an
 * alert email is queued. Best effort — never blocks or fails the login.
 */
async function recordLoginActivity(user: { id: string; email: string; name: string; lastLoginCity?: string | null; lastLoginCountry?: string | null }, request: NextRequest) {
  try {
    const geo = await resolveLoginGeo(request)
    await withLoginActivityTable(async () => {
      await db.loginActivity.create({
        data: {
          userId: user.id,
          ip: geo.ip,
          city: geo.city,
          region: geo.region,
          country: geo.country,
          device: geo.device,
          browser: geo.browser,
          os: geo.os,
          userAgent: geo.userAgent,
        },
      })
    })
    await withUserVerificationColumns(async () => {
      await db.user.update({
        where: { id: user.id },
        data: { lastLoginIp: geo.ip, lastLoginCity: geo.city, lastLoginCountry: geo.country },
      })
    })

    // New-location alert: only when a previous login location is known and changed.
    const previousLabel = [user.lastLoginCity, user.lastLoginCountry].filter(Boolean).join(', ')
    const currentLabel = formatGeoLabel(geo)
    if (previousLabel && previousLabel !== currentLabel && (await isEmailConfigured())) {
      const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
      await sendEmail({
        to: user.email,
        subject: 'New login location detected — 3 Boxes Jobs',
        html: `
          <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#fff;border:1px solid #e0e6f7;border-radius:12px;overflow:hidden">
            <div style="background:#05264e;padding:24px 32px"><h1 style="color:#fff;font-size:20px;margin:0">New login location detected</h1></div>
            <div style="padding:28px 32px;color:#334155;font-size:14px;line-height:1.6">
              <p>Hi ${user.name},</p>
              <p>Your 3 Boxes Jobs account was just accessed from a location we have not seen before:</p>
              <ul style="line-height:1.9">
                <li><strong>Location:</strong> ${currentLabel}</li>
                <li><strong>Device:</strong> ${geo.device || 'Unknown'} — ${geo.browser || 'Unknown browser'} on ${geo.os || 'Unknown OS'}</li>
                <li><strong>Time (IST):</strong> ${when}</li>
              </ul>
              <p>If this was you, no action is needed. If you do not recognise this login, please reset your password immediately from the login page and enable two-factor authentication in your profile.</p>
            </div>
            <div style="background:#eff2fb;padding:16px 32px;color:#66789C;font-size:12px">3 Boxes Jobs — Find Opportunity. Build Tomorrow.</div>
          </div>`,
      })
    }
  } catch (error) {
    console.error('Login activity recording failed (non-blocking):', error)
  }
}

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

/**
 * `firstLogin` tells the client this is the account's first sign-in (it then asks for a new
 * password and a quick feedback); `hasPassword` is false only for accounts that sign in
 * without one.
 */
function sessionResponse(user: any, accessToken: string, refreshToken: string) {
  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatar: user.avatar,
      phone: user.phone,
      location: user.location,
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
      mustChangePassword: Boolean(user.mustChangePassword),
      firstLogin: Boolean(user.firstLogin),
      hasPassword: user.hasPassword !== false,
    },
    token: accessToken,
    refreshToken,
    expiresIn: '24h',
  }, { headers: NO_STORE })
}

export async function POST(request: NextRequest) {
  let body: { email?: string; password?: string; tempToken?: string; otp?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request. Please try again.' }, { status: 400 })
  }
  const { email, password, tempToken, otp } = body

  // ─── Step 2: 2FA OTP Verification ──────────────────────────
  if (tempToken && otp) {
    const payload = await verifyToken(tempToken)
    if (!payload || payload.type !== 'access') {
      return NextResponse.json({ error: 'Invalid or expired session. Please start login again.' }, { status: 401 })
    }

    const result = await dbAdapter.getUserProfile(payload.userId, { includePrivate: true })
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 404 })
    }
    const user = result.user

    if (!user) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404 })
    }
    if (!user.isActive) {
      return NextResponse.json({ error: 'Account is deactivated' }, { status: 403 })
    }
    if (!user.twoFactorEnabled || !user.twoFactorSecret) {
      return NextResponse.json({ error: '2FA is not enabled for this account' }, { status: 400 })
    }

    if (!verifyTwoFactorToken(user.twoFactorSecret, otp)) {
      return NextResponse.json({ error: 'Invalid OTP code. Please enter a fresh 6-digit code from your authenticator app.' }, { status: 400 })
    }

    // Email confirmation gate (self-registered accounts).
    if (user.emailOtpRequired && !user.emailVerified) {
      return NextResponse.json(
        { requiresEmailVerification: true, email: user.email, error: 'Please confirm your email address before signing in. Enter the 6-digit code we emailed you.' },
        { status: 403, headers: NO_STORE }
      )
    }

    const accessToken = await generateAccessToken({ id: user.id, email: user.email, role: user.role })
    const refreshToken = await generateRefreshToken({ id: user.id, email: user.email, role: user.role })

    // Claimed before lastLoginAt is written anywhere else, so a first sign-in is detected exactly once.
    const firstLogin = await claimFirstSignIn(user.id)
    if (firstLogin) notifyFirstSignIn(user.id, '2fa', request)

    try {
      await dbAdapter.updateUser(user.id, { lastLoginAt: new Date().toISOString(), failedLoginAttempts: 0, lockedUntil: null })
    } catch { /* non-critical */ }
    void recordLoginActivity({ id: user.id, email: user.email, name: user.name, lastLoginCity: user.lastLoginCity, lastLoginCountry: user.lastLoginCountry }, request)
    audit({
      actorEmail: user.email, actorName: user.name, actorRole: user.role,
      action: 'LOGIN', entityType: 'session', entityLabel: 'Signed in (2FA)',
      ip: auditIpFromRequest(request), userAgent: auditUserAgentFromRequest(request),
    })

    return sessionResponse({ ...user, twoFactorEnabled: true, firstLogin, hasPassword: true }, accessToken, refreshToken)
  }

  // ─── Step 1: Email + Password Login ──────────────────────────
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password are required' }, { status: 400 })
  }

  const rateLimitResult = checkRateLimit(getClientIP(request))
  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      { error: rateLimitResult.message },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(rateLimitResult.retryAfterMs / 1000)) } }
    )
  }
  const warning = rateLimitResult.message ? { warning: rateLimitResult.message } : {}

  // A locked account is refused before the password is checked, so the lock cannot be waited out by guessing.
  let lockout: ReturnType<typeof checkLockoutStatus> | null = null
  try {
    const account = await dbAdapter.getUserByEmail(email)
    if (account) {
      lockout = checkLockoutStatus(account.failedLoginAttempts || 0, account.lockedUntil ? new Date(account.lockedUntil) : null)
      if (lockout.isLocked) {
        return NextResponse.json({ error: lockout.message, ...warning }, { status: 403 })
      }
    }
  } catch (lookupError) {
    console.error('Login lockout check failed:', lookupError)
    return NextResponse.json({ error: 'Login is temporarily unavailable. Please try again in a moment.' }, { status: 503 })
  }

  let result: any
  try {
    result = await dbAdapter.authenticateUser(email, password)
  } catch (adapterError) {
    console.error('DB adapter login failed:', adapterError)
    return NextResponse.json({ error: 'Login is temporarily unavailable. Please try again in a moment.' }, { status: 503 })
  }

  if (result.error) {
    if (result.status === 503) {
      return NextResponse.json({ error: 'Login is temporarily unavailable. Please try again in a moment.' }, { status: 503 })
    }

    // Increment failed attempts
    if (result.status === 401) {
      try {
        const account = await dbAdapter.getUserByEmail(email)
        if (account) {
          const newFailedAttempts = (account.failedLoginAttempts || 0) + 1
          const lockoutUpdate: Record<string, unknown> = { failedLoginAttempts: newFailedAttempts }
          if (shouldLockAccount(newFailedAttempts)) {
            lockoutUpdate.lockedUntil = getLockoutExpiry().toISOString()
          }
          await dbAdapter.updateUser(account.id, lockoutUpdate)
        }
      } catch { /* non-critical */ }
    }

    audit({
      actorEmail: email, actorRole: null,
      action: 'LOGIN_FAILED', entityType: 'session', entityLabel: 'Wrong password or unknown account',
      details: result.error || 'Invalid credentials',
      ip: auditIpFromRequest(request), userAgent: auditUserAgentFromRequest(request),
    })
    return NextResponse.json({ error: result.error, ...warning }, { status: result.status || 401 })
  }

  const user = result.user

  // Reset failed attempts on successful password check
  try {
    await dbAdapter.updateUser(user.id, { failedLoginAttempts: 0, lockedUntil: null })
  } catch { /* non-critical */ }

  // Email confirmation gate: self-registered accounts must verify by OTP first.
  // authenticateUser returns a subset of columns, so read the verification flags directly.
  try {
    const full = await dbAdapter.getUserByEmail(user.email, true)
    if (full && full.emailOtpRequired && !full.emailVerified) {
      return NextResponse.json(
        { requiresEmailVerification: true, email: user.email, error: 'Please confirm your email address before signing in. Enter the 6-digit code we emailed you.' },
        { status: 403, headers: NO_STORE }
      )
    }
  } catch { /* gate is best effort — if the lookup fails, proceed with login */ }

  if (user.twoFactorEnabled && user.twoFactorVerified) {
    const tempToken = await generateAccessToken({ id: user.id, email: user.email, role: user.role })

    return NextResponse.json({
      requires2FA: true,
      tempToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
      message: 'Two-factor authentication is enabled. Please enter the 6-digit code from your authenticator app.',
    }, { headers: NO_STORE })
  }

  const accessToken = await generateAccessToken({ id: user.id, email: user.email, role: user.role })
  const refreshToken = await generateRefreshToken({ id: user.id, email: user.email, role: user.role })

  // Claimed before lastLoginAt is written anywhere else, so a first sign-in is detected exactly once.
  const firstLogin = await claimFirstSignIn(user.id)
  if (firstLogin) notifyFirstSignIn(user.id, 'password', request)

  try {
    await dbAdapter.updateUser(user.id, { lastLoginAt: new Date().toISOString() })
  } catch { /* non-critical */ }
  void recordLoginActivity({ id: user.id, email: user.email, name: user.name, lastLoginCity: user.lastLoginCity, lastLoginCountry: user.lastLoginCountry }, request)
  audit({
    actorEmail: user.email, actorName: user.name, actorRole: user.role,
    action: 'LOGIN', entityType: 'session', entityLabel: 'Signed in',
    ip: auditIpFromRequest(request), userAgent: auditUserAgentFromRequest(request),
  })

  return sessionResponse({ ...user, firstLogin, hasPassword: true }, accessToken, refreshToken)
}
