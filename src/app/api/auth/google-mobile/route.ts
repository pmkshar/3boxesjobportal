/**
 * Mobile Google sign-in — exchange a Google ID token for an app session.
 *
 *   POST /api/auth/google-mobile   { idToken: string }
 *
 * The Flutter app's google_sign_in plugin returns an ID token; this endpoint
 * verifies it directly with Google's tokeninfo endpoint, finds or creates the
 * matching account (role JOB_SEEKER, e-mail treated as verified because Google
 * verified it), and returns the same session payload as the password login.
 * Auth: public.
 */

import { NextRequest, NextResponse } from 'next/server'
import { generateAccessToken, generateRefreshToken } from '@/lib/auth'
import { db } from '@/lib/db'
import { claimFirstSignIn, notifyFirstSignIn } from '@/lib/first-login'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

interface GoogleTokenInfo {
  aud?: string
  sub?: string
  email?: string
  email_verified?: string | boolean
  name?: string
  picture?: string
  error_description?: string
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const idToken = typeof body?.idToken === 'string' ? body.idToken.trim() : ''
  if (!idToken) {
    return NextResponse.json({ error: 'The Google identity token is missing' }, { status: 400, headers: NO_STORE })
  }

  // Verify the token with Google (no client secret needed for ID tokens).
  let info: GoogleTokenInfo
  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`)
    info = await res.json()
  } catch {
    return NextResponse.json({ error: 'Could not verify the Google sign-in — try again' }, { status: 502, headers: NO_STORE })
  }
  if (!info.email || !info.sub || info.error_description) {
    return NextResponse.json({ error: 'The Google identity token is not valid' }, { status: 401, headers: NO_STORE })
  }
  if (info.email_verified === false || info.email_verified === 'false') {
    return NextResponse.json({ error: 'The Google account e-mail is not verified' }, { status: 401, headers: NO_STORE })
  }

  try {
    const email = info.email.toLowerCase()
    const name = info.name?.slice(0, 120) || email.split('@')[0]

    let user = await db.user.findUnique({ where: { email } })
    if (!user) {
      user = await db.user.create({
        data: {
          email,
          name,
          role: 'JOB_SEEKER',
          // Google accounts sign in via Google — no local password.
          password: null,
          emailVerified: true,
          avatar: info.picture || null,
        },
      })
    }
    if (!user.isActive) {
      return NextResponse.json({ error: 'This account has been deactivated. Contact support.' }, { status: 403 })
    }

    // Claimed before lastLoginAt is written, so a first sign-in is detected exactly once.
    const firstLogin = await claimFirstSignIn(user.id)
    if (firstLogin) {
      notifyFirstSignIn(user.id, 'mobile', request)
    } else {
      try {
        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
      } catch { /* non-critical */ }
    }

    const accessToken = await generateAccessToken({ id: user.id, email: user.email, role: user.role })
    const refreshToken = await generateRefreshToken({ id: user.id, email: user.email, role: user.role })

    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        phone: user.phone,
        location: user.location,
        twoFactorEnabled: Boolean(user.twoFactorEnabled),
        // The password was not used here, so it is never forced — only offered at first sign-in.
        mustChangePassword: false,
        firstLogin,
        hasPassword: !!user.password,
      },
      token: accessToken,
      refreshToken,
      expiresIn: '24h',
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('[auth/google-mobile] Session creation failed:', error)
    return NextResponse.json({ error: 'Could not complete the Google sign-in' }, { status: 500, headers: NO_STORE })
  }
}
