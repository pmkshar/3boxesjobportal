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

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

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

    const accessToken = await generateAccessToken({ id: user.id, email: user.email, role: user.role })
    const refreshToken = await generateRefreshToken({ id: user.id, email: user.email, role: user.role })

    try {
      await dbAdapter.updateUser(user.id, { lastLoginAt: new Date().toISOString(), failedLoginAttempts: 0, lockedUntil: null })
    } catch { /* non-critical */ }

    return sessionResponse({ ...user, twoFactorEnabled: true }, accessToken, refreshToken)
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

    return NextResponse.json({ error: result.error, ...warning }, { status: result.status || 401 })
  }

  const user = result.user

  // Reset failed attempts on successful password check
  try {
    await dbAdapter.updateUser(user.id, { failedLoginAttempts: 0, lockedUntil: null })
  } catch { /* non-critical */ }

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

  try {
    await dbAdapter.updateUser(user.id, { lastLoginAt: new Date().toISOString() })
  } catch { /* non-critical */ }

  return sessionResponse(user, accessToken, refreshToken)
}
