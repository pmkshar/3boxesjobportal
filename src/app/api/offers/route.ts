import { NextRequest, NextResponse } from 'next/server'

// POST: Create a new offer
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { applicationId, position, salary, startDate, benefits, conditions, expiryDate } = body

    if (!applicationId || !position || !salary || !startDate || !expiryDate) {
      return NextResponse.json({ error: 'applicationId, position, salary, startDate, and expiryDate are required' }, { status: 400 })
    }

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db, ensureSeedData } = await import('@/lib/db')
        await ensureSeedData()

        // Verify application exists
        const application = await db.application.findUnique({
          where: { id: applicationId },
          include: {
            user: { select: { id: true, name: true, email: true } },
            job: { select: { id: true, title: true, corporate: { select: { id: true, companyName: true, companyLogo: true } } } },
          },
        })
        if (!application) {
          return NextResponse.json({ error: 'Application not found' }, { status: 404 })
        }

        // Create offer record
        const offer = await db.offer.create({
          data: {
            applicationId,
            position,
            salary,
            startDate: new Date(startDate),
            benefits: benefits || null,
            conditions: conditions || null,
            expiryDate: new Date(expiryDate),
            status: 'pending',
          },
        })

        // Update application status to OFFERED
        await db.application.update({
          where: { id: applicationId },
          data: { status: 'OFFERED' },
        })

        // Send notification to candidate (best effort)
        try {
          await db.notification.create({
            data: {
              userId: application.userId,
              title: 'Offer Extended!',
              message: `You have received an offer for ${position} at ${application.job.corporate.companyName}.`,
              type: 'success',
            },
          })
        } catch { /* non-critical */ }

        // Track analytics (best effort)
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

        // Send offer letter email (best effort)
        try {
          const { sendTemplateEmail } = await import('@/lib/email/sender')
          await sendTemplateEmail({
            to: application.user.email,
            templateName: 'offerLetter',
            data: {
              candidateName: application.user.name,
              jobTitle: position,
              companyName: application.job.corporate.companyName,
              salary,
              startDate: new Date(startDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
              offerExpiryDate: new Date(expiryDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
              offerLink: `${process.env.NEXT_PUBLIC_APP_URL || 'https://3boxesjobs.com'}/offers/${offer.id}`,
            },
          })
        } catch { /* non-critical - email may not be configured */ }

        return NextResponse.json({ offer, message: 'Offer created successfully' }, { status: 201 })
      }
    } catch {
      // Fall through
    }

    // Demo mode
    return NextResponse.json({
      offer: {
        id: `demo-offer-${Date.now()}`,
        applicationId, position, salary,
        startDate, expiryDate,
        benefits: benefits || null,
        conditions: conditions || null,
        status: 'pending',
        createdAt: new Date().toISOString(),
      },
      message: 'Offer created successfully (demo mode)',
    }, { status: 201 })
  } catch (error) {
    console.error('Offer create error:', error)
    return NextResponse.json({ error: 'Failed to create offer' }, { status: 500 })
  }
}

// GET: List offers with filters
export async function GET(request: NextRequest) {
  try {
    const companyId = request.nextUrl.searchParams.get('companyId')
    const status = request.nextUrl.searchParams.get('status')
    const applicationId = request.nextUrl.searchParams.get('applicationId')
    const candidateId = request.nextUrl.searchParams.get('candidateId')

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db, ensureSeedData } = await import('@/lib/db')
        await ensureSeedData()

        const where: any = {}
        if (status) where.status = status
        if (applicationId) where.applicationId = applicationId
        if (candidateId) where.application = { userId: candidateId }
        if (companyId) {
          where.application = {
            ...(where.application || {}),
            job: { corporateId: companyId },
          }
        }

        const offers = await db.offer.findMany({
          where,
          include: {
            application: {
              include: {
                user: { select: { id: true, name: true, email: true, avatar: true } },
                job: {
                  select: {
                    id: true, title: true,
                    corporate: { select: { id: true, companyName: true, companyLogo: true } },
                  },
                },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        })

        // Auto-expire offers past their expiry date
        const now = new Date()
        const expiredOffers = offers.filter(o => o.status === 'pending' && new Date(o.expiryDate) < now)
        if (expiredOffers.length > 0) {
          try {
            await Promise.all(
              expiredOffers.map(o => db.offer.update({ where: { id: o.id }, data: { status: 'expired' } }))
            )
          } catch { /* non-critical */ }
        }

        // Re-fetch if any were expired
        if (expiredOffers.length > 0) {
          const refreshedOffers = await db.offer.findMany({
            where,
            include: {
              application: {
                include: {
                  user: { select: { id: true, name: true, email: true, avatar: true } },
                  job: {
                    select: {
                      id: true, title: true,
                      corporate: { select: { id: true, companyName: true, companyLogo: true } },
                    },
                  },
                },
              },
            },
            orderBy: { createdAt: 'desc' },
          })
          return NextResponse.json({ offers: refreshedOffers })
        }

        return NextResponse.json({ offers })
      }
    } catch {
      // Fall through
    }

    return NextResponse.json({ offers: [] })
  } catch (error) {
    console.error('Offers fetch error:', error)
    return NextResponse.json({ offers: [], error: 'Failed to fetch offers' }, { status: 500 })
  }
}

// PUT: Update offer status (accepted, rejected, withdrawn, expired)
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { id, status, candidateResponse } = body

    if (!id || !status) {
      return NextResponse.json({ error: 'Offer ID and status are required' }, { status: 400 })
    }

    const validStatuses = ['accepted', 'rejected', 'withdrawn', 'expired', 'pending']
    if (!validStatuses.includes(status)) {
      return NextResponse.json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` }, { status: 400 })
    }

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db } = await import('@/lib/db')

        const data: any = { status }
        if (candidateResponse !== undefined) data.candidateResponse = candidateResponse
        if (['accepted', 'rejected'].includes(status)) data.respondedAt = new Date()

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

        // Update application status based on offer response
        if (offer.applicationId) {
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
        try {
          const actionLabel = status === 'accepted' ? 'Accepted' : status === 'rejected' ? 'Rejected' : status === 'withdrawn' ? 'Withdrawn' : 'Updated'
          await db.notification.create({
            data: {
              userId: offer.application.user.id,
              title: `Offer ${actionLabel}`,
              message: `The offer for ${offer.position} has been ${actionLabel.toLowerCase()}.`,
              type: status === 'accepted' ? 'success' : status === 'rejected' ? 'warning' : 'info',
            },
          })
        } catch { /* non-critical */ }

        return NextResponse.json({ offer, message: `Offer ${status} successfully` })
      }
    } catch {
      // Fall through
    }

    return NextResponse.json({ message: `Offer ${status} (demo mode)` })
  } catch (error) {
    console.error('Offer update error:', error)
    return NextResponse.json({ error: 'Failed to update offer' }, { status: 500 })
  }
}
