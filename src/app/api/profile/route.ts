/**
 * Profile API — the signed-in user's own details.
 *
 *   GET   /api/profile                      — own profile (User + role profile)
 *   PATCH /api/profile                      — update own name/phone/location/bio
 *
 * Auth: Bearer access token. Every query is scoped to the token's own user,
 * so nobody can read or edit another account. Password changes go through
 * /api/auth/change-password (which verifies the current password).
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400, headers: NO_STORE })
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const { db } = await import('@/lib/db')
    const user = await db.user.findUnique({
      where: { id: auth.userId },
      select: {
        id: true, email: true, name: true, role: true,
        phone: true, location: true, bio: true, avatar: true,
        createdAt: true, lastLoginAt: true, emailVerified: true,
        jobSeekerProfile: { select: { headline: true, skills: true, experienceYears: true, education: true } },
        corporateProfile: { select: { companyName: true, industry: true, companySize: true } },
      },
    })
    if (!user) {
      return NextResponse.json({ error: 'Account not found' }, { status: 404, headers: NO_STORE })
    }
    return NextResponse.json({ user }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/profile] GET error:', error)
    return NextResponse.json(
      { error: 'Could not load your profile. Please try again.' },
      { status: 500, headers: NO_STORE }
    )
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return badRequest('Invalid JSON body')

  const name = typeof body.name === 'string' ? body.name.trim() : undefined
  const phone = typeof body.phone === 'string' ? body.phone.trim() : undefined
  const location = typeof body.location === 'string' ? body.location.trim() : undefined
  const bio = typeof body.bio === 'string' ? body.bio.trim() : undefined

  if (name !== undefined && name.length < 2) return badRequest('Name must be at least 2 characters')
  if (phone !== undefined && phone.length > 20) return badRequest('Phone number is too long')
  if (location !== undefined && location.length > 120) return badRequest('Location is too long')
  if (bio !== undefined && bio.length > 1000) return badRequest('Bio is too long (max 1000 characters)')
  if (name === undefined && phone === undefined && location === undefined && bio === undefined) {
    return badRequest('Nothing to update')
  }

  try {
    const { db } = await import('@/lib/db')
    const updated = await db.user.update({
      where: { id: auth.userId },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(location !== undefined ? { location } : {}),
        ...(bio !== undefined ? { bio } : {}),
      },
      select: { id: true, name: true, phone: true, location: true, bio: true },
    })
    return NextResponse.json({ success: true, user: updated }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/profile] PATCH error:', error)
    return NextResponse.json(
      { error: 'Could not save your profile. Please try again.' },
      { status: 500, headers: NO_STORE }
    )
  }
}

// Convenience alias: the mobile app sends PUT; the canonical verb is PATCH.
export async function PUT(request: NextRequest) {
  return PATCH(request)
}
