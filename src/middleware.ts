/**
 * Canonical host — 308-redirect www.3boxesjobs.com → 3boxesjobs.com.
 *
 * NextAuth's OAuth state / PKCE / CSRF cookies are host-only. When a sign-in starts on
 * www. but Google returns the browser to the apex host (NEXTAUTH_URL), the callback
 * finds no state cookie and NextAuth bounces the user to /login?error=Verification —
 * "Google approved, but the login doesn't happen". One canonical host keeps every
 * cookie in the same jar and matches NEXTAUTH_URL exactly.
 */

import { NextRequest, NextResponse } from 'next/server'

export function middleware(request: NextRequest) {
  const host = (request.headers.get('host') || '').toLowerCase()
  if (host.startsWith('www.')) {
    const url = request.nextUrl.clone()
    url.host = host.slice(4)
    return NextResponse.redirect(url, 308)
  }
  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
