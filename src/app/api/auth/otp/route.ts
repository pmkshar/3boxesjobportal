/**
 * OTP Login API
 *
 * POST: Send a 6-digit OTP to the user's phone number
 *       - Generates a random 6-digit code
 *       - Stores it in the VerificationToken table (via Prisma)
 *       - In production, sends via SMS service (placeholder for now)
 *
 * PUT: Verify OTP and log the user in
 *      - Looks up the token in VerificationToken
 *      - If valid and not expired, authenticates the user
 *      - Returns JWT token + user data (same format as /api/auth/login)
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { generateAccessToken, generateRefreshToken } from '@/lib/auth'
import { claimFirstSignIn, notifyFirstSignIn } from '@/lib/first-login'
import { isSmsConfigured, sendSms } from '@/lib/sms'

// In-memory OTP store for development (when SMS is not configured)
// In production, replace with actual SMS sending via Twilio, AWS SNS, etc.
const otpStore = new Map<string, { code: string; expiresAt: number; attempts: number }>()

// OTP configuration
const OTP_EXPIRY_SECONDS = 5 * 60 // 5 minutes
const OTP_MAX_ATTEMPTS = 3

/**
 * Generate a random 6-digit OTP code
 */
function generateOtpCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString()
}

/**
 * POST /api/auth/otp — Send OTP to phone number
 */
export async function POST(request: NextRequest) {
  try {
    const { phone } = await request.json()

    if (!phone || typeof phone !== 'string') {
      return NextResponse.json(
        { error: 'Phone number is required' },
        { status: 400 }
      )
    }

    // Normalize phone number (remove spaces, dashes, etc.)
    const normalizedPhone = phone.replace(/[\s\-()]/g, '')

    // Check if user exists with this phone number
    const user = await db.user.findFirst({
      where: { phone: normalizedPhone },
    })

    if (!user) {
      // For security, don't reveal whether the phone number exists
      // But for demo/development, be more helpful
      if (process.env.NODE_ENV === 'development') {
        return NextResponse.json(
          { error: 'No account found with this phone number. Please register first.' },
          { status: 404 }
        )
      }
      // In production, still return success to prevent phone number enumeration
      return NextResponse.json(
        { message: 'If an account exists with this phone number, an OTP has been sent.' },
        { status: 200 }
      )
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Your account has been deactivated. Please contact support.' },
        { status: 403 }
      )
    }

    // Check rate limiting (prevent OTP spam)
    const existing = otpStore.get(normalizedPhone)
    if (existing && existing.expiresAt > Date.now()) {
      const remainingSeconds = Math.ceil((existing.expiresAt - Date.now()) / 1000)
      if (remainingSeconds > OTP_EXPIRY_SECONDS - 30) {
        // Allow resend after 30 seconds
        return NextResponse.json(
          { error: `Please wait ${remainingSeconds - (OTP_EXPIRY_SECONDS - 30)} seconds before requesting a new OTP` },
          { status: 429 }
        )
      }
    }

    // Generate OTP code
    const code = generateOtpCode()
    const expiresAt = Date.now() + OTP_EXPIRY_SECONDS * 1000

    // Store OTP (in-memory for now; in production, use VerificationToken table + SMS)
    otpStore.set(normalizedPhone, { code, expiresAt, attempts: 0 })

    // Also store in the database (VerificationToken table) for persistence
    try {
      // Clean up any existing tokens for this phone number
      await db.verificationToken.deleteMany({
        where: { identifier: `otp:${normalizedPhone}` },
      })

      await db.verificationToken.create({
        data: {
          identifier: `otp:${normalizedPhone}`,
          token: code,
          expires: new Date(expiresAt),
        },
      })
    } catch (dbError) {
      // Fallback to in-memory only if database write fails
      console.warn('Failed to store OTP in database, using in-memory only:', dbError)
    }

    // Send OTP via SMS (placeholder — replace with actual SMS service)
    // In production, use Twilio, AWS SNS, MessageBird, etc.
    if (process.env.NODE_ENV === 'development') {
      console.log(`[OTP] Code for ${normalizedPhone}: ${code}`)
    }

    // Deliver by SMS when Twilio is configured; otherwise the code stays server-side
    // (dev responses include it for testing, production does not).
    let smsSent = false
    if (isSmsConfigured()) {
      const sms = await sendSms(
        normalizedPhone.startsWith('+') ? normalizedPhone : `+${normalizedPhone}`,
        `3 Boxes Jobs: your login code is ${code}. Valid for 5 minutes. Do not share it with anyone.`
      )
      smsSent = sms.sent
      if (!sms.sent) {
        return NextResponse.json({ error: sms.error || 'Could not send the SMS. Please try again.' }, { status: 502 })
      }
    }

    return NextResponse.json(
      {
        message: smsSent ? `OTP sent to ${normalizedPhone}` : 'OTP generated. SMS delivery is not configured yet — set the Twilio environment variables.',
        ...(process.env.NODE_ENV === 'development' && !smsSent && { _devCode: code }),
      },
      { status: 200 }
    )
  } catch (error) {
    console.error('OTP send error:', error)
    return NextResponse.json(
      { error: 'Failed to send OTP. Please try again.' },
      { status: 500 }
    )
  }
}

