import { NextRequest, NextResponse } from 'next/server'

/**
 * Notification Send API
 *
 * POST /api/notifications/send
 *
 * Send a notification to one or more users.
 * Creates in-app notification AND sends email if template is provided.
 *
 * Body:
 *   userIds: string[]       — Target user IDs
 *   type: string            — Notification type (info, success, warning, error)
 *   title: string           — Notification title
 *   message: string         — Notification message
 *   link?: string           — Optional link
 *   emailTemplate?: string  — Email template name (from template registry)
 *   emailData?: object      — Data for the email template
 *
 * Auth: SUPER_ADMIN, ADMIN, or HR_MANAGER JWT
 */

export const dynamic = 'force-dynamic'

import { db } from '@/lib/db'
import { dispatchBulkNotifications } from '@/lib/email/notification-dispatcher'
import type { TemplateName } from '@/lib/email/templates'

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
    if (payload && ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER'].includes(payload.role)) {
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
    const { userIds, type, title, message, link, emailTemplate, emailData } = body as {
      userIds: string[]
      type: string
      title: string
      message: string
      link?: string
      emailTemplate?: string
      emailData?: Record<string, unknown>
    }

    // Validate required fields
    if (!userIds || !Array.isArray(userIds) || userIds.length === 0) {
      return NextResponse.json({ error: 'userIds must be a non-empty array' }, { status: 400 })
    }
    if (!type) return NextResponse.json({ error: 'type is required' }, { status: 400 })
    if (!title) return NextResponse.json({ error: 'title is required' }, { status: 400 })
    if (!message) return NextResponse.json({ error: 'message is required' }, { status: 400 })

    // Validate type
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

    // Limit to 100 users per request
    if (userIds.length > 100) {
      return NextResponse.json({ error: 'Maximum 100 users per request. Use /api/notifications/bulk for larger batches.' }, { status: 400 })
    }

    // Verify users exist
    const existingUsers = await db.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true },
    })
    const existingIds = new Set(existingUsers.map(u => u.id))
    const invalidIds = userIds.filter(id => !existingIds.has(id))

    const validUserIds = userIds.filter(id => existingIds.has(id))

    if (validUserIds.length === 0) {
      return NextResponse.json({ error: 'No valid users found', invalidUserIds: invalidIds }, { status: 400 })
    }

    // Dispatch notifications
    const result = await dispatchBulkNotifications({
      userIds: validUserIds,
      type,
      title,
      message,
      link,
      emailTemplate: templateName,
      emailData,
    })

    return NextResponse.json({
      success: true,
      result: {
        total: result.total,
        inAppCreated: result.inAppCreated,
        emailsSent: result.emailsSent,
        emailsSkipped: result.emailsSkipped,
        emailsFailed: result.emailsFailed,
        durationMs: result.durationMs,
      },
      ...(invalidIds.length > 0 ? { warning: `${invalidIds.length} invalid user IDs skipped`, invalidUserIds: invalidIds } : {}),
      ...(result.errors.length > 0 ? { errors: result.errors.slice(0, 10) } : {}),
    })
  } catch (error) {
    console.error('Notification send error:', error)
    return NextResponse.json({ error: 'Failed to send notifications' }, { status: 500 })
  }
}
