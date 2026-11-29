/**
 * 2FA Disable — turn off 2FA for the signed-in user
 *
 *   POST /api/auth/2fa/disable
 *   Headers: Authorization: Bearer <access_token>
 *   Body: { otp: string } (a current OTP is required, so a stolen session cannot remove 2FA)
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
      return NextResponse.json({ error: 'Current OTP code is required to disable 2FA (security measure)' }, { status: 400 })
    }

    const user = await db.user.findUnique({
      where: { id: auth.userId },
      select: { twoFactorEnabled: true, twoFactorSecret: true },
    })
    if (!user || !user.twoFactorEnabled) {
      return NextResponse.json({ error: '2FA is not enabled for this account' }, { status: 400 })
    }
    if (!verifyTwoFactorToken(user.twoFactorSecret || '', otp)) {
      return NextResponse.json({ error: 'Invalid OTP code. Please enter a fresh code to confirm disabling 2FA.' }, { status: 400 })
    }

    await db.user.update({
      where: { id: auth.userId },
      data: { twoFactorEnabled: false, twoFactorVerified: false, twoFactorSecret: null },
    })

    return NextResponse.json({
      success: true,
      message: '2FA has been disabled. Your account now uses only email/password authentication.',
      enabled: false,
    })
  } catch (error) {
    console.error('2FA disable error:', error)
    return NextResponse.json({ error: 'Failed to disable 2FA' }, { status: 500 })
  }
}
