/**
 * Admin Data Sourcing — sourced leads.
 *
 *   GET  /api/admin/sourcing/leads?kind=job|resume&status=pending|converted
 *   POST /api/admin/sourcing/leads   { kind, sourcePlatform?, sourceUrl?, rawText?,
 *                                      companyName?, jobRoles?, experienceMin?, experienceMax?,
 *                                      contactPerson?, contactEmail?, contactPhone?,
 *                                      candidateName?, location?, jobDescription?, salary?, scrapeData? }
 *
 * Leads start as "pending"; the admin edits the extracted fields and converts
 * them into accounts (and a live job) through /leads/[id]/convert.
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { withSourcedLeadTable } from '@/lib/db-selfheal'

export const dynamic = 'force-dynamic'

const MAX_RAW_TEXT = 200_000

const FIELDS = [
  'sourcePlatform', 'sourceUrl', 'rawText', 'scrapeData', 'companyName', 'jobRoles',
  'contactPerson', 'contactEmail', 'contactPhone', 'candidateName', 'location',
  'jobDescription', 'salary',
] as const

/** Copies the editable lead fields of a request body, trimmed and bounded. */
function leadDataFrom(body: Record<string, unknown>): Record<string, unknown> {
  const data: Record<string, unknown> = {}
  for (const field of FIELDS) {
    const value = body[field]
    if (value === undefined) continue
    if (field === 'rawText') data[field] = typeof value === 'string' ? value.slice(0, MAX_RAW_TEXT) : null
    else data[field] = typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 5000) : (field === 'scrapeData' ? (value || null) : null)
  }
  for (const field of ['experienceMin', 'experienceMax'] as const) {
    const value = body[field]
    if (value !== undefined && value !== null && value !== '') {
      const num = Number(value)
      if (Number.isFinite(num) && num >= 0 && num <= 60) data[field] = Math.round(num)
      else data[field] = null
    }
  }
  return data
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const kind = searchParams.get('kind') || undefined
  const status = searchParams.get('status') || undefined
  const take = Math.min(Number(searchParams.get('take')) || 100, 200)

  const where: Record<string, string> = {}
  if (kind === 'job' || kind === 'resume') where.kind = kind
  if (status && ['pending', 'converted', 'rejected'].includes(status)) where.status = status

  try {
    const leads = await withSourcedLeadTable(() =>
      db.sourcedLead.findMany({ where, orderBy: { createdAt: 'desc' }, take })
    )
    return NextResponse.json({ leads })
  } catch (error: unknown) {
    console.error('[sourcing] Listing leads failed:', error)
    return NextResponse.json({ error: 'Could not load the sourced leads' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const kind = body.kind === 'resume' ? 'resume' : 'job'
  const data = leadDataFrom(body)

  try {
    const lead = await withSourcedLeadTable(() =>
      db.sourcedLead.create({ data: { kind, ...data } })
    )
    return NextResponse.json({ lead }, { status: 201 })
  } catch (error: unknown) {
    console.error('[sourcing] Saving the lead failed:', error)
    return NextResponse.json({ error: 'Could not save the lead' }, { status: 500 })
  }
}
