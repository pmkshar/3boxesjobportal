/**
 * Phone Number Confirmation with OTP
 *
 * POST { phone }  — (authenticated) send a 6-digit OTP by SMS to confirm the number.
 *                   Throttled to one SMS per minute; needs Twilio env vars.
 * PUT  { otp }    — (authenticated) verify the code; stores the number as verified.
 * GET             — (authenticated) current phone + verification status.
 *
 * Authentication: Bearer access token (the JWT issued by /api/auth/login).
 * In development without Twilio, the code is returned in the response so the flow can
 * be tested; in production the request fails with a clear configuration error instead.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { verifyToken } from '@/lib/auth'
import { generateOtp, storeVerificationToken, consumeVerificationToken, secondsSinceLastToken } from '@/lib/verification-tokens'
import { normalizePhone, sendSms, isSmsConfigured } from '@/lib/sms'
import { withUserVerificationColumns } from '@/lib/db-selfheal'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const OTP_TTL_MINUTES = 10
const RESEND_THROTTLE_SECONDS = 60

async function requireUser(request: NextRequest) {
  const header = request.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) return null
  const payload = await verifyToken(header.slice(7).trim())
  if (!payload || payload.type !== 'access') return null
  try {
    const result = await dbAdapter.getUserProfile(payload.userId, { includePrivate: true })
    if (result.error || !result.user) return null
    return result.user
  } catch {
    return null
  }
}

export async function GET(request: NextRequest) {
  const user = await requireUser(request)
  if (!user) return NextResponse.json({ error: 'Please sign in to manage your phone number.' }, { status: 401 })
  return NextResponse.json(
    { phone: user.phone || null, phoneVerified: Boolean(user.phoneVerified), smsConfigured: isSmsConfigured() },
    { headers: NO_STORE }
  )
}

export async function POST(request: NextRequest) {
  const user = await requireUser(request)
  if (!user) return NextResponse.json({ error: 'Please sign in to manage your phone number.' }, { status: 401 })

  let body: { phone?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const phone = normalizePhone(body.phone || '')
  if (!/^\+\d{10,15}$/.test(phone)) {
    return NextResponse.json({ error: 'Please enter a valid mobile number (with country code, e.g. +91…)' }, { status: 400 })
  }

  if (!isSmsConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json(
        { error: 'SMS delivery is not configured yet. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER in Vercel.' },
        { status: 503 }
      )
    }
  }

  const identifier = `phoneotp:${user.id}`
  const since = await secondsSinceLastToken(identifier, OTP_TTL_MINUTES)
  if (since !== Infinity && since < RESEND_THROTTLE_SECONDS) {
    return NextResponse.json({ error: `Please wait ${RESEND_THROTTLE_SECONDS - since} seconds before requesting a new code.` }, { status: 429 })
  }

  const code = generateOtp()
  await storeVerificationToken(identifier, code, OTP_TTL_MINUTES)

  if (isSmsConfigured()) {
    const sms = await sendSms(phone, `3 Boxes Jobs: your verification code is ${code}. It is valid for 10 minutes. Do not share it with anyone.`)
    if (!sms.sent) {
      return NextResponse.json({ error: sms.error || 'Could not send the SMS. Please try again.' }, { status: 502 })
    }
    return NextResponse.json({ message: `A 6-digit code was sent to ${phone}. It is valid for 10 minutes.` }, { headers: NO_STORE })
  }

  // Development without a provider: return the code so the flow stays testable.
  return NextResponse.json(
    { message: 'SMS is not configured (development).', devCode: code },
    { headers: NO_STORE }
  )
}

export async function PUT(request: NextRequest) {
  const user = await requireUser(request)
  if (!user) return NextResponse.json({ error: 'Please sign in to manage your phone number.' }, { status: 401 })

  let body: { otp?: string; phone?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const otp = body.otp?.trim()
  if (!otp || !/^\d{6}$/.test(otp)) {
    return NextResponse.json({ error: 'Please enter the 6-digit code sent by SMS' }, { status: 400 })
  }

  const result = await consumeVerificationToken(`phoneotp:${user.id}`, otp)
  if (!result.ok) {
    return NextResponse.json(
      { error: result.reason === 'expired' ? 'This code has expired. Please request a new one.' : 'Invalid code. Please check the code and try again.' },
      { status: 400 }
    )
  }

  // The number being verified is the one from the most recent POST — trust the pending
  // request phone if provided, else the number already on the account.
  const phone = body.phone ? normalizePhone(body.phone) : (user.phone || null)

  await withUserVerificationColumns(async () => {
    await dbAdapter.updateUser(user.id, { phoneVerified: true, ...(phone ? { phone } : {}) })
  })

  return NextResponse.json({ message: 'Your mobile number is confirmed.', phone, phoneVerified: true }, { headers: NO_STORE })
}
