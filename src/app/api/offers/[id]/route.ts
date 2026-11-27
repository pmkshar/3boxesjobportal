/**
 * Offer by id
 *
 *   GET          /api/offers/{id}                      details (own offer, or hiring roles)
 *   PUT | PATCH  /api/offers/{id} { status, candidateResponse? }   respond / withdraw
 *
 * Auth: Bearer access token. Candidates answer their own offer (accepted / rejected);
 * hiring roles withdraw or expire offers they made.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { forbidden, isHiringRole, requireAuth } from '@/lib/auth-helpers'
import { changeOfferStatus } from '@/lib/offer-actions'
import { notFound } from '@/lib/interview-actions'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { id } = await context.params
  try {
    const offer = await db.offer.findUnique({
      where: { id },
      include: {
        application: {
          include: {
            user: { select: { id: true, name: true, email: true, avatar: true, phone: true } },
            job: {
              select: {
                id: true,
                title: true,
                location: true,
                jobType: true,
                corporate: { select: { id: true, companyName: true, companyLogo: true, location: true } },
              },
            },
            resume: { select: { id: true, title: true, summary: true, skills: true } },
          },
        },
      },
    })
    if (!offer) return notFound('Offer not found')
    if (!isHiringRole(auth.role) && offer.application.userId !== auth.userId) {
      return forbidden('You can only view your own offers')
    }

    // Close the offer automatically when its expiry date has passed.
    if (offer.status === 'pending' && new Date(offer.expiryDate) < new Date()) {
      await db.offer.update({ where: { id }, data: { status: 'expired' } })
      offer.status = 'expired'
    }

    return NextResponse.json({ offer })
  } catch (error) {
    console.error('[api/offers/[id]] Database error:', error)
    return NextResponse.json({ error: 'Offer details are temporarily unavailable' }, { status: 503 })
  }
}

async function change(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { id } = await context.params
  let body: Record<string, unknown> | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  return changeOfferStatus(auth, id, body.status, body.candidateResponse)
}

export const PUT = change
export const PATCH = change
