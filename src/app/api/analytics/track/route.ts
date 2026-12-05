/**
 * First-party visitor tracking — the always-on fallback behind the admin
 * Google Analytics page.
 *
 *   POST /api/analytics/track   { path, searchQuery?, sessionId }
 *
 * Auth: public (cookie-less). Geo comes free from Vercel's edge headers
 * (x-vercel-ip-country / x-vercel-ip-city); absent locally. Rows are capped:
 * only page paths and searches are stored, never personal identifiers.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const MAX_PATH = 300
const MAX_TEXT = 160

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const path = typeof body?.path === 'string' ? body.path.slice(0, MAX_PATH) : ''
  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.slice(0, 64) : ''
  if (!path || !path.startsWith('/') || !sessionId) {
    return NextResponse.json({ ok: false }, { status: 400, headers: NO_STORE })
  }

  // Never track the private portals' internals or API hits — public site only.
  const first = path.split('?')[0].split('/').filter(Boolean)[0] ?? ''
  if (['admin', 'candidate', 'employer', 'recruiter', 'api', 'link-device'].includes(first)) {
    return NextResponse.json({ ok: true, skipped: true }, { headers: NO_STORE })
  }

  const searchQuery = typeof body?.searchQuery === 'string' ? body.searchQuery.slice(0, MAX_TEXT) : null
  const country = request.headers.get('x-vercel-ip-country') || null
  const rawCity = request.headers.get('x-vercel-ip-city')
  const city = rawCity ? decodeURIComponent(rawCity).slice(0, MAX_TEXT) : null
  const referrer = typeof body?.referrer === 'string' ? body.referrer.slice(0, MAX_TEXT) : null
  const userAgent = (request.headers.get('user-agent') || '').slice(0, MAX_TEXT) || null

  try {
    await db.pageView.create({ data: { path: path.split('?')[0], searchQuery, sessionId, country, city, referrer, userAgent } })
    return NextResponse.json({ ok: true }, { headers: NO_STORE })
  } catch (error) {
    console.error('[analytics/track] failed:', error instanceof Error ? error.message : error)
    return NextResponse.json({ ok: false }, { status: 200, headers: NO_STORE })
  }
}