/**
 * PUT /api/auth/otp — Verify OTP and login
 */
export async function PUT(request: NextRequest) {
  try {
    const { phone, code } = await request.json()

    if (!phone || !code) {
      return NextResponse.json(
        { error: 'Phone number and OTP code are required' },
        { status: 400 }
      )
    }

    if (typeof code !== 'string' || code.length !== 6 || !/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: 'Invalid OTP format. Please enter the 6-digit code.' },
        { status: 400 }
      )
    }

    const normalizedPhone = phone.replace(/[\s\-()]/g, '')

    // Check in-memory OTP store first
    const stored = otpStore.get(normalizedPhone)

    // Also check database VerificationToken table
    let dbToken: { token: string; expires: Date; identifier: string } | null = null
    try {
      dbToken = await db.verificationToken.findUnique({
        where: {
          identifier_token: {
            identifier: `otp:${normalizedPhone}`,
            token: code,
          },
        },
      })
    } catch {
      // Database lookup failed, rely on in-memory
    }

    // Determine if OTP is valid
    let isValid = false

    if (stored) {
      // Check expiry
      if (stored.expiresAt < Date.now()) {
        otpStore.delete(normalizedPhone)
        return NextResponse.json(
          { error: 'OTP has expired. Please request a new one.' },
          { status: 400 }
        )
      }

      // Check max attempts
      if (stored.attempts >= OTP_MAX_ATTEMPTS) {
        otpStore.delete(normalizedPhone)
        return NextResponse.json(
          { error: 'Too many failed attempts. Please request a new OTP.' },
          { status: 400 }
        )
      }

      if (stored.code === code) {
        isValid = true
        otpStore.delete(normalizedPhone) // Remove after successful verification
      } else {
        // Increment attempts
        stored.attempts++
        otpStore.set(normalizedPhone, stored)
      }
    } else if (dbToken) {
      // Verify against database token
      if (new Date(dbToken.expires) < new Date()) {
        // Clean up expired token
        await db.verificationToken.deleteMany({
          where: { identifier: `otp:${normalizedPhone}` },
        })
        return NextResponse.json(
          { error: 'OTP has expired. Please request a new one.' },
          { status: 400 }
        )
      }
      isValid = true

      // Clean up used token
      await db.verificationToken.deleteMany({
        where: { identifier: `otp:${normalizedPhone}` },
      })
    }

    if (!isValid) {
      return NextResponse.json(
        { error: 'Invalid OTP code. Please check and try again.' },
        { status: 400 }
      )
    }

    // Find user by phone number
    const user = await db.user.findFirst({
      where: { phone: normalizedPhone },
    })

    if (!user) {
      return NextResponse.json(
        { error: 'No account found with this phone number.' },
        { status: 404 }
      )
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Your account has been deactivated.' },
        { status: 403 }
      )
    }

    // Check account lockout
    if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
      const remainingMin = Math.ceil(
        (new Date(user.lockedUntil).getTime() - Date.now()) / 60000
      )
      return NextResponse.json(
        { error: `Account is locked. Please try again in ${remainingMin} minutes.` },
        { status: 403 }
      )
    }

    // Generate JWT tokens
    const accessToken = await generateAccessToken({
      id: user.id,
      email: user.email,
      role: user.role,
    })
    const refreshToken = await generateRefreshToken({
      id: user.id,
      email: user.email,
      role: user.role,
    })

    // Claimed before lastLoginAt is written, so a first sign-in is detected exactly once.
    const firstLogin = await claimFirstSignIn(user.id)
    if (firstLogin) notifyFirstSignIn(user.id, 'otp', request)

    // Update last login
    await db.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    })

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatar: user.avatar,
        phone: user.phone,
        location: user.location,
        twoFactorEnabled: user.twoFactorEnabled,
        // The password was not used here, so it is never forced — only offered at first sign-in.
        mustChangePassword: false,
        firstLogin,
        hasPassword: !!user.password,
      },
      token: accessToken,
      refreshToken,
      expiresIn: '24h',
    })
  } catch (error) {
    console.error('OTP verify error:', error)
    return NextResponse.json(
      { error: 'Verification failed. Please try again.' },
      { status: 500 }
    )
  }
}
