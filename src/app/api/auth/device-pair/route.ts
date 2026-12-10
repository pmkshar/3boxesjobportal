/**
 * Mobile device pairing — the working Google sign-in path for the app.
 *
 * The native google_sign_in plugin needs an Android OAuth client registered
 * with the app's package + signing SHA-1 in Google Cloud; without it every
 * attempt fails (DEVELOPER_ERROR). Pairing reuses the website's already
 * working Google sign-in instead:
 *
 *   1. App opens https://3boxesjobs.com/link-device in the browser
 *   2. The user signs in there (Google / e-mail) and gets a 6-char code
 *   3. The user types the code in the app
 *   4. App polls  GET /api/auth/device-pair?code=XXXXXX
 *      → single-use VerificationToken row (`device-pair:<code>`) → session
 *
 *   POST /api/auth/device-pair   (authed)  → { code, expiresAt }
 *   GET  /api/auth/device-pair?code=      (public) → session payload | 404
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/nextauth'
import { db } from '@/lib/db'
import { generateAccessToken, generateRefreshToken } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const CODE_TTL_MS = 10 * 60 * 1000
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no ambiguous 0/O/1/I

function newCode(): string {
  let code = ''
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  for (const b of bytes) code += ALPHABET[b % ALPHABET.length]
  return code
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  let userId: string
  if (auth instanceof NextResponse) {
    // The app always sends a Bearer token, but the /link-device page in the
    // browser may only carry the website's NextAuth session (e.g. after a
    // Google sign-in on the site). Fall back to it so an already signed-in
    // visitor gets their pairing code without signing in a second time.
    const session = await getServerSession(authOptions)
    const email = session?.user?.email?.toLowerCase()
    if (!email) return auth
    const dbUser = await db.user.findUnique({ where: { email }, select: { id: true, isActive: true } })
    if (!dbUser?.isActive) return auth
    userId = dbUser.id
  } else {
    userId = auth.userId
  }

  try {
    // Remove this user's stale codes, then create a fresh one
    await db.verificationToken.deleteMany({ where: { token: userId, identifier: { startsWith: 'device-pair:' } } })
    const code = newCode()
    await db.verificationToken.create({
      data: {
        identifier: `device-pair:${code}`,
        token: userId,
        expires: new Date(Date.now() + CODE_TTL_MS),
      },
    })
    return NextResponse.json({ code, expiresIn: CODE_TTL_MS / 1000 }, { status: 201, headers: NO_STORE })
  } catch (error) {
    console.error('[device-pair] create failed:', error)
    return NextResponse.json({ error: 'Could not start device pairing — try again' }, { status: 500, headers: NO_STORE })
  }
}

export async function GET(request: NextRequest) {
  const code = (request.nextUrl.searchParams.get('code') ?? '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    return NextResponse.json({ error: 'Enter the 6-character code shown on the website' }, { status: 400, headers: NO_STORE })
  }

  try {
    const record = await db.verificationToken.findFirst({
      where: { identifier: `device-pair:${code}`, expires: { gt: new Date() } },
    })
    if (!record) {
      return NextResponse.json({ error: 'That code is not valid yet — finish signing in on the website first' }, { status: 404, headers: NO_STORE })
    }


    const user = await db.user.findUnique({ where: { id: record.token } })
    if (!user || !user.isActive) {
      await db.verificationToken.deleteMany({ where: { identifier: `device-pair:${code}` } })
      return NextResponse.json({ error: 'The paired account is not available' }, { status: 403, headers: NO_STORE })
    }

    // Single use — burn the code
    await db.verificationToken.deleteMany({ where: { identifier: `device-pair:${code}`, token: user.id } })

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
      },
      token: accessToken,
      refreshToken,
      expiresIn: '24h',
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('[device-pair] claim failed:', error)
    return NextResponse.json({ error: 'Could not complete pairing — try again' }, { status: 500, headers: NO_STORE })
  }
}
