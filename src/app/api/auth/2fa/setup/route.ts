/**
 * 2FA Setup — generate a TOTP secret + QR code for the signed-in user
 *
 *   POST /api/auth/2fa/setup
 *   Headers: Authorization: Bearer <access_token>
 *
 * Returns: { secret, qrCodeDataURL, uri }
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'
import { generateTwoFactorSecret, generateTwoFactorQRCodeURI, generateTwoFactorQRCodeDataURL } from '@/lib/auth'
import { db } from '@/lib/db'

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const secret = generateTwoFactorSecret()
    const uri = generateTwoFactorQRCodeURI(auth.email, secret)
    const qrCodeDataURL = await generateTwoFactorQRCodeDataURL(uri)

    // Stored but not yet enabled — it only becomes active after the first OTP is verified.
    await db.user.update({
      where: { id: auth.userId },
      data: { twoFactorSecret: secret, twoFactorVerified: false },
    })

    return NextResponse.json({
      secret,
      qrCodeDataURL,
      uri,
      message: 'Scan the QR code with your authenticator app (Google Authenticator, Authy, 1Password, etc.), then verify by entering the 6-digit code.',
    })
  } catch (error) {
    console.error('2FA setup error:', error)
    return NextResponse.json({ error: 'Failed to setup 2FA' }, { status: 500 })
  }
}
