/**
 * `fetch` for the portal's own API routes.
 *
 * Adds the signed-in user's bearer token, turns every failed request into an `ApiError`
 * that carries the server's message, and treats an expired session the same way everywhere:
 * the user is signed out and sent to the login page with a `next` parameter back to the
 * page they were on. Client components only.
 */

import { useAuthStore } from './store'

export class ApiError extends Error {
  status: number
  code?: string
  field?: string

  constructor(status: number, message: string, code?: string, field?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.field = field
  }
}

export function getAuthToken(): string | null {
  return useAuthStore.getState().token
}

/** Message to show for a failed request (the server's own text when it sends one). */
export async function errorFromResponse(response: Response): Promise<ApiError> {
  let message = `Request failed (${response.status})`
  let code: string | undefined
  let field: string | undefined
  try {
    const body = await response.json()
    if (body && typeof body.error === 'string') message = body.error
    if (body && typeof body.code === 'string') code = body.code
    if (body && typeof body.field === 'string') field = body.field
  } catch {
    /* non-JSON error body */
  }
  return new ApiError(response.status, message, code, field)
}

function isPrivatePortalPath(pathname: string): boolean {
  return /^\/(admin|candidate|employer|recruiter)(\/|$)/.test(pathname)
}

/** Ends the local session and returns to the login page, keeping the current page as `next`. */
export function redirectToLogin(): void {
  if (typeof window === 'undefined') return
  const { pathname, search } = window.location
  const next = isPrivatePortalPath(pathname) ? pathname + search : ''
  useAuthStore.getState().logout()
  const target = next ? `/login?next=${encodeURIComponent(next)}` : '/login'
  window.location.assign(target)
}

export interface ApiRequestInit extends RequestInit {
  /** Send the bearer token when one is stored (default true). */
  auth?: boolean
}

/** `fetch` with the bearer token. Resolves with the raw response; use `apiJson` for JSON APIs. */
export async function apiFetch(input: string, init: ApiRequestInit = {}): Promise<Response> {
  const { auth = true, headers, ...rest } = init
  const token = auth ? getAuthToken() : null
  const finalHeaders = new Headers(headers)
  if (token) finalHeaders.set('Authorization', `Bearer ${token}`)
  if (rest.body !== undefined && !finalHeaders.has('Content-Type') && typeof rest.body === 'string') {
    finalHeaders.set('Content-Type', 'application/json')
  }
  const response = await fetch(input, { ...rest, headers: finalHeaders })
  // 401 from an API we called with a token means the token expired (they last 24 hours).
  if (response.status === 401 && token && typeof window !== 'undefined') {
    redirectToLogin()
  }
  return response
}

/** `fetch` + JSON parsing. Throws `ApiError` (with the server's message) when the status is not 2xx. */
export async function apiJson<T = unknown>(input: string, init: ApiRequestInit = {}): Promise<T> {
  const response = await apiFetch(input, init)
  if (!response.ok) throw await errorFromResponse(response)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export function apiErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  return error instanceof Error && error.message ? error.message : fallback
}
