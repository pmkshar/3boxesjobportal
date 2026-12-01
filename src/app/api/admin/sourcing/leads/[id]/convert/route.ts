/**
 * Admin Data Sourcing — convert a lead into real portal records.
 *
 *   POST /api/admin/sourcing/leads/[id]/convert
 *
 * A job lead becomes a corporate account + a recruiter account (both with a
 * temporary password, returned once in this response) and an ACTIVE job. A
 * resume lead becomes a job-seeker account. Auth: SUPER_ADMIN or ADMIN.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { withSourcedLeadTable } from '@/lib/db-selfheal'
import { convertJobLead, convertResumeLead } from '@/lib/sourcing/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  try {
    const lead = await withSourcedLeadTable(() => db.sourcedLead.findUnique({ where: { id }, select: { kind: true } }))
    if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })

    if (lead.kind === 'job') {
      const outcome = await convertJobLead(id)
      if (outcome.ok) {
        return NextResponse.json({ kind: 'job', ...outcome.result })
      }
      return NextResponse.json({ error: outcome.error }, { status: outcome.status })
    }

    const resumeOutcome = await convertResumeLead(id)
    if (resumeOutcome.ok) {
      return NextResponse.json({ kind: 'resume', ...resumeOutcome.result })
    }
    return NextResponse.json({ error: resumeOutcome.error }, { status: resumeOutcome.status })
  } catch (error: unknown) {
    console.error('[sourcing] Conversion failed:', error)
    return NextResponse.json({ error: 'Could not convert the lead' }, { status: 500 })
  }
}
