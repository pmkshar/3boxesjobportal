/**
 * Portal routes — single source of truth for URL structure.
 *
 * Every signed-in area lives under its own base path and every section
 * (sidebar item) is a URL segment, so pages can be bookmarked, shared and
 * reached with the browser back/forward buttons:
 *
 *   /admin/…            Admin application (ADMIN, SUPER_ADMIN, HR_MANAGER, INTERVIEWER)
 *   /candidate/…        Job seeker portal
 *   /employer/…         Corporate / employer portal
 *   /recruiter/…        Recruiter portal
 *
 * The "dashboard" section is the base path itself (e.g. /admin, not /admin/dashboard).
 *
 * Shared by client components (links, titles) and server code (emails,
 * sitemap, robots), so it must stay free of client-only APIs.
 */

import { SITE_NAME } from './site'

export type PortalRole = 'JOB_SEEKER' | 'CORPORATE' | 'RECRUITER' | 'ADMIN' | 'SUPER_ADMIN' | 'HR_MANAGER' | 'INTERVIEWER'

export const DEFAULT_VIEW = 'dashboard' as const

export const ROLE_BASE_PATH: Record<PortalRole, string> = {
  JOB_SEEKER: '/candidate',
  CORPORATE: '/employer',
  RECRUITER: '/recruiter',
  ADMIN: '/admin',
  SUPER_ADMIN: '/admin',
  HR_MANAGER: '/admin',
  INTERVIEWER: '/admin',
}

/** Section ids are part of the public URL — rename only with a redirect. */
export const ADMIN_VIEWS = [
  'dashboard', 'users', 'candidates', 'company-verification', 'roles', 'interview', 'cms',
  'ads', 'reports', 'invite', 'analytics', 'email', 'settings', 'ai-agents', 'audit', 'notifications',
] as const

export const CANDIDATE_VIEWS = [
  'dashboard', 'jobs', 'applications', 'tracker', 'resume', 'interview', 'schedule',
  'ai-buddy', 'skill-gap', 'job-fit', 'training', 'analytics', 'profile', 'notifications',
] as const

export const EMPLOYER_VIEWS = [
  'dashboard', 'post-job', 'my-jobs', 'applications', 'find-candidates', 'candidate-ranking',
  'resume-screening', 'interviews', 'offers', 'pricing', 'profile', 'analytics', 'notifications',
] as const

export const RECRUITER_VIEWS = [
  'dashboard', 'search', 'candidate-ranking', 'pipeline', 'interviews', 'offers', 'pricing',
  'analytics', 'profile', 'notifications',
] as const

/** Roles allowed into each portal area (stable arrays, safe as hook/prop dependencies). */
export const ADMIN_ROLES: readonly PortalRole[] = ['ADMIN', 'SUPER_ADMIN', 'HR_MANAGER', 'INTERVIEWER']
export const CANDIDATE_ROLES: readonly PortalRole[] = ['JOB_SEEKER']
export const EMPLOYER_ROLES: readonly PortalRole[] = ['CORPORATE']
export const RECRUITER_ROLES: readonly PortalRole[] = ['RECRUITER']

const VIEWS_BY_BASE_PATH: Record<string, readonly string[]> = {
  '/admin': ADMIN_VIEWS,
  '/candidate': CANDIDATE_VIEWS,
  '/employer': EMPLOYER_VIEWS,
  '/recruiter': RECRUITER_VIEWS,
}

const ROLE_LABELS: Record<PortalRole, string> = {
  JOB_SEEKER: 'Job Seeker',
  CORPORATE: 'Employer',
  RECRUITER: 'Recruiter',
  ADMIN: 'Admin',
  SUPER_ADMIN: 'Super Admin',
  HR_MANAGER: 'HR Manager',
  INTERVIEWER: 'Interviewer',
}

const AREA_TITLES: Record<string, string> = {
  '/admin': 'Admin',
  '/candidate': 'Job Seeker',
  '/employer': 'Employer',
  '/recruiter': 'Recruiter',
}

/** Base path of a role's portal, or null for unknown roles. */
export function roleBasePath(role?: string | null): string | null {
  if (!role) return null
  return ROLE_BASE_PATH[role as PortalRole] ?? null
}

/** Where a user lands right after signing in. */
export function getRoleHome(role?: string | null): string {
  return roleBasePath(role) ?? '/'
}

export function getRoleLabel(role?: string | null): string {
  if (!role) return ''
  return ROLE_LABELS[role as PortalRole] ?? role.replace(/_/g, ' ')
}

/** Absolute path of a section inside a role's portal. */
export function portalPath(role: string | null | undefined, view: string): string {
  const base = roleBasePath(role)
  if (!base) return '/'
  return view === DEFAULT_VIEW ? base : `${base}/${view}`
}

/** Section ids valid under a base path. */
export function viewsForBasePath(basePath: string): readonly string[] {
  return VIEWS_BY_BASE_PATH[basePath] ?? []
}

/**
 * Section id encoded in a pathname (first segment after the base path),
 * or null when the path is outside the base path.
 */
export function sectionFromPathname(pathname: string | null | undefined, basePath: string): string | null {
  if (!pathname) return null
  if (pathname === basePath) return DEFAULT_VIEW
  if (!pathname.startsWith(`${basePath}/`)) return null
  const rest = pathname.slice(basePath.length + 1).replace(/\/+$/, '')
  const section = rest.split('/')[0]
  return section || DEFAULT_VIEW
}

/** Signed-in and auth pages: never indexed, never cached by the service worker. */
export function isPrivatePath(pathname: string): boolean {
  return /^\/(admin|candidate|employer|recruiter|login|register)(\/|$)/.test(pathname)
}

export function pageTitle(sectionTitle: string | undefined, area: string): string {
  return sectionTitle ? `${sectionTitle} · ${area} · ${SITE_NAME}` : `${area} · ${SITE_NAME}`
}

export function getAreaTitle(basePath: string): string {
  return AREA_TITLES[basePath] ?? SITE_NAME
}
