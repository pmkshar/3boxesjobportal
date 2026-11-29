/**
 * Users API
 *
 *   GET /api/users?role=&search=   list users
 *   POST /api/users                create a user (admin only) — real DB record, generated
 *                                  temporary password, and a welcome email with the greeting
 *                                  card so the new user can log in straight away.
 *
 * Auth: Bearer access token. Administrators get the full list. Other signed-in users
 * (employer and recruiter portals picking an interviewer) may only list company accounts
 * and receive id, name and avatar — never emails or phone numbers.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'
import { sendWelcomeEmail } from '@/lib/email/welcome'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const CREATABLE_ROLES = [
  'JOB_SEEKER', 'CORPORATE', 'RECRUITER', 'HR_MANAGER', 'INTERVIEWER', 'ADMIN', 'SUPER_ADMIN',
] as const

/** Same generator the Invite & Onboard flow uses, so created users follow one password policy. */
function generateTempPassword(length = 12): string {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const lower = 'abcdefghijklmnopqrstuvwxyz'
  const digits = '0123456789'
  const special = '!@#$%&*'
  const all = upper + lower + digits + special
  const parts = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)],
    special[Math.floor(Math.random() * special.length)],
  ]
  while (parts.length < length) parts.push(all[Math.floor(Math.random() * all.length)])
  return parts.sort(() => Math.random() - 0.5).join('')
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  if (!(ADMIN_ROLES as readonly string[]).includes(auth.role)) {
    return forbidden('Only administrators can create users')
  }

  let body: { name?: string; email?: string; role?: string; companyName?: string; department?: string; phone?: string; location?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
  }

  const name = body.name?.trim() || ''
  const email = body.email?.trim().toLowerCase() || ''
  const role = body.role || 'JOB_SEEKER'

  if (!name || !email) {
    return NextResponse.json({ error: 'Name and email are required' }, { status: 400 })
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400 })
  }
  if (!(CREATABLE_ROLES as readonly string[]).includes(role)) {
    return NextResponse.json({ error: 'Unknown role' }, { status: 400 })
  }

  const tempPassword = generateTempPassword()

  try {
    const result = await dbAdapter.createUser({
      email,
      password: tempPassword,
      name,
      role,
      companyName: body.companyName,
      phone: body.phone,
      location: body.location,
      // The user must set their own password on first login.
      mustChangePassword: true,
    })
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 })
    }

    const welcome = await sendWelcomeEmail(
      { id: result.user.id, name, email, role },
      { tempPassword, loginUrl: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'}/login` },
    )

    // The invitation is only marked as sent when the mail server really took it.
    try {
      await dbAdapter.updateUser(result.user.id, {
        invitedAt: new Date().toISOString(),
        invitationSent: welcome.success,
      })
    } catch { /* flag only — creation itself already succeeded */ }

    return NextResponse.json(
      {
        user: result.user,
        tempPassword,
        welcomeEmail: { sent: welcome.success, error: welcome.error },
        message: welcome.success
          ? 'User created — welcome email sent with their login details'
          : 'User created, but the welcome email could not be sent. Share the temporary password with them directly.',
      },
      { status: 201, headers: NO_STORE },
    )
  } catch (error) {
    console.error('User creation error:', error)
    return NextResponse.json({ error: 'Failed to create the user. Please try again.' }, { status: 500 })
  }
}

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
