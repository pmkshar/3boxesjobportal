/**
 * Company verification (admin application)
 *
 *   GET /api/admin/companies?status=all|pending|verified|rejected&search=   list companies
 *   PUT /api/admin/companies { companyId, action: approve | reject | request_info, notes?, reason? }
 *
 * Auth: Bearer access token of an administrator (SUPER_ADMIN or ADMIN). Every decision creates
 * an in-app alert for the company and queues the email after the response.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { notifyCompany, notifyCompanyVerified } from '@/lib/notify'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status') || 'all'
    const search = searchParams.get('search') || ''

    const where: Record<string, unknown> = {}
    if (status === 'pending') {
      where.AND = [
        { isVerified: false },
        { OR: [{ description: null }, { NOT: { description: { contains: '[REJECTED' } } }] },
      ]
    } else if (status === 'awaiting-review') {
      // Companies that uploaded documents and wait for a decision.
      where.verificationStatus = 'PENDING'
    } else if (status === 'verified') {
      where.isVerified = true
    } else if (status === 'rejected') {
      // A rejection is stored as the marker "[REJECTED: reason]" at the end of the description.
      where.isVerified = false
      where.description = { contains: '[REJECTED' }
    }

    if (search) {
      where.OR = [
        { companyName: { contains: search } },
        { industry: { contains: search } },
        { location: { contains: search } },
      ]
    }

    // The owning user is attached in a second query on purpose: a required
    // relation whose row is missing (orphaned imported profile) makes Prisma
    // throw "Inconsistent query result", which would empty the whole list.
    const profiles = await db.corporateProfile.findMany({
      where,
      include: {
        jobs: { select: { id: true, title: true, status: true }, take: 5 },
        // Compliance documents — metadata only, never the file bytes.
        documents: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, docType: true, fileName: true, fileType: true, fileSize: true,
            status: true, rejectionNote: true, createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })
    const ownerIds = [...new Set(profiles.map((profile) => profile.userId))]
    const owners = ownerIds.length > 0
      ? await db.user.findMany({
          where: { id: { in: ownerIds } },
          select: { id: true, name: true, email: true, phone: true, avatar: true, createdAt: true },
        })
      : []
    const ownerMap = new Map(owners.map((owner) => [owner.id, owner]))
    const companies = profiles.map((profile) => ({ ...profile, user: ownerMap.get(profile.userId) ?? null }))

    const total = await db.corporateProfile.count({ where })
    const verified = await db.corporateProfile.count({ where: { isVerified: true } })
    const awaitingReview = await db.corporateProfile.count({ where: { verificationStatus: 'PENDING' } })

    return NextResponse.json({ companies, stats: { total, pending: Math.max(0, total - verified), verified, awaitingReview } }, { headers: NO_STORE })
  } catch (error) {
    console.error('[admin/companies] GET error:', error)
    return NextResponse.json({ error: 'Failed to fetch companies' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown> | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  const companyId = typeof body?.companyId === 'string' ? body.companyId.trim() : ''
  const action = typeof body?.action === 'string' ? body.action.trim() : ''
  const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 1000) : ''
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : ''

  if (!companyId || !action) {
    return NextResponse.json({ error: 'companyId and action are required' }, { status: 400 })
  }

  try {
    const company = await db.corporateProfile.findUnique({
      where: { id: companyId },
      include: { user: { select: { id: true, name: true, email: true } } },
    })
    if (!company) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 })
    }

    const contactName = company.user.name
    const description = company.description || ''

    if (action === 'approve') {
      const updated = await db.corporateProfile.update({
        where: { id: companyId },
        data: {
          isVerified: true,
          verificationStatus: 'APPROVED',
          verificationNote: notes || null,
          verificationReviewedAt: new Date(),
          description: description.replace(/\s*\[REJECTED(?::[^\]]*)?\]\s*/g, ' ').trim() || description,
        },
      })
      await db.companyDocument.updateMany({
        where: { corporateId: companyId, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedAt: new Date(), reviewedBy: auth.userId },
      })
      await notifyCompanyVerified({
        corporateId: company.id,
        contactName,
        companyName: company.companyName,
        approved: true,
        note: notes || null,
      })
      return NextResponse.json({ company: updated, message: 'Company approved successfully' })
    }

    if (action === 'reject') {
      if (!reason) {
        return NextResponse.json({ error: 'Reason is required for rejection' }, { status: 400 })
      }
      const baseDescription = description.replace(/\s*\[REJECTED(?::[^\]]*)?\]\s*/g, ' ').trim()
      const updated = await db.corporateProfile.update({
        where: { id: companyId },
        data: {
          isVerified: false,
          verificationStatus: 'REJECTED',
          verificationNote: reason,
          verificationReviewedAt: new Date(),
          description: `${baseDescription} [REJECTED: ${reason}]`.trim(),
        },
      })
      await db.companyDocument.updateMany({
        where: { corporateId: companyId, status: 'PENDING' },
        data: { status: 'REJECTED', rejectionNote: reason, reviewedAt: new Date(), reviewedBy: auth.userId },
      })
      await notifyCompanyVerified({
        corporateId: company.id,
        contactName,
        companyName: company.companyName,
        approved: false,
        note: reason,
      })
      return NextResponse.json({ company: updated, message: 'Company rejected' })
    }

    if (action === 'request_info') {
      if (!notes) {
        return NextResponse.json({ error: 'notes are required to request information' }, { status: 400 })
      }
      await notifyCompany(company.id, {
        type: 'info',
        title: 'Additional information required',
        message: `To verify ${company.companyName} we need more information: ${notes}`,
        link: '/employer/profile',
        emailTemplate: 'genericAlert',
        emailData: {
          name: contactName,
          title: 'Additional information required',
          message: `To verify ${company.companyName} on 3 Boxes Jobs we need some more information: ${notes}\n\nPlease update your company profile and submit it again.`,
          link: '/employer/profile',
          portal: 'employer',
        },
      })
      return NextResponse.json({ message: 'Info request sent to company' })
    }

    return NextResponse.json({ error: 'Invalid action. Use: approve, reject, request_info' }, { status: 400 })
  } catch (error) {
    console.error('[admin/companies] PUT error:', error)
    return NextResponse.json({ error: 'Failed to update company' }, { status: 500 })
  }
}
