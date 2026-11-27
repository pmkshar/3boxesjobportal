/**
 * Offer creation and status changes — shared by /api/offers and /api/offers/[id].
 *
 * Every function expects a signed-in user and answers with a ready-made NextResponse.
 * Server-side only.
 */

import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { notifyOfferExtended, notifyOfferStatusChanged } from '@/lib/notify'
import { forbidden, isHiringRole, type AuthUser } from '@/lib/auth-helpers'
import { badRequest, notFound, ownsJob, parseDate, unavailable } from '@/lib/interview-actions'

/** Statuses a candidate may set on their own offer. */
export const CANDIDATE_OFFER_STATUSES = ['accepted', 'rejected'] as const
/** Statuses a company may set on an offer it made. */
export const COMPANY_OFFER_STATUSES = ['withdrawn', 'expired'] as const

const offerInclude = {
  application: {
    include: {
      user: { select: { id: true, name: true } },
      job: { include: { corporate: { select: { id: true, companyName: true, userId: true } } } },
    },
  },
} as const

/** Follows the offer status with the matching application status. */
async function syncApplicationStatus(applicationId: string, offerStatus: string): Promise<void> {
  const applicationStatus =
    offerStatus === 'accepted' ? 'HIRED'
    : offerStatus === 'rejected' ? 'REJECTED'
    : offerStatus === 'withdrawn' ? 'WITHDRAWN'
    : null
  if (applicationStatus) {
    await db.application.update({ where: { id: applicationId }, data: { status: applicationStatus } })
  }
}

export async function createOffer(auth: AuthUser, input: Record<string, unknown>): Promise<NextResponse> {
  const applicationId = typeof input.applicationId === 'string' ? input.applicationId.trim() : ''
  const position = typeof input.position === 'string' ? input.position.trim() : ''
  const salary = typeof input.salary === 'string' ? input.salary.trim() : ''
  if (!applicationId) return badRequest('applicationId is required')
  if (!position || position.length > 150) return badRequest('position is required (up to 150 characters)')
  if (!salary || salary.length > 100) return badRequest('salary is required (up to 100 characters)')
  const startDate = parseDate(input.startDate)
  const expiryDate = parseDate(input.expiryDate)
  if (!startDate) return badRequest('startDate must be a valid date')
  if (!expiryDate) return badRequest('expiryDate must be a valid date')
  if (expiryDate.getTime() <= Date.now()) return badRequest('expiryDate must be in the future')
  const benefits = typeof input.benefits === 'string' ? input.benefits.slice(0, 2000) : null
  const conditions = typeof input.conditions === 'string' ? input.conditions.slice(0, 2000) : null

  try {
    const application = await db.application.findUnique({ where: { id: applicationId }, include: offerInclude.application.include })
    if (!application) return notFound('Application not found')
    if (!ownsJob(auth, application.job)) {
      return forbidden("You can only make offers for applications to your own company's jobs")
    }
    const pending = await db.offer.findFirst({ where: { applicationId, status: 'pending' }, select: { id: true } })
    if (pending) return NextResponse.json({ error: 'This application already has a pending offer' }, { status: 409 })

    const offer = await db.offer.create({
      data: { applicationId, position, salary, startDate, benefits, conditions, expiryDate, status: 'pending' },
    })
    await db.application.update({ where: { id: applicationId }, data: { status: 'OFFERED' } })

    try {
      await db.analyticsEvent.create({
        data: {
          userId: application.userId,
          eventType: 'offer_extended',
          category: 'offer',
          metadata: JSON.stringify({ offerId: offer.id, applicationId, position }),
        },
      })
    } catch { /* non-critical */ }

    await notifyOfferExtended({
      candidateId: application.userId,
      candidateName: application.user.name,
      jobTitle: application.job.title,
      companyName: application.job.corporate.companyName,
      salary,
      startDate,
      expiryDate,
    })

    return NextResponse.json({ offer, message: 'Offer created successfully' }, { status: 201 })
  } catch (error) {
    return unavailable('offers/create', error)
  }
}

export async function changeOfferStatus(
  auth: AuthUser,
  id: string,
  rawStatus: unknown,
  candidateResponse?: unknown
): Promise<NextResponse> {
  const status = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : ''
  const byCandidate = (CANDIDATE_OFFER_STATUSES as readonly string[]).includes(status)
  const byCompany = (COMPANY_OFFER_STATUSES as readonly string[]).includes(status)
  if (!byCandidate && !byCompany) {
    return badRequest(`Invalid status. Must be one of: ${[...CANDIDATE_OFFER_STATUSES, ...COMPANY_OFFER_STATUSES].join(', ')}`)
  }

  try {
    const offer = await db.offer.findUnique({ where: { id }, include: offerInclude })
    if (!offer) return notFound('Offer not found')

    if (byCandidate) {
      if (offer.application.userId !== auth.userId) return forbidden('You can only respond to offers made to you')
    } else {
      if (!isHiringRole(auth.role)) return forbidden()
      if (!ownsJob(auth, offer.application.job)) {
        return forbidden("You can only manage offers for applications to your own company's jobs")
      }
    }
    if (offer.status !== 'pending') {
      return badRequest(`Offer is already ${offer.status} and cannot be changed`)
    }

    await db.offer.update({
      where: { id },
      data: {
        status,
        ...(typeof candidateResponse === 'string' && candidateResponse.trim() ? { candidateResponse: candidateResponse.slice(0, 2000) } : {}),
        ...(byCandidate ? { respondedAt: new Date() } : {}),
      },
    })
    await syncApplicationStatus(offer.applicationId, status)

    const corporate = offer.application.job.corporate
    const contact = await db.user.findUnique({ where: { id: corporate.userId }, select: { name: true } })
    await notifyOfferStatusChanged({
      candidateId: offer.application.userId,
      candidateName: offer.application.user.name,
      jobTitle: offer.application.job.title,
      companyName: corporate.companyName,
      position: offer.position,
      status,
      corporateId: corporate.id,
      contactName: contact?.name,
      actor: byCandidate ? 'candidate' : 'company',
    })

    return NextResponse.json({ message: `Offer ${status} successfully` })
  } catch (error) {
    return unavailable('offers/update', error)
  }
}
