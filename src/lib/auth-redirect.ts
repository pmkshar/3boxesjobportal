/**
 * Post-login navigation helpers (client-safe — no server-only APIs).
 */

import { getRoleHome } from './routes'

/**
 * Only same-site paths may be used as a post-login destination.
 * Rejects absolute URLs and protocol-relative URLs (`//evil.com`), which blocks open redirects.
 */
export function safeNext(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  return value
}

export function readQueryParam(name: string): string | null {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get(name)
}

/** Where to send a user after signing in: the page they were bounced from, or their portal home. */
export function postLoginPath(role: string | null | undefined, next?: string | null): string {
  return safeNext(next) || getRoleHome(role)
}
