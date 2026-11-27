/**
 * Request authentication for API routes that need to know who is calling.
 *
 * The portals sign in through /api/auth/login and keep the access token in the auth store;
 * routes send it as `Authorization: Bearer <token>`. `requireAuth` returns either the verified
 * user or a ready-made error response.
 */

import { NextResponse } from 'next/server'
import { verifyToken, type TokenPayload } from '@/lib/auth'

export type AuthUser = TokenPayload

export const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'] as const
export const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER'] as const

/**
 * Roles that hire on behalf of a company: they read every application, change application
 * statuses, schedule interviews and manage offers. Candidates only ever touch their own records.
 */
export const HIRING_ROLES = ['CORPORATE', 'RECRUITER', 'HR_MANAGER', 'ADMIN', 'SUPER_ADMIN'] as const

export function isHiringRole(role?: string | null): boolean {
  return (HIRING_ROLES as readonly string[]).includes(role ?? '')
}

export function unauthorized(message = 'Please sign in again'): NextResponse {
  return NextResponse.json({ error: message, code: 'UNAUTHORIZED' }, { status: 401 })
}

export function forbidden(message = 'You do not have permission to do this'): NextResponse {
  return NextResponse.json({ error: message, code: 'FORBIDDEN' }, { status: 403 })
}

/** Verifies the bearer token of a request; null when absent, expired or invalid. */
export async function getAuthUser(request: Request): Promise<AuthUser | null> {
  const header = request.headers.get('authorization') || ''
  const match = header.match(/^Bearer\s+(.+)$/i)
  if (!match) return null
  const payload = await verifyToken(match[1].trim())
  if (!payload || payload.type === 'refresh' || !payload.userId) return null
  return payload
}

/**
 * Signed-in user for this request. When `roles` is given the user must have one of them.
 * Check the result with `instanceof NextResponse`.
 */
export async function requireAuth(
  request: Request,
  roles?: readonly string[]
): Promise<AuthUser | NextResponse> {
  const user = await getAuthUser(request)
  if (!user) return unauthorized()
  if (roles && roles.length > 0 && !roles.includes(user.role)) return forbidden()
  return user
}
