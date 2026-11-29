/**
 * Current user
 *
 *   GET /api/auth/me            profile of the signed-in user (taken from the token)
 *   GET /api/auth/me?userId=    another user's profile — administrators only
 *
 * Auth: Bearer access token. The token is always verified; a user id in the query
 * string is never trusted on its own. Password hashes and 2FA secrets are not returned.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const requestedUserId = request.nextUrl.searchParams.get('userId')?.trim() || ''
  const userId = requestedUserId || auth.userId
  if (userId !== auth.userId && !(ADMIN_ROLES as readonly string[]).includes(auth.role)) {
    return forbidden('You can only view your own profile')
  }

  try {
    const result = await dbAdapter.getUserProfile(userId)
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 404 })
    }
    const { user } = result

    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatar: user.avatar,
      phone: user.phone,
      location: user.location,
      bio: user.bio,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      createdAt: user.createdAt,
      jobSeekerProfile: user.jobSeekerProfile || null,
      corporateProfile: user.corporateProfile || null,
      recruiterProfile: user.recruiterProfile || null,
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('Auth me error:', error)
    return NextResponse.json({ error: 'Failed to fetch user profile. Please try again.' }, { status: 500 })
  }
}
