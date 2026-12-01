/**
 * Login Activity API
 *
 * GET — (authenticated) the current user's recent sign-ins: when, from where (city /
 * country resolved automatically from the connection) and on which device. Powers the
 * "Devices & login activity" panel in the profile and lets users spot unfamiliar logins.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { dbAdapter } from '@/lib/db-adapter'
import { verifyToken } from '@/lib/auth'
import { withLoginActivityTable } from '@/lib/db-selfheal'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const header = request.headers.get('authorization')
  if (!header?.startsWith('Bearer ')) {
    return NextResponse.json({ error: 'Please sign in to view your login activity.' }, { status: 401 })
  }
  const payload = await verifyToken(header.slice(7).trim())
  if (!payload || payload.type !== 'access') {
    return NextResponse.json({ error: 'Session expired. Please sign in again.' }, { status: 401 })
  }

  let profileResult: { user?: any; error?: string } | null = null
  try {
    profileResult = await dbAdapter.getUserProfile(payload.userId, { includePrivate: true })
  } catch {
    profileResult = null
  }
  const user = profileResult?.user
  if (!user) {
    return NextResponse.json({ error: 'Account not found.' }, { status: 404 })
  }

  const activities = await withLoginActivityTable(async () =>
    db.loginActivity.findMany({
      where: { userId: payload.userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, ip: true, city: true, region: true, country: true, device: true, browser: true, os: true, createdAt: true },
    })
  ).catch(() => [])

  return NextResponse.json(
    {
      lastLoginAt: user.lastLoginAt || null,
      lastLoginCity: user.lastLoginCity || null,
      lastLoginCountry: user.lastLoginCountry || null,
      activities,
    },
    { headers: NO_STORE }
  )
}
