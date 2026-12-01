/**
 * Email Confirmation with OTP
 *
 * POST { email }         — send a 6-digit OTP to the email address (signup confirmation
 *                          and re-requests). Throttled to one email per minute.
 * PUT  { email, otp }    — verify the code; marks the address verified and clears the
 *                          signup gate, then sends the welcome email.
 *
 * Self-registered accounts get emailOtpRequired=true at signup; /api/auth/login refuses
 * them until this verification succeeds. Invited/admin-created accounts are unaffected.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { dbAdapter } from '@/lib/db-adapter'
import { sendEmail, isEmailConfigured, EMAIL_NOT_CONFIGURED_MESSAGE } from '@/lib/email/sender'
import { generateOtp, storeVerificationToken, consumeVerificationToken, secondsSinceLastToken } from '@/lib/verification-tokens'
import { withUserVerificationColumns } from '@/lib/db-selfheal'
import { sendWelcomeEmailQuietly } from '@/lib/email/welcome'

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'
const OTP_TTL_MINUTES = 10
const RESEND_THROTTLE_SECONDS = 60

function otpEmailHtml(code: string, name: string): string {
  return `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#fff;border:1px solid #e0e6f7;border-radius:12px;overflow:hidden">
      <div style="background:#05264e;padding:24px 32px">
        <h1 style="color:#fff;font-size:20px;margin:0">Confirm your email</h1>
      </div>
      <div style="padding:28px 32px;color:#334155;font-size:14px;line-height:1.6">
        <p>Hi ${name},</p>
        <p>Welcome to 3 Boxes Jobs! Use this one-time code to confirm your email address. It is valid for <strong>10 minutes</strong>.</p>
        <p style="margin:24px 0;text-align:center">
          <span style="display:inline-block;background:#eff2fb;border:1px solid #e0e6f7;border-radius:10px;padding:14px 28px;font-size:30px;font-weight:bold;letter-spacing:8px;color:#05264e">${code}</span>
        </p>
        <p style="color:#66789C">Did not sign up? You can safely ignore this email — no account will be confirmed without the code.</p>
      </div>
      <div style="background:#eff2fb;padding:16px 32px;color:#66789C;font-size:12px">3 Boxes Jobs — Find Opportunity. Build Tomorrow.</div>
    </div>`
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

  if (!(await isEmailConfigured())) {
    return NextResponse.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, { status: 503 })
  }

  let user: any = null
  try {
    user = await dbAdapter.getUserByEmail(email, true)
  } catch {
    return NextResponse.json({ error: 'Service temporarily unavailable. Please try again shortly.' }, { status: 503 })
  }

  if (!user) {
    // Do not reveal whether the address is registered.
    return NextResponse.json({ message: 'If this address needs confirmation, a code has been sent.' }, { headers: { 'Cache-Control': 'no-store' } })
  }
  if (user.emailVerified) {
    return NextResponse.json({ message: 'This email address is already confirmed. You can sign in.' }, { headers: { 'Cache-Control': 'no-store' } })
  }

  const identifier = `emailotp:${user.id}`
  const since = await secondsSinceLastToken(identifier, OTP_TTL_MINUTES)
  if (since !== Infinity && since < RESEND_THROTTLE_SECONDS) {
    return NextResponse.json(
      { error: `Please wait ${RESEND_THROTTLE_SECONDS - since} seconds before requesting a new code.` },
      { status: 429 }
    )
  }

  const code = generateOtp()
  await storeVerificationToken(identifier, code, OTP_TTL_MINUTES)

  const result = await sendEmail({
    to: user.email,
    subject: `Your 3 Boxes Jobs verification code: ${code}`,
    html: otpEmailHtml(code, user.name || 'there'),
  })
  if (!result.success) {
    return NextResponse.json({ error: result.error || 'Could not send the verification email. Please try again.' }, { status: 502 })
  }

  return NextResponse.json(
    { message: `A 6-digit code was sent to ${user.email}. It is valid for 10 minutes.` },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function PUT(request: NextRequest) {
  let body: { email?: string; otp?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const email = body.email?.trim().toLowerCase()
  const otp = body.otp?.trim()
  if (!email || !otp || !/^\d{6}$/.test(otp)) {
    return NextResponse.json({ error: 'Please enter the 6-digit code sent to your email' }, { status: 400 })
  }

  let user: any = null
  try {
    user = await dbAdapter.getUserByEmail(email, true)
  } catch {
    return NextResponse.json({ error: 'Service temporarily unavailable. Please try again shortly.' }, { status: 503 })
  }
  if (!user) {
    return NextResponse.json({ error: 'Invalid code. Please check the code and try again.' }, { status: 400 })
  }

  const result = await consumeVerificationToken(`emailotp:${user.id}`, otp)
  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason === 'expired' ? 'This code has expired. Please request a new one.' : 'Invalid code. Please check the code and try again.' },
      { status: 400 }
    )
  }

  // emailOtpRequired may be new in this environment — create the column on first use.
  await withUserVerificationColumns(async () => {
    await db.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailOtpRequired: false },
    })
  })

  // Now that the address is confirmed, send the welcome email (best effort).
  sendWelcomeEmailQuietly(
    { id: user.id, name: user.name, email: user.email, role: user.role },
    { loginUrl: `${SITE}/login`, selfRegistered: true },
  )

  return NextResponse.json(
    { message: 'Email confirmed! Your account is ready — please sign in.' },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
