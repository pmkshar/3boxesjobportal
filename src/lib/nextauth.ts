/**
 * NextAuth Utility Module
 *
 * Helpers for:
 * - Getting the current session (server-side)
 * - Requiring authentication
 * - Requiring specific roles
 * - Re-exporting authOptions for reuse
 */

import { getServerSession, type NextAuthOptions } from 'next-auth'
import { authOptions } from '@/app/api/auth/[...nextauth]/route'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'

// ─── Types ──────────────────────────────────────────────────────

export type UserRole =
  | 'JOB_SEEKER'
  | 'CORPORATE'
  | 'RECRUITER'
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'HR_MANAGER'
  | 'INTERVIEWER'

export interface AuthSession {
  id: string
  email: string
  name?: string
  image?: string
  role: UserRole
  isActive: boolean
  emailVerified: boolean
}

// ─── Re-export auth options ─────────────────────────────────────

export { authOptions }

// ─── Get Current Session ────────────────────────────────────────

/**
 * Get the current authenticated session (server-side only).
 * Returns null if the user is not authenticated.
 */
export async function getCurrentSession(): Promise<AuthSession | null> {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return null
  }

  return {
    id: session.user.id,
    email: session.user.email ?? '',
    name: session.user.name ?? undefined,
    image: session.user.image ?? undefined,
    role: (session.user as Record<string, unknown>).role as UserRole ?? 'JOB_SEEKER',
    isActive: (session.user as Record<string, unknown>).isActive as boolean ?? true,
    emailVerified: (session.user as Record<string, unknown>).emailVerified as boolean ?? false,
  }
}

// ─── Require Authentication ─────────────────────────────────────

/**
 * Require the user to be authenticated.
 * Redirects to /login if not authenticated.
 * Use in server components and API route guards.
 */
export async function requireAuth(): Promise<AuthSession> {
  const session = await getCurrentSession()

  if (!session) {
    redirect('/login')
  }

  if (!session.isActive) {
    redirect('/login')
  }

  return session
}

// ─── Require Specific Role ──────────────────────────────────────

/**
 * Require the user to have one of the specified roles.
 * Redirects to /login if not authenticated, or returns null if role doesn't match.
 */
export async function requireRole(
  allowedRoles: UserRole[]
): Promise<AuthSession | null> {
  const session = await requireAuth()

  if (!allowedRoles.includes(session.role)) {
    return null
  }

  return session
}

/**
 * Require the user to have one of the specified roles.
 * Throws a redirect if not authorized.
 */
export async function requireRoleOrRedirect(
  allowedRoles: UserRole[],
  redirectPath: string = '/login'
): Promise<AuthSession> {
  const session = await requireAuth()

  if (!allowedRoles.includes(session.role)) {
    redirect(redirectPath)
  }

  return session
}

// ─── Check Role Permission ──────────────────────────────────────

/** Admin-level roles that can manage the platform */
const ADMIN_ROLES: UserRole[] = ['ADMIN', 'SUPER_ADMIN']

/** Corporate-level roles that can post jobs and manage hiring */
const CORPORATE_ROLES: UserRole[] = ['CORPORATE', 'HR_MANAGER', 'RECRUITER']

/**
 * Check if a user role has admin privileges.
 */
export function isAdmin(role: UserRole): boolean {
  return ADMIN_ROLES.includes(role)
}

/**
 * Check if a user role has corporate/hiring privileges.
 */
export function isCorporateRole(role: UserRole): boolean {
  return CORPORATE_ROLES.includes(role)
}

/**
 * Check if a user can access a resource owned by another user.
 * Admins can access everything. Users can access their own resources.
 */
export function canAccess(session: AuthSession, resourceOwnerId: string): boolean {
  return isAdmin(session.role) || session.id === resourceOwnerId
}

// ─── Database User Helper ───────────────────────────────────────

/**
 * Get the full database User record for the currently authenticated user.
 * Useful when you need fields not stored in the JWT session.
 */
export async function getCurrentDbUser() {
  const session = await getCurrentSession()
  if (!session) return null

  return db.user.findUnique({
    where: { id: session.id },
    include: {
      jobSeekerProfile: true,
      corporateProfile: true,
      recruiterProfile: true,
    },
  })
}
