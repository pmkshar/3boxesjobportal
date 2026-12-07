/**
 * Applications API
 *
 *   GET    /api/applications?userId=&jobId=   list applications
 *   POST   /api/applications { jobId }         apply to a job
 *   PUT    /api/applications { id, status }    change the status of an application
 *
 * Auth: Bearer access token. A candidate only ever sees and creates their own applications.
 * Listing everything and changing statuses is limited to hiring roles (HIRING_ROLES); an
 * employer (CORPORATE) is further limited to the applications of their own company's jobs.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { changeApplicationStatus } from '@/lib/application-status'
import { HIRING_ROLES, forbidden, isHiringRole, requireAuth } from '@/lib/auth-helpers'
import { companyApprovalGate } from '@/lib/company-verification'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  // Compliance gate: an unapproved company sees no applicant details.
  const approvalGate = await companyApprovalGate(auth)
  if (approvalGate) return approvalGate

  const params = request.nextUrl.searchParams
  const requestedUserId = params.get('userId')?.trim() || ''
  const jobId = params.get('jobId')?.trim() || ''
  const hiring = isHiringRole(auth.role)

  if (!hiring && requestedUserId && requestedUserId !== auth.userId) {
    return forbidden('You can only view your own applications')
  }

  try {
    if (hiring) {
      const result = await dbAdapter.getApplications(
        requestedUserId || undefined,
        jobId || undefined,
        auth.role === 'CORPORATE' ? auth.userId : undefined
      )
      return NextResponse.json(result, { headers: NO_STORE })
    }

    // Candidates always get their own applications, narrowed to the job when one is requested.
    const result = await dbAdapter.getApplications(auth.userId)
    const applications = jobId
      ? (result.applications || []).filter((app: { jobId: string }) => app.jobId === jobId)
      : result.applications || []
    return NextResponse.json({ applications }, { headers: NO_STORE })
  } catch (error) {
    console.error('Applications fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch applications' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const body = await readBody(request)
  const jobId = typeof body?.jobId === 'string' ? body.jobId.trim() : ''
  if (!jobId) {
    return NextResponse.json({ error: 'Job ID is required' }, { status: 400 })
  }
  if (body?.userId !== undefined && body.userId !== auth.userId) {
    return forbidden('You can only apply for yourself')
  }
  if (auth.role !== 'JOB_SEEKER') {
    return forbidden('Only job seeker accounts can apply to jobs')
  }

  const resumeId = typeof body?.resumeId === 'string' ? body.resumeId : undefined
  const coverLetter = typeof body?.coverLetter === 'string' ? body.coverLetter.slice(0, 5000) : undefined

  try {
    // The applicant is taken from the token, never from the request body.
    const result = await dbAdapter.createApplication({ jobId, userId: auth.userId, resumeId, coverLetter })

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 409 })
    }
    // Without a database the adapter answers with demo data; never report that as a real application.
    if (!result.application?.id || String(result.application.id).startsWith('demo-')) {
      return NextResponse.json(
        { error: 'Applications are temporarily unavailable. Please try again in a moment.' },
        { status: 503 }
      )
    }

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('Application create error:', error)
    return NextResponse.json({ error: 'Failed to submit application. Please try again.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  const approvalGate = await companyApprovalGate(auth)
  if (approvalGate) return approvalGate

  const body = await readBody(request)
  return changeApplicationStatus(body?.id, body?.status)
}
