import { NextRequest, NextResponse } from 'next/server'

// POST: Schedule a new interview
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { applicationId, interviewerId, type, scheduledAt, duration, meetingLink, meetingType, notes, userId } = body

    if (!applicationId || !userId || !scheduledAt) {
      return NextResponse.json({ error: 'applicationId, userId, and scheduledAt are required' }, { status: 400 })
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
            job: { select: { id: true, title: true, corporate: { select: { companyName: true } } } },
          },
        })
        if (!application) {
          return NextResponse.json({ error: 'Application not found' }, { status: 404 })
        }

        // Create interview record
        const interview = await db.interview.create({
          data: {
            applicationId,
            userId: application.userId,
            interviewerId: interviewerId || null,
            type: type || 'VIDEO',
            scheduledAt: new Date(scheduledAt),
            duration: duration || 60,
            meetingLink: meetingLink || null,
            meetingType: meetingType || null,
            notes: notes || null,
            status: 'scheduled',
          },
        })

        // Update application status to INTERVIEW_SCHEDULED
        await db.application.update({
          where: { id: applicationId },
          data: { status: 'INTERVIEW_SCHEDULED' },
        })

        // Send notification to candidate (best effort)
        try {
          await db.notification.create({
            data: {
              userId: application.userId,
              title: 'Interview Scheduled',
              message: `Your interview for ${application.job.title} at ${application.job.corporate.companyName} has been scheduled.`,
              type: 'success',
            },
          })
        } catch { /* non-critical */ }

        // Track analytics (best effort)
        try {
          await db.analyticsEvent.create({
            data: {
              userId: application.userId,
              eventType: 'interview_scheduled',
              category: 'interview',
              metadata: JSON.stringify({ interviewId: interview.id, applicationId, type }),
            },
          })
        } catch { /* non-critical */ }

        // Send interview scheduled email (best effort)
        try {
          const { sendTemplateEmail } = await import('@/lib/email/sender')
          const interviewDate = new Date(scheduledAt)
          await sendTemplateEmail({
            to: application.user.email,
            templateName: 'interviewScheduled',
            data: {
              candidateName: application.user.name,
              jobTitle: application.job.title,
              companyName: application.job.corporate.companyName,
              interviewDate: interviewDate.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
              interviewTime: interviewDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
              interviewType: type || 'VIDEO',
              meetingLink: meetingLink || undefined,
              durationMinutes: duration || 60,
            },
          })
        } catch { /* non-critical - email may not be configured */ }

        return NextResponse.json({ interview, message: 'Interview scheduled successfully' }, { status: 201 })
      }
    } catch {
      // Fall through to demo response
    }

    // Demo mode
    return NextResponse.json({
      interview: {
        id: `demo-intv-${Date.now()}`,
        applicationId, userId, interviewerId, type: type || 'VIDEO',
        scheduledAt, duration: duration || 60, meetingLink, meetingType, notes,
        status: 'scheduled', createdAt: new Date().toISOString(),
      },
      message: 'Interview scheduled successfully (demo mode)',
    }, { status: 201 })
  } catch (error) {
    console.error('Interview schedule error:', error)
    return NextResponse.json({ error: 'Failed to schedule interview' }, { status: 500 })
  }
}

// GET: List interviews with filters
export async function GET(request: NextRequest) {
  try {
    const interviewerId = request.nextUrl.searchParams.get('interviewerId')
    const candidateId = request.nextUrl.searchParams.get('candidateId')
    const status = request.nextUrl.searchParams.get('status')
    const applicationId = request.nextUrl.searchParams.get('applicationId')
    const dateFrom = request.nextUrl.searchParams.get('dateFrom')
    const dateTo = request.nextUrl.searchParams.get('dateTo')

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db, ensureSeedData } = await import('@/lib/db')
        await ensureSeedData()

        const where: any = {}
        if (interviewerId) where.interviewerId = interviewerId
        if (candidateId) where.userId = candidateId
        if (status) where.status = status
        if (applicationId) where.applicationId = applicationId
        if (dateFrom || dateTo) {
          where.scheduledAt = {}
          if (dateFrom) where.scheduledAt.gte = new Date(dateFrom)
          if (dateTo) where.scheduledAt.lte = new Date(dateTo)
        }

        const interviews = await db.interview.findMany({
          where,
          include: {
            user: { select: { id: true, name: true, email: true, avatar: true } },
            application: {
              include: {
                job: { select: { id: true, title: true, corporate: { select: { companyName: true, companyLogo: true } } } },
              },
            },
          },
          orderBy: { scheduledAt: 'asc' },
        })

        return NextResponse.json({ interviews })
      }
    } catch {
      // Fall through
    }

    return NextResponse.json({ interviews: [] })
  } catch (error) {
    console.error('Interviews fetch error:', error)
    return NextResponse.json({ interviews: [], error: 'Failed to fetch interviews' }, { status: 500 })
  }
}

// PUT: Update interview (reschedule, cancel, add feedback)
export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { id, status, scheduledAt, duration, meetingLink, feedback, rating, notes } = body

    if (!id) {
      return NextResponse.json({ error: 'Interview ID is required' }, { status: 400 })
    }

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db } = await import('@/lib/db')

        const data: any = {}
        if (status) data.status = status
        if (scheduledAt) data.scheduledAt = new Date(scheduledAt)
        if (duration) data.duration = duration
        if (meetingLink !== undefined) data.meetingLink = meetingLink
        if (feedback !== undefined) data.feedback = feedback
        if (rating !== undefined) data.rating = rating
        if (notes !== undefined) data.notes = notes

        // If rescheduling, update status
        if (scheduledAt && !status) data.status = 'rescheduled'

        const interview = await db.interview.update({
          where: { id },
          data,
          include: {
            user: { select: { id: true, name: true, email: true } },
            application: {
              include: {
                job: { select: { title: true, corporate: { select: { companyName: true } } } },
              },
            },
          },
        })

        // If interview completed, update application status
        if (status === 'completed' && interview.applicationId) {
          try {
            await db.application.update({
              where: { id: interview.applicationId },
              data: { status: 'INTERVIEWED' },
            })
          } catch { /* non-critical */ }
        }

        // Notification (best effort)
        try {
          const action = status === 'cancelled' ? 'Cancelled' : status === 'completed' ? 'Completed' : scheduledAt ? 'Rescheduled' : 'Updated'
          await db.notification.create({
            data: {
              userId: interview.userId,
              title: `Interview ${action}`,
              message: `Your interview has been ${action.toLowerCase()}.`,
              type: status === 'cancelled' ? 'warning' : 'info',
            },
          })
        } catch { /* non-critical */ }

        return NextResponse.json({ interview, message: 'Interview updated successfully' })
      }
    } catch {
      // Fall through
    }

    return NextResponse.json({ message: 'Interview updated (demo mode)' })
  } catch (error) {
    console.error('Interview update error:', error)
    return NextResponse.json({ error: 'Failed to update interview' }, { status: 500 })
  }
}
