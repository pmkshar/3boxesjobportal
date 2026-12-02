/**
 * OAuth session bridge — the missing link between "Sign in with Google" and the portal.
 *
 * The portal's API routes authenticate with the app's own bearer token (issued by
 * /api/auth/login). A completed Google / Microsoft / LinkedIn sign-in only creates a
 * NextAuth session cookie, so until now every portal API call came back 401 and the
 * user was bounced straight back to the login page — "Google approves, login doesn't
 * happen".
 *
 *   GET /api/auth/oauth-session
 *   → 200 { user, token, refreshToken, expiresIn }   (same payload as /api/auth/login)
 *   → 401 { error }                                  (no NextAuth session / deactivated)
 *
 * The client (OAuthSessionBridge) calls this right after an OAuth redirect, stores the
 * token in the auth store, and forwards the user to their role dashboard.
 * Auth: NextAuth session cookie.
 */

import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/nextauth'
import { db } from '@/lib/db'
import { generateAccessToken, generateRefreshToken } from '@/lib/auth'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET() {
  const session = await getServerSession(authOptions)
  const email = session?.user?.email?.toLowerCase().trim()
  if (!email) {
    return NextResponse.json({ error: 'No active OAuth session' }, { status: 401, headers: NO_STORE })
  }

  const user = await db.user.findUnique({ where: { email } })
  if (!user || !user.isActive) {
    return NextResponse.json({ error: 'Account not found or deactivated' }, { status: 401, headers: NO_STORE })
  }

  const claims = { id: user.id, email: user.email, role: user.role }
  const token = await generateAccessToken(claims)
  const refreshToken = await generateRefreshToken(claims)

  return NextResponse.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatar: user.avatar,
      phone: user.phone,
      location: user.location,
      twoFactorEnabled: Boolean(user.twoFactorEnabled),
      mustChangePassword: Boolean(user.mustChangePassword),
    },
    token,
    refreshToken,
    expiresIn: '24h',
  }, { headers: NO_STORE })
}
