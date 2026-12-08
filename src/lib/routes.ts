/**
 * Portal routes — single source of truth for URL structure.
 *
 * Admin sections live directly at the site root (as the owner asked):
 *   /users, /companies-verification… — every admin sidebar item is /<section>,
 *   e.g. "User Management" is https://3boxesjobs.com/users.
 *   The admin home itself is /admin, and old /admin/<section> links redirect.
 *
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

/**
 * Sections of the admin application that have their own top-level URL
 * (https://3boxesjobs.com/<section>). Rendered by src/app/[section]/page.tsx.
 * 'dashboard' is not here because the admin home is /admin.
 */
export const ADMIN_ROOT_SECTIONS = [
  'profile', 'users', 'candidates', 'company-verification', 'roles', 'interview', 'cms',
  'ads', 'reports', 'analytics', 'google-analytics', 'invite', 'sourcing', 'job-posts', 'notifications', 'email', 'settings', 'ai-agents', 'agent-team', 'audit',
  'content', 'feedback', 'support',
] as const

/** All sections the admin application can show (root sections + dashboard). */
export const ADMIN_VIEWS = [
  'dashboard', 'profile', 'users', 'candidates', 'company-verification', 'roles', 'interview', 'support', 'cms',
  'ads', 'reports', 'invite', 'sourcing', 'job-posts', 'analytics', 'google-analytics', 'email', 'settings', 'ai-agents', 'agent-team', 'audit', 'notifications',
  'content', 'feedback',
] as const

export const CANDIDATE_VIEWS = [
  'dashboard', 'jobs', 'applications', 'tracker', 'resume', 'interview', 'schedule',
  'ai-buddy', 'skill-gap', 'job-fit', 'training', 'analytics', 'profile', 'notifications', 'support',
] as const

export const EMPLOYER_VIEWS = [
  'dashboard', 'post-job', 'my-jobs', 'applications', 'find-candidates', 'candidate-ranking',
  'resume-screening', 'interviews', 'offers', 'pricing', 'profile', 'analytics', 'notifications', 'support',
] as const

export const RECRUITER_VIEWS = [
  'dashboard', 'my-jobs', 'search', 'candidate-ranking', 'pipeline', 'interviews', 'offers', 'pricing',
  'analytics', 'profile', 'notifications', 'support',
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

const ADMIN_ROLE_SET = new Set<string>(ADMIN_ROLES as readonly string[])

/** True for the four admin roles — their sections live at the site root. */
export function isAdminRole(role?: string | null): boolean {
  return !!role && ADMIN_ROLE_SET.has(role)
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

/**
 * Absolute path of a section inside a role's portal.
 * Admin sections sit at the site root (/users, /analytics, …); the admin
 * dashboard itself is /admin. Other portals keep their base path prefix.
 */
export function portalPath(role: string | null | undefined, view: string): string {
  if (isAdminRole(role)) {
    if (view === DEFAULT_VIEW) return '/admin'
    return (ADMIN_ROOT_SECTIONS as readonly string[]).includes(view) ? `/${view}` : '/admin'
  }
  const base = roleBasePath(role)
  if (!base) return '/'
  return view === DEFAULT_VIEW ? base : `${base}/${view}`
}

/** Where the full notifications screen of a role lives (admin: root section). */
export function notificationsPath(role: string | null | undefined): string {
  return portalPath(role, 'notifications')
}

/**
 * Settings screen of a role. Admins have System Settings at /settings; the
 * other portals keep everything on their profile page (no settings section).
 */
export function settingsPath(role: string | null | undefined): string {
  if (isAdminRole(role)) return '/settings'
  return portalPath(role, 'profile')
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
  // Admin sections live at the site root (/users, /analytics, …) — each is private.
  if (/^\/([a-z-]+)(\/|$)/.test(pathname)) {
    const first = pathname.split('/')[1]
    if ((ADMIN_ROOT_SECTIONS as readonly string[]).includes(first)) return true
  }
  return /^\/(admin|candidate|employer|recruiter|login|register)(\/|$)/.test(pathname)
}

export function pageTitle(sectionTitle: string | undefined, area: string): string {
  return sectionTitle ? `${sectionTitle} · ${area} · ${SITE_NAME}` : `${area} · ${SITE_NAME}`
}

export function getAreaTitle(basePath: string): string {
  return AREA_TITLES[basePath] ?? SITE_NAME
}
