/**
 * Users API
 *
 *   GET /api/users?role=&search=   list users
 *
 * Auth: Bearer access token. Administrators get the full list. Other signed-in users
 * (employer and recruiter portals picking an interviewer) may only list company accounts
 * and receive id, name and avatar — never emails or phone numbers.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const role = searchParams.get('role') || undefined
  const search = searchParams.get('search') || undefined
  const isAdmin = (ADMIN_ROLES as readonly string[]).includes(auth.role)

  if (!isAdmin && role !== 'CORPORATE') {
    return forbidden('Only administrators can list users')
  }

  try {
    const users = await dbAdapter.getUsers(role, search)
    const visible = isAdmin
      ? users
      : users.map((user: { id: string; name: string; avatar?: string | null }) => ({ id: user.id, name: user.name, avatar: user.avatar }))

    return NextResponse.json({ users: visible, total: visible.length }, { headers: NO_STORE })
  } catch (error) {
    console.error('Users fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch users' }, { status: 500 })
  }
}
