/**
 * Interview scheduling and changes — shared by /api/interviews and /api/interviews/[id].
 *
 * Every function expects a signed-in hiring user (HIRING_ROLES) and answers with a ready-made
 * NextResponse. Server-side only.
 */

import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { CANDIDATE_SCHEDULE_PATH, notifyInterviewCancelled, notifyInterviewScheduled, notifyUser } from '@/lib/notify'
import { forbidden, type AuthUser } from '@/lib/auth-helpers'

/** Values of the InterviewType enum (prisma/schema.prisma). */
export const INTERVIEW_TYPES = ['PHONE', 'VIDEO', 'IN_PERSON', 'AI_MOCK', 'TECHNICAL', 'HR', 'BEHAVIORAL', 'CODING'] as const
const INTERVIEW_STATUSES = ['scheduled', 'completed', 'cancelled', 'rescheduled']

const applicationInclude = {
  user: { select: { id: true, name: true } },
  job: { include: { corporate: { select: { id: true, companyName: true, userId: true } } } },
} as const

type JobOwner = { corporate: { userId: string } } | null | undefined

/** Employers may only act on applications to their own company's jobs. */
export function ownsJob(auth: AuthUser, job: JobOwner): boolean {
  return auth.role !== 'CORPORATE' || job?.corporate.userId === auth.userId
}

export function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400 })
}

export function notFound(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 404 })
}

export function unavailable(context: string, error: unknown): NextResponse {
  console.error(`[${context}]`, error)
  return NextResponse.json({ error: 'This action is temporarily unavailable. Please try again in a moment.' }, { status: 503 })
}

/** Valid `Date` from a client value, or null. */
export function parseDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** Only http(s) links are stored — they end up in emails sent on behalf of the portal. */
export function safeLink(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}

export function clipText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.slice(0, max)
  return text.trim() ? text : null
}

export async function scheduleInterview(auth: AuthUser, input: Record<string, unknown>): Promise<NextResponse> {
  const applicationId = typeof input.applicationId === 'string' ? input.applicationId.trim() : ''
  if (!applicationId) return badRequest('applicationId is required')
  const when = parseDate(input.scheduledAt)
  if (!when) return badRequest('scheduledAt must be a valid date and time')

  try {
    const application = await db.application.findUnique({ where: { id: applicationId }, include: applicationInclude })
    if (!application) return notFound('Application not found')
    if (!ownsJob(auth, application.job)) {
      return forbidden("You can only schedule interviews for applications to your own company's jobs")
    }

    const requestedType = String(input.type || 'VIDEO').toUpperCase()
    const type = (INTERVIEW_TYPES as readonly string[]).includes(requestedType) ? requestedType : 'VIDEO'
    const duration = Math.min(480, Math.max(5, Math.round(Number(input.duration)) || 60))
    const interviewerId = typeof input.interviewerId === 'string' ? input.interviewerId.trim() : ''
    let interviewerName: string | null = null
    if (interviewerId) {
      const interviewer = await db.user.findUnique({ where: { id: interviewerId }, select: { name: true } })
      if (!interviewer) return badRequest('Interviewer not found')
      interviewerName = interviewer.name
    }

    const interview = await db.interview.create({
      data: {
        applicationId,
        userId: application.userId,
        interviewerId: interviewerId || null,
        type: type as (typeof INTERVIEW_TYPES)[number],
        scheduledAt: when,
        duration,
        meetingLink: safeLink(input.meetingLink),
        meetingType: clipText(input.meetingType, 50),
        notes: clipText(input.notes, 5000),
        status: 'scheduled',
      },
    })
    await db.application.update({ where: { id: applicationId }, data: { status: 'INTERVIEW_SCHEDULED' } })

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

    await notifyInterviewScheduled({
      candidateId: application.userId,
      candidateName: application.user.name,
      jobTitle: application.job.title,
      companyName: application.job.corporate.companyName,
      when,
      type,
      meetingLink: interview.meetingLink,
      interviewerName,
      durationMinutes: duration,
    })

    return NextResponse.json({ interview, message: 'Interview scheduled successfully' }, { status: 201 })
  } catch (error) {
    return unavailable('interviews/schedule', error)
  }
}

