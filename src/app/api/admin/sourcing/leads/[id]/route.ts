/**
 * Admin Data Sourcing — edit or discard a sourced lead.
 *
 *   PATCH  /api/admin/sourcing/leads/[id]   { any editable lead field }
 *   DELETE /api/admin/sourcing/leads/[id]
 *
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { withSourcedLeadTable } from '@/lib/db-selfheal'

export const dynamic = 'force-dynamic'

const TEXT_FIELDS = [
  'sourcePlatform', 'sourceUrl', 'rawText', 'scrapeData', 'companyName', 'jobRoles',
  'contactPerson', 'contactEmail', 'contactPhone', 'candidateName', 'location',
  'jobDescription', 'salary', 'status',
] as const

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const body = await request.json().catch(() => ({}))
  const data: Record<string, unknown> = {}
  for (const field of TEXT_FIELDS) {
    if (body[field] === undefined) continue
    const value = typeof body[field] === 'string' ? (body[field] as string).trim() : body[field]
    if (field === 'rawText') data[field] = typeof value === 'string' ? value.slice(0, 200_000) : null
    else if (field === 'status') data[field] = ['pending', 'converted', 'rejected'].includes(String(value)) ? String(value) : 'pending'
    else data[field] = value === '' || value === null ? null : String(value).slice(0, 5000)
  }
  for (const field of ['experienceMin', 'experienceMax'] as const) {
    if (body[field] === undefined) continue
    const num = Number(body[field])
    data[field] = body[field] === '' || body[field] === null
      ? null
      : Number.isFinite(num) && num >= 0 && num <= 60 ? Math.round(num) : null
  }

  try {
    const lead = await withSourcedLeadTable(() => db.sourcedLead.update({ where: { id }, data }))
    return NextResponse.json({ lead })
  } catch (error: unknown) {
    console.error('[sourcing] Updating the lead failed:', error)
    return NextResponse.json({ error: 'Could not update the lead' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  try {
    await withSourcedLeadTable(() => db.sourcedLead.delete({ where: { id } }))
    return NextResponse.json({ ok: true })
  } catch (error: unknown) {
    console.error('[sourcing] Deleting the lead failed:', error)
    return NextResponse.json({ error: 'Could not delete the lead' }, { status: 500 })
  }
}
