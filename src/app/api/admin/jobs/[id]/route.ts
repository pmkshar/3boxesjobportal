/**
 * Admin — single job management.
 *
 *   PATCH  /api/admin/jobs/[id]   { title?, description?, status?, salaryMin?,
 *                                   salaryMax?, jobType?, experienceMin?,
 *                                   experienceMax?, location?, isRemote?,
 *                                   skills?, openings?, contactEmail?,
 *                                   contactPhone?, applyUrl?, closingDate? }
 *   DELETE /api/admin/jobs/[id]
 *
 * `status: 'ACTIVE'` is the approval action for DRAFT (pending) postings;
 * `'ARCHIVED'` is the reject action. Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const JOB_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED']

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const body = await request.json().catch(() => ({}))
  const data: Record<string, unknown> = {}

  if (typeof body.title === 'string' && body.title.trim()) data.title = body.title.trim().slice(0, 200)
  if (typeof body.description === 'string' && body.description.trim()) data.description = body.description.trim().slice(0, 8000)
  if (body.status !== undefined) {
    const status = String(body.status).toUpperCase()
    if (!JOB_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'That status is not valid' }, { status: 400 })
    }
    data.status = status
  }
  if (body.salaryMin !== undefined) data.salaryMin = body.salaryMin === null ? null : Math.max(0, Number(body.salaryMin) || 0)
  if (body.salaryMax !== undefined) data.salaryMax = body.salaryMax === null ? null : Math.max(0, Number(body.salaryMax) || 0)
  if (body.jobType !== undefined && typeof body.jobType === 'string') data.jobType = body.jobType.slice(0, 40)
  if (body.experienceMin !== undefined) data.experienceMin = body.experienceMin === null ? null : Math.max(0, Number(body.experienceMin) || 0)
  if (body.experienceMax !== undefined) data.experienceMax = body.experienceMax === null ? null : Math.max(0, Number(body.experienceMax) || 0)
  if (body.location !== undefined) data.location = body.location === null ? null : String(body.location).slice(0, 200)
  if (body.isRemote !== undefined) data.isRemote = Boolean(body.isRemote)
  if (body.skills !== undefined) data.skills = body.skills === null ? null : String(body.skills).slice(0, 500)
  if (body.openings !== undefined) data.openings = Math.max(1, Number(body.openings) || 1)
  if (body.contactEmail !== undefined) data.contactEmail = body.contactEmail === null ? null : String(body.contactEmail).slice(0, 200)
  if (body.contactPhone !== undefined) data.contactPhone = body.contactPhone === null ? null : String(body.contactPhone).slice(0, 40)
  if (body.applyUrl !== undefined) data.applyUrl = body.applyUrl === null ? null : String(body.applyUrl).slice(0, 500)
  if (body.closingDate !== undefined) data.closingDate = body.closingDate ? new Date(String(body.closingDate)) : null

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }

  try {
    const job = await db.job.update({ where: { id }, data })
    return NextResponse.json({
      ok: true,
      job,
      message: data.status === 'ACTIVE' ? 'Job approved and live on the portal.'
        : data.status === 'ARCHIVED' ? 'Job rejected — it is no longer visible.'
        : 'Job updated.',
    })
  } catch (error) {
    console.error('[admin/jobs] Update failed:', error)
    return NextResponse.json({ error: 'Could not update the job' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  try {
    await db.job.delete({ where: { id } })
    return NextResponse.json({ ok: true, message: 'Job deleted.' })
  } catch (error) {
    console.error('[admin/jobs] Delete failed:', error)
    return NextResponse.json({ error: 'Could not delete the job' }, { status: 500 })
  }
}
