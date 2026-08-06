import { NextRequest, NextResponse } from 'next/server'

// GET: Get interview details by ID
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db, ensureSeedData } = await import('@/lib/db')
        await ensureSeedData()

        const interview = await db.interview.findUnique({
          where: { id },
          include: {
            user: { select: { id: true, name: true, email: true, avatar: true, phone: true } },
            application: {
              include: {
                job: {
                  select: {
                    id: true, title: true, location: true, jobType: true,
                    corporate: { select: { id: true, companyName: true, companyLogo: true } },
                  },
                },
                resume: { select: { id: true, title: true, summary: true, skills: true } },
              },
            },
          },
        })

        if (!interview) {
          return NextResponse.json({ error: 'Interview not found' }, { status: 404 })
        }

        // Get interviewer details if assigned
        let interviewer: { id: string; name: string; email: string; avatar: string | null } | null = null
        if (interview.interviewerId) {
          try {
            interviewer = await db.user.findUnique({
              where: { id: interview.interviewerId },
              select: { id: true, name: true, email: true, avatar: true },
            })
          } catch { /* non-critical */ }
        }

        return NextResponse.json({ interview, interviewer })
      }
    } catch {
      // Fall through
    }

    return NextResponse.json({ error: 'Interview not found' }, { status: 404 })
  } catch (error) {
    console.error('Interview detail fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch interview details' }, { status: 500 })
  }
}

// PUT: Update interview (add feedback, rating, AI transcript)
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const body = await request.json()
    const { feedback, rating, aiTranscript, aiFeedback, status, notes } = body

    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db } = await import('@/lib/db')

        const data: any = {}
        if (feedback !== undefined) data.feedback = feedback
        if (rating !== undefined) data.rating = rating
        if (aiTranscript !== undefined) data.aiTranscript = aiTranscript
        if (aiFeedback !== undefined) data.aiFeedback = aiFeedback
        if (status !== undefined) data.status = status
        if (notes !== undefined) data.notes = notes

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

        // If adding feedback and marking complete, update application
        if (status === 'completed' && interview.applicationId) {
          try {
            await db.application.update({
              where: { id: interview.applicationId },
              data: { status: 'INTERVIEWED' },
            })
          } catch { /* non-critical */ }
        }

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
