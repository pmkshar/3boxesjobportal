/**
 * Interviews API
 *
 *   GET  /api/interviews?candidateId=&status=&applicationId=&dateFrom=&dateTo=   list interviews
 *   POST /api/interviews { applicationId, scheduledAt, type, duration, … }         schedule
 *   PUT  /api/interviews { id, status | scheduledAt | feedback | rating | … }      change
 *
 * Auth: Bearer access token. Candidates see only their own interviews. Scheduling and
 * changes are limited to hiring roles (HIRING_ROLES); an employer only acts on interviews
 * for applications to its own company's jobs. The candidate is taken from the application,
 * never from the request body.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { HIRING_ROLES, forbidden, isHiringRole, requireAuth } from '@/lib/auth-helpers'
import { companyApprovalGate } from '@/lib/company-verification'
import { scheduleInterview, unavailable, updateInterview } from '@/lib/interview-actions'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

const interviewInclude = {
  user: { select: { id: true, name: true, email: true, avatar: true } },
  application: {
    include: {
      job: { select: { id: true, title: true, corporate: { select: { companyName: true, companyLogo: true } } } },
    },
  },
} as const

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

  const approvalGate = await companyApprovalGate(auth)
  if (approvalGate) return approvalGate

  const params = request.nextUrl.searchParams
  const candidateId = params.get('candidateId')?.trim() || ''
  const hiring = isHiringRole(auth.role)

  if (!hiring && candidateId && candidateId !== auth.userId) {
    return forbidden('You can only view your own interviews')
  }

  const where: Record<string, unknown> = {}
  if (hiring) {
    if (candidateId) where.userId = candidateId
    // Employers only see interviews for applications to their own company's jobs.
    if (auth.role === 'CORPORATE') where.application = { job: { corporate: { userId: auth.userId } } }
  } else {
    where.userId = auth.userId
  }
  const status = params.get('status')?.trim()
  if (status) where.status = status
  const applicationId = params.get('applicationId')?.trim()
  if (applicationId) where.applicationId = applicationId
  const dateFrom = params.get('dateFrom')
  const dateTo = params.get('dateTo')
  if (dateFrom || dateTo) {
    where.scheduledAt = {
      ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
      ...(dateTo ? { lte: new Date(dateTo) } : {}),
    }
  }

  try {
    const interviews = await db.interview.findMany({
      where,
      include: interviewInclude,
      orderBy: { scheduledAt: 'asc' },
      take: 500,
    })
    return NextResponse.json({ interviews }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/interviews] Database error:', error)
    return NextResponse.json({ interviews: [], error: 'Interviews are temporarily unavailable' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  const approvalGate = await companyApprovalGate(auth)
  if (approvalGate) return approvalGate

  const body = await readBody(request)
  if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  return scheduleInterview(auth, body)
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await readBody(request)
  if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  return updateInterview(auth, typeof body.id === 'string' ? body.id.trim() : '', body)
}
