/**
 * Company scrapes collected by the AI agents
 *
 *   GET    /api/agents/scrapes?page=&limit=          stored scrape rows, newest first
 *   DELETE /api/agents/scrapes  { ids: [...] }       permanently remove the listed scrape rows
 *
 * Auth: Bearer access token of an administrator.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const page = Math.max(parseInt(request.nextUrl.searchParams.get('page') || '1') || 1, 1)
    const limit = Math.min(Math.max(parseInt(request.nextUrl.searchParams.get('limit') || '50') || 50, 1), 200)
    const [total, scrapes] = await Promise.all([
      db.aICompanyScrape.count(),
      db.aICompanyScrape.findMany({ orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    ])
    return NextResponse.json({ scrapes, total, page, limit }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/agents/scrapes] GET failed:', error)
    return NextResponse.json({ error: 'Failed to load scrapes. Please try again in a moment.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: { ids?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON: { ids: string[] }' }, { status: 400 })
  }

  const ids = Array.isArray(body.ids) ? body.ids.filter((v): v is string => typeof v === 'string' && v.length > 0) : []
  if (ids.length === 0) return NextResponse.json({ error: 'Provide { ids: string[] } with at least one scrape id' }, { status: 400 })
  if (ids.length > 500) return NextResponse.json({ error: 'Delete at most 500 scrapes per request' }, { status: 400 })

  try {
    const result = await db.aICompanyScrape.deleteMany({ where: { id: { in: ids } } })
    return NextResponse.json({ deleted: result.count, requested: ids.length }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/agents/scrapes] DELETE failed:', error)
    return NextResponse.json({ error: 'Failed to delete scrapes. Please try again in a moment.' }, { status: 500 })
  }
}
