/**
 * Support tickets — GET/POST /api/support/tickets
 *
 * GET  Lists tickets for the signed-in account. Candidates and corporates see
 *      their own tickets; admins see every ticket in the system. Each ticket
 *      carries its conversation preview (last message), so the lists can show
 *      "last activity" without extra round-trips.
 *      Answer: { tickets: [...], stats: { open, progress, resolved, closed, total } }
 * POST Creates a ticket: { subject, category?, priority?, message }.
 *      The first message is stored as the opener, admins are notified and the
 *      action is audited.
 *      Answer: { ok: true, ticket: { id, ref } }
 *
 * Auth: required for both verbs.
 */

import { randomBytes } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { audit, auditIpFromRequest, auditUserAgentFromRequest } from '@/lib/audit'
import { getAuthUser } from '@/lib/auth-helpers'
import { notifyAdmins } from '@/lib/notify'
import { checkBucket } from '@/lib/rate-limiter'
import { getRoleLabel } from '@/lib/routes'
import { withSupportTicketTable, withSupportTicketMessageTable } from '@/lib/db-selfheal'

export const dynamic = 'force-dynamic'

const CREATE_LIMIT = 5
const CREATE_WINDOW_MS = 60 * 60 * 1000
const MAX_SUBJECT_CHARS = 120
const MAX_MESSAGE_CHARS = 3000

const CATEGORIES = ['account', 'jobs', 'applications', 'technical', 'billing', 'other', 'chat'] as const
const PRIORITIES = ['low', 'medium', 'high'] as const

/** Admin roles that may read and manage every ticket. */
function isAdminRole(role?: string): boolean {
  return role === 'ADMIN' || role === 'SUPER_ADMIN'
}

export async function GET(request: NextRequest) {
  const auth = await getAuthUser(request).catch(() => null)
  if (!auth) return NextResponse.json({ error: 'Please sign in to see your support tickets.' }, { status: 401 })

  const admin = isAdminRole(auth.role)
  const statusFilter = request.nextUrl.searchParams.get('status')
  const validStatus = statusFilter && ['open', 'progress', 'resolved', 'closed'].includes(statusFilter)
    ? statusFilter
    : null

  const tickets = await withSupportTicketTable(() => db.supportTicket.findMany({
    where: {
      ...(admin ? {} : { userId: auth.userId }),
      ...(validStatus ? { status: validStatus } : {}),
    },
    orderBy: { updatedAt: 'desc' },
    take: 200,
    include: {
      user: { select: { name: true, email: true, role: true, avatar: true } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, senderRole: true, createdAt: true } },
    },
  }))

  const grouped = await withSupportTicketTable(() => db.supportTicket.groupBy({
    by: ['status'],
    ...(admin ? {} : { where: { userId: auth.userId } }),
    _count: { _all: true },
  }))
  const stats = { open: 0, progress: 0, resolved: 0, closed: 0, total: 0 }
  for (const g of grouped) {
    const key = g.status as keyof typeof stats
    if (key in stats && key !== 'total') {
      stats[key] = g._count._all
      stats.total += g._count._all
    }
  }

  return NextResponse.json({
    tickets: tickets.map((t) => ({
      id: t.id,
      ref: t.ref,
      subject: t.subject,
      category: t.category,
      priority: t.priority,
      status: t.status,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      user: admin ? { name: t.user.name, email: t.user.email, role: t.user.role, avatar: t.user.avatar } : undefined,
      lastMessage: t.messages[0]
        ? { body: t.messages[0].body.slice(0, 160), senderRole: t.messages[0].senderRole, createdAt: t.messages[0].createdAt }
        : null,
      messageCount: undefined as number | undefined,
    })),
    stats,
  })
}

export async function POST(request: NextRequest) {
  const auth = await getAuthUser(request).catch(() => null)
  if (!auth) return NextResponse.json({ error: 'Please sign in to raise a ticket.' }, { status: 401 })

  const bucket = checkBucket(`support-ticket:create:${auth.userId}`, CREATE_LIMIT, CREATE_WINDOW_MS)
  if (!bucket.allowed) {
    return NextResponse.json(
      { error: `You have raised ${CREATE_LIMIT} tickets in the last hour. Please wait a little or continue an existing ticket.` },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(bucket.retryAfterMs / 1000)) } }
    )
  }

  let body: { subject?: unknown; category?: unknown; priority?: unknown; message?: unknown }
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, MAX_SUBJECT_CHARS) : ''
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : ''
  if (subject.length < 4) return NextResponse.json({ error: 'Please give the ticket a short subject.' }, { status: 400 })
  if (message.length < 5) return NextResponse.json({ error: 'Please describe the issue in a few words.' }, { status: 400 })

  const category = typeof body.category === 'string' && (CATEGORIES as readonly string[]).includes(body.category)
    ? body.category
    : 'other'
  const priority = typeof body.priority === 'string' && (PRIORITIES as readonly string[]).includes(body.priority)
    ? body.priority
    : 'medium'

  const user = await db.user.findUnique({
    where: { id: auth.userId },
    select: { name: true, email: true, role: true },
  }).catch(() => null)
  if (!user) return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 })

  const ref = `TKT-${randomBytes(3).toString('hex').toUpperCase()}`
  const ticket = await withSupportTicketMessageTable(() => withSupportTicketTable(() => db.supportTicket.create({
    data: {
      ref,
      userId: auth.userId,
      subject: subject.slice(0, MAX_SUBJECT_CHARS),
      category,
      priority,
      status: 'open',
      messages: {
        create: {
          senderRole: 'user',
          senderName: user.name || user.email,
          body: message,
        },
      },
    },
    select: { id: true, ref: true },
  })))

  const ip = auditIpFromRequest(request)
  audit({
    actorEmail: user.email,
    actorName: user.name || null,
    actorRole: auth.role ?? null,
    action: 'SUPPORT_TICKET_CREATE',
    entityType: 'support_ticket',
    entityId: ticket.id,
    entityLabel: `Support ticket ${ref}: ${subject}`,
    details: `category=${category} priority=${priority}`,
    ip,
    userAgent: auditUserAgentFromRequest(request) || null,
  })

  await notifyAdmins({
    type: 'info',
    title: `New support ticket ${ref}`,
    message: `${user.name || user.email} (${getRoleLabel(user.role)}): ${subject}`,
    link: '/admin/support',
  }).catch(() => {})

  return NextResponse.json({ ok: true, ticket })
}
