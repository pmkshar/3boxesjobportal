/**
 * Admin Data Sourcing — bulk convert leads.
 *
 *   POST /api/admin/sourcing/leads/bulk-convert   { ids: string[] }
 *
 * Runs the same conversion the single-lead endpoint uses, for up to 20 leads
 * per request. Every lead is independent: one failing conversion never stops
 * the rest. Credentials are NOT returned in bulk — each conversion rotates
 * temporary passwords and e-mails them; the admin reads the invite e-mails or
 * opens the credentials dialog on the single rows.
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { withSourcedLeadTable } from '@/lib/db-selfheal'
import { convertJobLead, convertResumeLead } from '@/lib/sourcing/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_BATCH = 20

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const ids: string[] = Array.isArray(body.ids)
    ? body.ids.filter((id: unknown) => typeof id === 'string').slice(0, MAX_BATCH)
    : []
  if (ids.length === 0) {
    return NextResponse.json({ error: 'Provide the lead ids to convert (max 20 per batch)' }, { status: 400 })
  }

  const results: { id: string; ok: boolean; message: string }[] = []

  for (const id of ids) {
    try {
      const lead = await withSourcedLeadTable(() => db.sourcedLead.findUnique({ where: { id }, select: { kind: true, status: true } }))
      if (!lead) {
        results.push({ id, ok: false, message: 'Lead not found' })
        continue
      }
      if (lead.status === 'converted') {
        results.push({ id, ok: false, message: 'Already converted' })
        continue
      }
      const outcome = lead.kind === 'job' ? await convertJobLead(id) : await convertResumeLead(id)
      results.push({ id, ok: outcome.ok, message: outcome.ok ? 'Converted successfully' : outcome.error })
    } catch (error: unknown) {
      results.push({
        id,
        ok: false,
        message: error instanceof Error ? error.message : 'Conversion failed',
      })
    }
  }

  const converted = results.filter(r => r.ok).length
  return NextResponse.json({
    ok: converted > 0,
    converted,
    failed: results.length - converted,
    results,
    message: `Converted ${converted}/${results.length} lead${results.length === 1 ? '' : 's'}.`,
  })
}
