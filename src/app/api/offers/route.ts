/**
 * Offers API
 *
 *   GET  /api/offers?candidateId=&status=&applicationId=&companyId=   list offers
 *   POST /api/offers { applicationId, position, salary, startDate, expiryDate, … }   make an offer
 *   PUT  /api/offers { id, status, candidateResponse? }                 respond to / withdraw an offer
 *
 * Auth: Bearer access token. Candidates see and answer only their own offers. Making and
 * withdrawing offers is limited to hiring roles (HIRING_ROLES); an employer only acts on
 * applications to its own company's jobs.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { HIRING_ROLES, forbidden, isHiringRole, requireAuth } from '@/lib/auth-helpers'
import { companyApprovalGate } from '@/lib/company-verification'
import { changeOfferStatus, createOffer } from '@/lib/offer-actions'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

const offerInclude = {
  application: {
    include: {
      user: { select: { id: true, name: true, email: true, avatar: true } },
      job: {
        select: {
          id: true,
          title: true,
          corporate: { select: { id: true, companyName: true, companyLogo: true } },
        },
      },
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
    return forbidden('You can only view your own offers')
  }

  // Offers whose expiry date has passed are closed automatically.
  try {
    await db.offer.updateMany({ where: { status: 'pending', expiryDate: { lt: new Date() } }, data: { status: 'expired' } })
  } catch { /* non-critical */ }

  const where: Record<string, unknown> = {}
  const application: Record<string, unknown> = {}
  if (hiring) {
    if (candidateId) application.userId = candidateId
    const companyId = params.get('companyId')?.trim()
    if (companyId) application.job = { corporateId: companyId }
    // Employers only see offers for applications to their own company's jobs.
    if (auth.role === 'CORPORATE') application.job = { ...(application.job as object | undefined), corporate: { userId: auth.userId } }
  } else {
    application.userId = auth.userId
  }
  if (Object.keys(application).length > 0) where.application = application

  const status = params.get('status')?.trim()
  if (status) where.status = status
  const applicationId = params.get('applicationId')?.trim()
  if (applicationId) where.applicationId = applicationId

  try {
    const offers = await db.offer.findMany({ where, include: offerInclude, orderBy: { createdAt: 'desc' }, take: 500 })
    return NextResponse.json({ offers }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/offers] Database error:', error)
    return NextResponse.json({ offers: [], error: 'Offers are temporarily unavailable' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  const approvalGate = await companyApprovalGate(auth)
  if (approvalGate) return approvalGate

  const body = await readBody(request)
  if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  return createOffer(auth, body)
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const body = await readBody(request)
  const id = typeof body?.id === 'string' ? body.id.trim() : ''
  if (!id) return NextResponse.json({ error: 'Offer ID and status are required' }, { status: 400 })
  return changeOfferStatus(auth, id, body?.status, body?.candidateResponse)
}
