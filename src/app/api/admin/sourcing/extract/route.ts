/**
 * Admin Data Sourcing — extract facts from pasted post text.
 *
 *   POST /api/admin/sourcing/extract   { text, sourceUrl? }
 *
 * Instagram, Facebook and LinkedIn posts are often behind a login wall that a
 * plain server fetch cannot pass; the admin then copies the post text and uses
 * this route. Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { extractJobFromText, describeExtraction } from '@/lib/sourcing/extract'
import { detectPlatform } from '@/lib/sourcing/scraper'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const text = typeof body.text === 'string' ? body.text : ''
  if (text.trim().length < 10) {
    return NextResponse.json({ error: 'Paste the post text (at least a few words) first' }, { status: 400 })
  }

  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : ''
  const extracted = extractJobFromText(text.slice(0, 50_000))
  return NextResponse.json({
    platform: sourceUrl ? detectPlatform(sourceUrl) : 'manual',
    method: 'text',
    warnings: [] as string[],
    extracted,
    summary: describeExtraction(extracted),
    rawText: text.slice(0, 50_000),
    sourceUrl,
  })
}
