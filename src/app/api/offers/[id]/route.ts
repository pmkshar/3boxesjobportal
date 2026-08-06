import { NextRequest, NextResponse } from 'next/server'

// GET: Get offer details by ID
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db, ensureSeedData } = await import('@/lib/db')
        await ensureSeedData()

        const offer = await db.offer.findUnique({
          where: { id },
          include: {
            application: {
              include: {
                user: { select: { id: true, name: true, email: true, avatar: true, phone: true } },
                job: {
                  select: {
                    id: true, title: true, location: true, jobType: true,
                    corporate: { select: { id: true, companyName: true, companyLogo: true, location: true } },
                  },
                },
                resume: { select: { id: true, title: true, summary: true, skills: true } },
              },
            },
          },
        })

        if (!offer) {
          return NextResponse.json({ error: 'Offer not found' }, { status: 404 })
        }

        // Auto-expire if past expiry date
        if (offer.status === 'pending' && new Date(offer.expiryDate) < new Date()) {
          try {
            await db.offer.update({ where: { id }, data: { status: 'expired' } })
            offer.status = 'expired'
          } catch { /* non-critical */ }
        }

        return NextResponse.json({ offer })
      }
    } catch {
      // Fall through
    }

    return NextResponse.json({ error: 'Offer not found' }, { status: 404 })
  } catch (error) {
    console.error('Offer detail fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch offer details' }, { status: 500 })
  }
}

// PUT: Update offer (candidate accept/reject, company withdraw)
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const body = await request.json()
    const { status, candidateResponse } = body

    const validStatuses = ['accepted', 'rejected', 'withdrawn', 'pending']
    if (status && !validStatuses.includes(status)) {
      return NextResponse.json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` }, { status: 400 })
    }

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db } = await import('@/lib/db')

        // Check offer exists and is still pending
        const existingOffer = await db.offer.findUnique({ where: { id } })
        if (!existingOffer) {
          return NextResponse.json({ error: 'Offer not found' }, { status: 404 })
        }
        if (existingOffer.status !== 'pending' && status) {
          return NextResponse.json({ error: `Offer is already ${existingOffer.status} and cannot be changed` }, { status: 400 })
        }

        const data: any = {}
        if (status) data.status = status
        if (candidateResponse !== undefined) data.candidateResponse = candidateResponse
        if (status && ['accepted', 'rejected'].includes(status)) data.respondedAt = new Date()

        const offer = await db.offer.update({
          where: { id },
          data,
          include: {
            application: {
              include: {
                user: { select: { id: true, name: true, email: true } },
                job: { select: { title: true, corporate: { select: { companyName: true } } } },
              },
            },
          },
        })

        // Update application status
        if (offer.applicationId && status) {
          try {
            const appStatus = status === 'accepted' ? 'HIRED' : status === 'rejected' ? 'REJECTED' : status === 'withdrawn' ? 'WITHDRAWN' : undefined
            if (appStatus) {
              await db.application.update({
                where: { id: offer.applicationId },
                data: { status: appStatus },
              })
            }
          } catch { /* non-critical */ }
        }

        // Notification (best effort)
        if (status) {
          try {
            const actionLabel = status === 'accepted' ? 'Accepted' : status === 'rejected' ? 'Rejected' : 'Withdrawn'
            await db.notification.create({
              data: {
                userId: offer.application.user.id,
                title: `Offer ${actionLabel}`,
                message: `The offer for ${offer.position} has been ${actionLabel.toLowerCase()}.`,
                type: status === 'accepted' ? 'success' : 'warning',
              },
            })
          } catch { /* non-critical */ }
        }

        return NextResponse.json({ offer, message: status ? `Offer ${status} successfully` : 'Offer updated successfully' })
      }
    } catch {
      // Fall through
    }

    return NextResponse.json({ message: `Offer ${status || 'updated'} (demo mode)` })
  } catch (error) {
    console.error('Offer update error:', error)
    return NextResponse.json({ error: 'Failed to update offer' }, { status: 500 })
  }
}
