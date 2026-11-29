/**
 * 2FA Verify Setup — confirm the TOTP secret by verifying the first OTP
 *
 *   POST /api/auth/2fa/verify-setup
 *   Headers: Authorization: Bearer <access_token>
 *   Body: { otp: string }
 *
 * After successful verification, 2FA is ENABLED for the user.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'
import { verifyTwoFactorToken } from '@/lib/auth'
import { db } from '@/lib/db'

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const body = await request.json()
    const otp = body?.otp
    if (!otp) {
      return NextResponse.json({ error: 'OTP code is required' }, { status: 400 })
    }

    const user = await db.user.findUnique({ where: { id: auth.userId }, select: { twoFactorSecret: true } })
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }
    if (!user.twoFactorSecret) {
      return NextResponse.json({ error: '2FA setup not initiated. Call /api/auth/2fa/setup first.' }, { status: 400 })
    }
    if (!verifyTwoFactorToken(user.twoFactorSecret, otp)) {
      return NextResponse.json({ error: 'Invalid OTP code. Please try again with a fresh code from your authenticator app.' }, { status: 400 })
    }

    await db.user.update({
      where: { id: auth.userId },
      data: { twoFactorEnabled: true, twoFactorVerified: true },
    })

    return NextResponse.json({
      success: true,
      message: '2FA has been successfully enabled! You will now need to enter an OTP code from your authenticator app every time you log in.',
      enabled: true,
    })
  } catch (error) {
    console.error('2FA verify-setup error:', error)
    return NextResponse.json({ error: 'Failed to verify 2FA setup' }, { status: 500 })
  }
}
