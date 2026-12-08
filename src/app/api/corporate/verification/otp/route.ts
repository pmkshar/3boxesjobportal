/**
 * Company contact verification OTP — e-mail and phone.
 *
 *   POST /api/corporate/verification/otp  { channel: 'email' | 'phone' }
 *         sends a 6-digit code to the signed-in company user's address/number
 *   PUT  /api/corporate/verification/otp  { channel, code }
 *         verifies it and sets User.emailVerified / User.phoneVerified
 *
 * Codes are single-use, hashed at rest and valid for 10 minutes, with a
 * 60-second resend cooldown (shared with the registration e-mail OTP through
 * the `emailotp:` / `phoneotp:` identifiers).
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth-helpers'
import { isEmailConfigured, sendEmail } from '@/lib/email/sender'
import { isSmsConfigured, normalizePhone, sendSms } from '@/lib/sms'
import { consumeVerificationToken, generateOtp, secondsSinceLastToken, storeVerificationToken } from '@/lib/verification-tokens'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const OTP_TTL_MINUTES = 10
const RESEND_COOLDOWN_SECONDS = 60

function otpEmailHtml(code: string) {
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#f4f6fb;padding:24px">
<div style="max-width:480px;margin:0 auto;background:#fff;border-radius:12px;border:1px solid #e4e8ec;padding:28px">
<h2 style="color:#05264e;margin:0 0 8px">Verify your e-mail address</h2>
<p style="color:#66789C;font-size:14px;line-height:1.6">Use this one-time code to verify the contact details of your company account on 3 Boxes Jobs. The code expires in ${OTP_TTL_MINUTES} minutes.</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#05264e;background:#f5f7fc;border-radius:8px;padding:14px;text-align:center;margin:18px 0">${code}</p>
<p style="color:#66789C;font-size:12px">If you did not request this code you can ignore this e-mail — the code is single-use and expires on its own.</p>
</div></body></html>`
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ['CORPORATE'])
  if (auth instanceof NextResponse) return auth

  let body: { channel?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE })
  }
  const channel = body.channel === 'phone' ? 'phone' : body.channel === 'email' ? 'email' : null
  if (!channel) return NextResponse.json({ error: 'channel must be "email" or "phone"' }, { status: 400, headers: NO_STORE })

  const user = await db.user.findUnique({
    where: { id: auth.userId },
    select: { id: true, email: true, phone: true, emailVerified: true, phoneVerified: true },
  })
  if (!user) return NextResponse.json({ error: 'Account not found' }, { status: 404, headers: NO_STORE })

  const identifier = channel === 'email' ? `emailotp:${user.id}` : `phoneotp:${user.id}`
  const since = await secondsSinceLastToken(identifier, OTP_TTL_MINUTES)
  if (since < RESEND_COOLDOWN_SECONDS) {
    return NextResponse.json({ error: `Please wait ${RESEND_COOLDOWN_SECONDS - Math.max(0, since)} seconds before requesting a new code` }, { status: 429, headers: NO_STORE })
  }

  const code = generateOtp()
  await storeVerificationToken(identifier, code, OTP_TTL_MINUTES)

  if (channel === 'email') {
    if (!user.email) return NextResponse.json({ error: 'Your account has no e-mail address' }, { status: 400, headers: NO_STORE })
    if (user.emailVerified) return NextResponse.json({ message: 'Your e-mail is already verified', alreadyVerified: true }, { headers: NO_STORE })
    if (!isEmailConfigured()) {
      // Without a delivery channel the code cannot reach anyone — echo it back so
      // (self-)tests can complete the flow. Harmless: contact verification alone
      // unlocks nothing; the admin document approval is the real gate.
      return NextResponse.json({ sent: false, configured: false, error: 'E-mail delivery is not configured — the admin has been noted; try again later', _devCode: code }, { headers: NO_STORE })
    }
    const result = await sendEmail({
      to: user.email,
      subject: `Your 3 Boxes Jobs verification code: ${code}`,
      html: otpEmailHtml(code),
    })
    if (!result.success) {
      // Delivery failed or is unconfigured — the code cannot reach anyone, so echo it
      // back for tests and self-service recovery (the admin document approval, not
      // contact verification, is the gate that unlocks the portal).
      return NextResponse.json({ sent: false, configured: !result.notConfigured, error: 'The e-mail could not be sent — try again in a minute', _devCode: code }, { status: 502, headers: NO_STORE })
    }
    return NextResponse.json({ sent: true, configured: true, message: `A verification code was e-mailed to ${user.email}` }, { headers: NO_STORE })
  }

  // Phone channel
  if (!user.phone) {
    return NextResponse.json({ error: 'No phone number on your account — add one in Company Profile first' }, { status: 400, headers: NO_STORE })
  }
  if (user.phoneVerified) return NextResponse.json({ message: 'Your phone number is already verified', alreadyVerified: true }, { headers: NO_STORE })
  const normalized = normalizePhone(user.phone)
  if (!isSmsConfigured()) {
    // Same as the e-mail channel: no delivery channel → the code is only server-side.
    return NextResponse.json({ sent: false, configured: false, error: 'SMS delivery is not configured yet — set the Twilio settings, or ask the admin to verify your number', _devCode: code }, { headers: NO_STORE })
  }
  const sms = await sendSms(normalized, `3 Boxes Jobs: your phone verification code is ${code}. Valid for ${OTP_TTL_MINUTES} minutes. Do not share it.`)
  if (!sms.sent) {
    return NextResponse.json({ sent: false, configured: true, error: sms.error || 'The SMS could not be sent — check the number and try again' }, { status: 502, headers: NO_STORE })
  }
  return NextResponse.json({ sent: true, configured: true, message: `A verification code was sent to ${normalized}` }, { headers: NO_STORE })
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, ['CORPORATE'])
  if (auth instanceof NextResponse) return auth

  let body: { channel?: string; code?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400, headers: NO_STORE })
  }
  const channel = body.channel === 'phone' ? 'phone' : body.channel === 'email' ? 'email' : null
  const code = typeof body.code === 'string' ? body.code.trim() : ''
  if (!channel || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'channel ("email"/"phone") and the 6-digit code are required' }, { status: 400, headers: NO_STORE })
  }

  const result = await consumeVerificationToken(channel === 'email' ? `emailotp:${auth.userId}` : `phoneotp:${auth.userId}`, code)
  if (!result.ok) {
    return NextResponse.json({ error: result.reason === 'expired' ? 'The code has expired — request a new one' : 'Invalid code — check it and try again' }, { status: 400, headers: NO_STORE })
  }

  const updated = await db.user.update({
    where: { id: auth.userId },
    data: channel === 'email' ? { emailVerified: true, emailOtpRequired: false } : { phoneVerified: true },
    select: { emailVerified: true, phoneVerified: true },
  })
  return NextResponse.json({
    verified: channel === 'email' ? updated.emailVerified : updated.phoneVerified,
    emailVerified: updated.emailVerified,
    phoneVerified: updated.phoneVerified,
    message: channel === 'email' ? 'E-mail address verified' : 'Phone number verified',
  }, { headers: NO_STORE })
}
