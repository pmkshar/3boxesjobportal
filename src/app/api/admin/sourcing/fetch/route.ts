/**
 * Admin Data Sourcing — fetch a job-post URL and extract the facts.
 *
 *   POST /api/admin/sourcing/fetch   { url }
 *
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { scrapeJobPost } from '@/lib/sourcing/scraper'

export const dynamic = 'force-dynamic'
export const maxDuration = 30

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  if (!url) return NextResponse.json({ error: 'A post URL is required' }, { status: 400 })

  try {
    const scraped = await scrapeJobPost(url)
    return NextResponse.json({
      platform: scraped.platform,
      method: scraped.method,
      warnings: scraped.warnings,
      extracted: scraped.extracted,
      rawText: scraped.rawText,
      sourceUrl: url,
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    return NextResponse.json({ error: message }, { status: 400 })
  }
}
