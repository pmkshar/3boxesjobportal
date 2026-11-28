/**
 * Notifications API (in-app alerts of the signed-in user)
 *
 *   GET    /api/notifications?unreadOnly=true&offset=0&limit=20   list + unread count
 *   PUT    /api/notifications            { id } | { id, action: 'unread' } | { all: true }
 *   DELETE /api/notifications            { id } | { read: true } | { all: true }
 *
 * Auth: Bearer access token; every query is scoped to the token's user, so nobody can read or
 * change another user's alerts. Never returns demo data — a database problem is reported as 503.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { withNotificationTable } from '@/lib/db-selfheal'
import { requireAuth } from '@/lib/auth-helpers'
import { ensureBootstrapNotifications } from '@/lib/notification-bootstrap'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 400, headers: NO_STORE })
}

function unavailable(error: unknown): NextResponse {
  console.error('[api/notifications] Database error:', error)
  return NextResponse.json(
    { error: 'Notifications are temporarily unavailable. Please try again in a moment.', notifications: [], unreadCount: 0, total: 0 },
    { status: 503, headers: NO_STORE }
  )
}

async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const params = request.nextUrl.searchParams
  const unreadOnly = params.get('unreadOnly') === 'true'
  const offset = Math.max(0, parseInt(params.get('offset') || '0', 10) || 0)
  const limit = Math.min(50, Math.max(1, parseInt(params.get('limit') || '20', 10) || 20))

  try {
    // First visit with an empty centre: derive a few real alerts from the
    // database so the bell is not blank. No-ops once the user has any alerts.
    try {
      await ensureBootstrapNotifications(auth.userId, auth.role)
    } catch (bootstrapError) {
      console.error('[api/notifications] Bootstrap alerts failed:', bootstrapError)
    }

    const [notifications, unreadCount, total] = await withNotificationTable(() =>
      Promise.all([
        db.notification.findMany({
          where: { userId: auth.userId, ...(unreadOnly ? { isRead: false } : {}) },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: offset,
          take: limit,
        }),
        db.notification.count({ where: { userId: auth.userId, isRead: false } }),
        db.notification.count({ where: { userId: auth.userId } }),
      ])
    )
    return NextResponse.json({ notifications, unreadCount, total, offset, limit }, { headers: NO_STORE })
  } catch (error) {
    return unavailable(error)
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const body = await readBody(request)
  if (!body) return badRequest('Invalid JSON body')
  const markAll = body.all === true || body.action === 'read-all'
  const id = typeof body.id === 'string' ? body.id : ''
  if (!markAll && !id) return badRequest('Provide a notification id or { all: true }')
  const isRead = body.action !== 'unread'

  try {
    const result = await withNotificationTable(async () => {
      if (markAll) {
        const res = await db.notification.updateMany({ where: { userId: auth.userId, isRead: false }, data: { isRead: true } })
        return { updated: res.count, all: true }
      }
      const res = await db.notification.updateMany({ where: { id, userId: auth.userId }, data: { isRead } })
      return { updated: res.count, id, isRead }
    })
    if (!markAll && result.updated === 0) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404, headers: NO_STORE })
    }
    return NextResponse.json({ success: true, ...result }, { headers: NO_STORE })
  } catch (error) {
    return unavailable(error)
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const body = (await readBody(request)) ?? {}
  const id = typeof body.id === 'string' ? body.id : ''
  if (!id && body.read !== true && body.all !== true) {
    return badRequest('Provide { id }, { read: true } or { all: true }')
  }

  try {
    const where = id
      ? { id, userId: auth.userId }
      : body.read === true
        ? { userId: auth.userId, isRead: true }
        : { userId: auth.userId }
    const result = await withNotificationTable(() =>
      db.notification.deleteMany({ where })
    )
    if (id && result.count === 0) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404, headers: NO_STORE })
    }
    return NextResponse.json({ success: true, deleted: result.count }, { headers: NO_STORE })
  } catch (error) {
    return unavailable(error)
  }
}
