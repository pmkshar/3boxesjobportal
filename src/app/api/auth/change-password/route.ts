import { NextRequest, NextResponse } from 'next/server'

/**
 * Change Password API
 *
 * POST /api/auth/change-password
 * Body: { userId?: string, currentPassword: string, newPassword: string }
 *
 * Verifies the current password, applies the portal's password rule to the new one (the same
 * rule as sign-up and password reset) and clears the mustChangePassword flag. Used by the
 * profile page and by the first-login step that asks invited users to replace the password
 * from their invitation e-mail.
 * Auth: Bearer access token — a password can only be changed for the signed-in account.
 */

export const dynamic = 'force-dynamic'

import { db } from '@/lib/db'
import { verifyPasswordSmart, hashPassword, validatePasswordStrength } from '@/lib/auth'
import { requireAuth } from '@/lib/auth-helpers'
import { audit, auditIpFromRequest, auditUserAgentFromRequest } from '@/lib/audit'
import { checkBucket } from '@/lib/rate-limiter'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
/** Guessing the current password through this route is capped per account. */
const ATTEMPT_LIMIT = 10
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const bucket = checkBucket(`change-password:${auth.userId}`, ATTEMPT_LIMIT, ATTEMPT_WINDOW_MS)
  if (!bucket.allowed) {
    return NextResponse.json(
      { error: `Too many attempts. Please try again in ${Math.ceil(bucket.retryAfterMs / 60000)} minute(s).` },
      { status: 429, headers: NO_STORE }
    )
  }

  let body: { userId?: unknown; currentPassword?: unknown; newPassword?: unknown }
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  // The account comes from the token; a `userId` in the body is accepted only when it matches.
  if (typeof body.userId === 'string' && body.userId !== auth.userId) {
    return NextResponse.json(
      { error: 'You can only change your own password' },
      { status: 403, headers: NO_STORE }
    )
  }

  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : ''
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''

  if (!currentPassword || !newPassword) {
    return NextResponse.json(
      { error: 'Please enter your current password and a new password' },
      { status: 400, headers: NO_STORE }
    )
  }

  // The rule is "valid" with 4 of the 5 criteria, so `errors` can still list an unmet optional one.
  const policy = validatePasswordStrength(newPassword)
  if (!policy.isValid) {
    return NextResponse.json({ error: policy.errors[0] }, { status: 400, headers: NO_STORE })
  }

  try {
    const user = await db.user.findUnique({ where: { id: auth.userId } })
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404, headers: NO_STORE })
    }

    // 400, not 401: the portal's client signs the user out on 401, and a mistyped password
    // should only show an error under the form.
    if (!user.password || !(await verifyPasswordSmart(currentPassword, user.password))) {
      return NextResponse.json(
        { error: 'Your current password is incorrect' },
        { status: 400, headers: NO_STORE }
      )
    }

    if (await verifyPasswordSmart(newPassword, user.password)) {
      return NextResponse.json(
        { error: 'The new password must be different from the current one' },
        { status: 400, headers: NO_STORE }
      )
    }

    await db.user.update({
      where: { id: user.id },
      data: {
        password: await hashPassword(newPassword),
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    })

    audit({
      actorEmail: user.email,
      actorName: user.name,
      actorRole: user.role,
      action: 'UPDATE',
      entityType: 'user',
      entityId: user.id,
      entityLabel: 'Password changed',
      ip: auditIpFromRequest(request),
      userAgent: auditUserAgentFromRequest(request),
    })

    return NextResponse.json({
      success: true,
      message: 'Password changed successfully',
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('Change password error:', error)
    return NextResponse.json(
      { error: 'Failed to change password' },
      { status: 500, headers: NO_STORE }
    )
  }
}
