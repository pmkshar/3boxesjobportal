import { NextRequest, NextResponse } from 'next/server'

/**
 * Bulk Notification API
 *
 * POST /api/notifications/bulk
 *
 * Send bulk notifications to a filtered group of users.
 * Supports broadcasting to all users, candidates, recruiters, or companies.
 *
 * Body:
 *   recipientFilter: string  — 'all_users' | 'all_candidates' | 'all_recruiters' | 'all_companies' | 'specific_user_ids'
 *   userIds?: string[]       — Required when recipientFilter is 'specific_user_ids'
 *   type: string
 *   title: string
 *   message: string
 *   link?: string
 *   emailTemplate?: string
 *   emailData?: object | { perUser: true } — If perUser, emailData will be resolved per user
 *
 * Auth: SUPER_ADMIN or ADMIN JWT
 */

export const dynamic = 'force-dynamic'

import { db } from '@/lib/db'
import { dispatchBulkNotifications } from '@/lib/email/notification-dispatcher'
import type { TemplateName } from '@/lib/email/templates'

const VALID_FILTERS = ['all_users', 'all_candidates', 'all_recruiters', 'all_companies', 'specific_user_ids'] as const
type RecipientFilter = typeof VALID_FILTERS[number]

const VALID_TEMPLATES: TemplateName[] = [
  'applicationReceived',
  'applicationStatusUpdate',
  'interviewScheduled',
  'interviewReminder',
  'offerLetter',
  'jobAlert',
  'welcomeCandidate',
  'welcomeRecruiter',
  'welcomeCompany',
  'passwordReset',
  'emailVerification',
  'referralInvite',
]

async function verifyAuth(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) return { authorized: false, error: 'Missing Authorization header' }
  const token = authHeader.slice(7)

  const vercelToken = process.env.VERCEL_TOKEN
  if (vercelToken && token === vercelToken) return { authorized: true, method: 'vercel-token' }

  try {
    const { verifyToken } = await import('@/lib/auth')
    const payload = await verifyToken(token)
    if (payload && (payload.role === 'SUPER_ADMIN' || payload.role === 'ADMIN')) {
      return { authorized: true, method: 'admin-jwt' }
    }
    return { authorized: false, error: 'Insufficient permissions' }
  } catch {
    return { authorized: false, error: 'Invalid token' }
  }
}

export async function POST(request: NextRequest) {
  const auth = await verifyAuth(request)
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: 401 })
  }

  try {
    const body = await request.json()
    const { recipientFilter, userIds, type, title, message, link, emailTemplate, emailData, limit } = body as {
      recipientFilter: string
      userIds?: string[]
      type: string
      title: string
      message: string
      link?: string
      emailTemplate?: string
      emailData?: Record<string, unknown>
      limit?: number
    }

    // Validate required fields
    if (!recipientFilter || !VALID_FILTERS.includes(recipientFilter as RecipientFilter)) {
      return NextResponse.json({ error: `recipientFilter must be one of: ${VALID_FILTERS.join(', ')}` }, { status: 400 })
    }
    if (!type) return NextResponse.json({ error: 'type is required' }, { status: 400 })
    if (!title) return NextResponse.json({ error: 'title is required' }, { status: 400 })
    if (!message) return NextResponse.json({ error: 'message is required' }, { status: 400 })

    const validTypes = ['info', 'success', 'warning', 'error']
    if (!validTypes.includes(type)) {
      return NextResponse.json({ error: `type must be one of: ${validTypes.join(', ')}` }, { status: 400 })
    }

    // Validate email template
    let templateName: TemplateName | undefined
    if (emailTemplate) {
      if (!VALID_TEMPLATES.includes(emailTemplate as TemplateName)) {
        return NextResponse.json({
          error: `Invalid emailTemplate. Must be one of: ${VALID_TEMPLATES.join(', ')}`,
        }, { status: 400 })
      }
      templateName = emailTemplate as TemplateName
    }

    // Resolve recipient user IDs
    const maxLimit = Math.min(limit || 500, 2000) // Cap at 2000
    let targetUserIds: string[]

    if (recipientFilter === 'specific_user_ids') {
      if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
        return NextResponse.json({ error: 'userIds required when recipientFilter is "specific_user_ids"' }, { status: 400 })
      }
      targetUserIds = userIds.slice(0, maxLimit)
    } else {
      // Build filter based on recipient type
      const roleMap: Record<string, string[]> = {
        all_users: ['JOB_SEEKER', 'CORPORATE', 'RECRUITER', 'HR_MANAGER', 'INTERVIEWER'],
        all_candidates: ['JOB_SEEKER'],
        all_recruiters: ['RECRUITER', 'HR_MANAGER'],
        all_companies: ['CORPORATE'],
      }

      const roles = roleMap[recipientFilter]
      if (!roles) {
        return NextResponse.json({ error: 'Invalid recipientFilter' }, { status: 400 })
      }

      const users = await db.user.findMany({
        where: {
          role: { in: roles as any },
          isActive: true,
          emailVerified: true,
        },
        select: { id: true },
        take: maxLimit,
      })

      targetUserIds = users.map(u => u.id)

      // Filter out system emails
      const systemEmailPatterns = ['@3boxes.com', '@3boxesjobs.com', '@example.com']
      const realUsers = await db.user.findMany({
        where: {
          id: { in: targetUserIds },
          NOT: {
            OR: systemEmailPatterns.map(p => ({ email: { contains: p } })),
          },
        },
        select: { id: true },
      })
      targetUserIds = realUsers.map(u => u.id)
    }

    if (targetUserIds.length === 0) {
      return NextResponse.json({ error: 'No recipients found matching the filter', recipientFilter }, { status: 400 })
    }

    // Dispatch bulk notifications
    const result = await dispatchBulkNotifications({
      userIds: targetUserIds,
      type,
      title,
      message,
      link,
      emailTemplate: templateName,
      emailData,
    })

    return NextResponse.json({
      success: true,
      recipientFilter,
      result: {
        total: result.total,
        inAppCreated: result.inAppCreated,
        emailsSent: result.emailsSent,
        emailsSkipped: result.emailsSkipped,
        emailsFailed: result.emailsFailed,
        durationMs: result.durationMs,
      },
      ...(result.errors.length > 0 ? { errors: result.errors.slice(0, 20) } : {}),
      completedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Bulk notification error:', error)
    return NextResponse.json({ error: 'Failed to send bulk notifications' }, { status: 500 })
  }
}
