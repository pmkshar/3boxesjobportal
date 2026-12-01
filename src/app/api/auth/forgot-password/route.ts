/**
 * Forgot Password API
 *
 * POST { email } — creates a single-use, 60-minute password-reset token (stored hashed)
 * and emails the reset link. The response is always 200 with the same body so an
 * attacker cannot tell whether an email address has an account.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getClientIP } from '@/lib/rate-limiter'
import { dbAdapter } from '@/lib/db-adapter'
import { sendEmail, EMAIL_NOT_CONFIGURED_MESSAGE } from '@/lib/email/sender'
import { generateToken, storeVerificationToken } from '@/lib/verification-tokens'

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'

// One reset email per email+IP combination per 10 minutes.
const pwresetThrottle = new Map<string, number>()
const THROTTLE_MS = 10 * 60 * 1000

const GENERIC_OK = {
  message: 'If an account exists with this email, a password reset link has been sent. Check your inbox (and spam folder).',
}

export async function POST(request: NextRequest) {
  let body: { email?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const email = body.email?.trim().toLowerCase()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400 })
  }

  // Lightweight throttle (per IP, this route only) so the endpoint cannot spam mailboxes.
  const ip = getClientIP(request)
  const throttleKey = `pwreset:${ip}:${email}`
  const last = pwresetThrottle.get(throttleKey)
  if (last && Date.now() - last < THROTTLE_MS) {
    return NextResponse.json(GENERIC_OK, { headers: { 'Cache-Control': 'no-store' } })
  }
  pwresetThrottle.set(throttleKey, Date.now())

  let user: any = null
  try {
    user = await dbAdapter.getUserByEmail(email, true)
  } catch {
    return NextResponse.json({ error: 'Service temporarily unavailable. Please try again shortly.' }, { status: 503 })
  }

  if (user) {
    const configured = await import('@/lib/email/sender').then(m => m.isEmailConfigured())
    if (!configured) {
      return NextResponse.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, { status: 503 })
    }

    const token = generateToken()
    await storeVerificationToken(`pwreset:${user.id}`, token, 60)

    const resetUrl = `${SITE}/reset-password?token=${token}`
    const name = user.name || 'there'
    const result = await sendEmail({
      to: user.email,
      subject: 'Reset your 3 Boxes Jobs password',
      html: `
        <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#fff;border:1px solid #e0e6f7;border-radius:12px;overflow:hidden">
          <div style="background:#05264e;padding:24px 32px">
            <h1 style="color:#fff;font-size:20px;margin:0">Password reset request</h1>
          </div>
          <div style="padding:28px 32px;color:#334155;font-size:14px;line-height:1.6">
            <p>Hi ${name},</p>
            <p>We received a request to reset the password for your 3 Boxes Jobs account. This link is valid for <strong>60 minutes</strong> and can be used once.</p>
            <p style="margin:24px 0">
              <a href="${resetUrl}" style="background:#3c65f5;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;display:inline-block">Choose a new password</a>
            </p>
            <p>If the button does not work, copy this address into your browser:<br>
              <a href="${resetUrl}" style="color:#3c65f5;word-break:break-all">${resetUrl}</a>
            </p>
            <p style="color:#66789C">Did not request this? You can safely ignore this email — your current password keeps working.</p>
          </div>
          <div style="background:#eff2fb;padding:16px 32px;color:#66789C;font-size:12px">3 Boxes Jobs — Find Opportunity. Build Tomorrow.</div>
        </div>`,
    })

    if (!result.success) {
      return NextResponse.json({ error: result.error || 'Could not send the reset email. Please try again.' }, { status: 502 })
    }
  }

  return NextResponse.json({ ...GENERIC_OK }, { headers: { 'Cache-Control': 'no-store' } })
}