export async function updateInterview(auth: AuthUser, id: string, patch: Record<string, unknown>): Promise<NextResponse> {
  if (!id) return badRequest('Interview ID is required')

  try {
    const existing = await db.interview.findUnique({ where: { id }, include: { application: { include: applicationInclude } } })
    if (!existing) return notFound('Interview not found')
    if (existing.applicationId && !ownsJob(auth, existing.application?.job)) {
      return forbidden("You can only manage interviews for applications to your own company's jobs")
    }

    const data: Record<string, unknown> = {}
    const status = typeof patch.status === 'string' ? patch.status.trim().toLowerCase() : ''
    if (status) {
      if (!INTERVIEW_STATUSES.includes(status)) {
        return badRequest(`status must be one of: ${INTERVIEW_STATUSES.join(', ')}`)
      }
      data.status = status
    }
    if (patch.scheduledAt !== undefined) {
      const when = parseDate(patch.scheduledAt)
      if (!when) return badRequest('scheduledAt must be a valid date and time')
      data.scheduledAt = when
    }
    if (patch.duration !== undefined) {
      const duration = Math.round(Number(patch.duration))
      if (!(duration >= 5 && duration <= 480)) return badRequest('duration must be between 5 and 480 minutes')
      data.duration = duration
    }
    if (patch.meetingLink !== undefined) data.meetingLink = safeLink(patch.meetingLink)
    if (patch.meetingType !== undefined) data.meetingType = clipText(patch.meetingType, 50)
    const notes = patch.notes !== undefined ? clipText(patch.notes, 5000) : undefined
    if (notes !== undefined) data.notes = notes
    if (patch.feedback !== undefined) data.feedback = clipText(patch.feedback, 5000) || ''
    if (patch.aiTranscript !== undefined) data.aiTranscript = clipText(patch.aiTranscript, 20000)
    if (patch.aiFeedback !== undefined) data.aiFeedback = clipText(patch.aiFeedback, 5000)
    if (patch.rating !== undefined) {
      const rating = Number(patch.rating)
      if (!(rating >= 1 && rating <= 5)) return badRequest('rating must be between 1 and 5')
      data.rating = rating
    }
    if (patch.scheduledAt !== undefined && !status) data.status = 'rescheduled'
    if (Object.keys(data).length === 0) return badRequest('Nothing to update')

    const interview = await db.interview.update({ where: { id }, data })

    if (status === 'completed' && existing.applicationId) {
      await db.application.update({ where: { id: existing.applicationId }, data: { status: 'INTERVIEWED' } })
    }

    // Tell the candidate what changed (best effort — the update itself already succeeded).
    try {
      const application = existing.application
      if (application) {
        const people = {
          candidateId: existing.userId,
          candidateName: application.user.name,
          jobTitle: application.job.title,
          companyName: application.job.corporate.companyName,
        }
        const moved = data.scheduledAt !== undefined && new Date(existing.scheduledAt).getTime() !== new Date(interview.scheduledAt).getTime()
        if (moved) {
          await notifyInterviewScheduled({
            ...people,
            when: interview.scheduledAt,
            type: interview.type,
            meetingLink: interview.meetingLink,
            durationMinutes: interview.duration,
          })
        } else if (status === 'cancelled' && existing.status !== 'cancelled') {
          await notifyInterviewCancelled(people)
        } else if (status === 'completed') {
          await notifyUser(existing.userId, {
            type: 'info',
            title: 'Interview completed',
            message: `Your interview for ${people.jobTitle} at ${people.companyName} is marked as completed. You will be notified about the next steps.`,
            link: CANDIDATE_SCHEDULE_PATH,
          })
        }
      } else {
        await notifyUser(existing.userId, {
          type: status === 'cancelled' ? 'warning' : 'info',
          title: status === 'cancelled' ? 'Interview cancelled' : 'Interview updated',
          message: status === 'cancelled' ? 'Your interview has been cancelled.' : 'Your interview details have been updated.',
          link: CANDIDATE_SCHEDULE_PATH,
        })
      }
    } catch { /* non-critical */ }

    return NextResponse.json({ interview, message: 'Interview updated successfully' })
  } catch (error) {
    return unavailable('interviews/update', error)
  }
}
