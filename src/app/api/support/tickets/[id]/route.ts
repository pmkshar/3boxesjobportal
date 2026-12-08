/**
 * Support ticket detail — GET/POST/PATCH /api/support/tickets/[id]
 *
 * GET    The ticket with its full conversation. The owner and admins only.
 * POST   Adds a message. A ticket holder's reply re-opens the ticket ("open");
 *        an admin reply moves it to "in progress". The other side gets an
 *        in-app notification. Body: { message }.
 * PATCH  Admins may set { status } and/or { priority }; the owner may close
 *        their own ticket ({ status: 'closed' }).
 *
 * Auth: required; ownership checked against the ticket's userId.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { audit, auditIpFromRequest, auditUserAgentFromRequest } from '@/lib/audit'
import { getAuthUser } from '@/lib/auth-helpers'
import { notifyAdmins } from '@/lib/notify'
import { notifyUser } from '@/lib/notify'
import { checkBucket } from '@/lib/rate-limiter'
import { withSupportTicketTable, withSupportTicketMessageTable } from '@/lib/db-selfheal'

export const dynamic = 'force-dynamic'

const MAX_MESSAGE_CHARS = 3000
const POST_LIMIT = 40
const POST_WINDOW_MS = 60 * 60 * 1000

const STATUSES = ['open', 'progress', 'resolved', 'closed'] as const
const PRIORITIES = ['low', 'medium', 'high'] as const

function isAdminRole(role?: string): boolean {
  return role === 'ADMIN' || role === 'SUPER_ADMIN'
}

async function loadTicket(id: string) {
  return withSupportTicketMessageTable(() => withSupportTicketTable(() => db.supportTicket.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, role: true } },
      messages: { orderBy: { createdAt: 'asc' } },
    },
  }))).catch(() => null)
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthUser(request).catch(() => null)
  if (!auth) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })

  const { id } = await params
  const ticket = await loadTicket(id)
  if (!ticket) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 })
  if (!isAdminRole(auth.role) && ticket.userId !== auth.userId) {
    return NextResponse.json({ error: 'You can only open your own tickets.' }, { status: 403 })
  }

  return NextResponse.json({
    ticket: {
      id: ticket.id,
      ref: ticket.ref,
      subject: ticket.subject,
      category: ticket.category,
      priority: ticket.priority,
      status: ticket.status,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      user: { name: ticket.user.name, email: ticket.user.email, role: ticket.user.role },
      messages: ticket.messages.map((m) => ({
        id: m.id,
        senderRole: m.senderRole,
        senderName: m.senderName,
        body: m.body,
        createdAt: m.createdAt,
      })),
    },
  })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthUser(request).catch(() => null)
  if (!auth) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })

  const bucket = checkBucket(`support-ticket:post:${auth.userId}`, POST_LIMIT, POST_WINDOW_MS)
  if (!bucket.allowed) {
    return NextResponse.json(
      { error: 'Too many messages in a short time. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(bucket.retryAfterMs / 1000)) } }
    )
  }

  const { id } = await params
  const ticket = await loadTicket(id)
  if (!ticket) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 })

  const admin = isAdminRole(auth.role)
  if (!admin && ticket.userId !== auth.userId) {
    return NextResponse.json({ error: 'You can only reply to your own tickets.' }, { status: 403 })
  }

  let body: { message?: unknown }
  try {
    body = await request.json()
  } catch {
    body = {}
  }
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : ''
  if (message.length < 1) return NextResponse.json({ error: 'Please type a message.' }, { status: 400 })

  let senderName = ticket.user.name || ticket.user.email
  if (admin) {
    const adminUser = await db.user.findUnique({ where: { id: auth.userId }, select: { name: true, email: true } }).catch(() => null)
    senderName = adminUser?.name || 'Support Team'
  }
  const isSupportReply = admin && ticket.userId !== auth.userId

  const [, updated] = await withSupportTicketMessageTable(() => withSupportTicketTable(() => db.$transaction([
    db.supportTicketMessage.create({
      data: { ticketId: ticket.id, senderRole: admin ? 'admin' : 'user', senderName, body: message },
    }),
    db.supportTicket.update({
      where: { id: ticket.id },
      data: { status: isSupportReply ? 'progress' : 'open' },
      select: { id: true, status: true },
    }),
  ])))

  audit({
    actorEmail: ticket.user.email,
    actorName: senderName || null,
    actorRole: auth.role ?? null,
    action: isSupportReply ? 'SUPPORT_TICKET_REPLY' : 'SUPPORT_TICKET_MESSAGE',
    entityType: 'support_ticket',
    entityId: ticket.id,
    entityLabel: `Support ticket ${ticket.ref}`,
    details: `${isSupportReply ? 'support reply' : 'user message'} — ${message.slice(0, 200)}`,
    ip: auditIpFromRequest(request),
    userAgent: auditUserAgentFromRequest(request) || null,
  })

  // Tell the other side a reply arrived.
  if (isSupportReply) {
    await notifyUser(ticket.userId, {
      type: 'info',
      title: `Support replied to ${ticket.ref}`,
      message: `${senderName}: ${message.slice(0, 140)}`,
      link: '/candidate/support',
    }).catch(() => {})
  } else {
    await notifyAdmins({
      type: 'info',
      title: `New message on ticket ${ticket.ref}`,
      message: `${senderName}: ${message.slice(0, 140)}`,
      link: '/admin/support',
    }).catch(() => {})
  }

  return NextResponse.json({ ok: true, status: updated.status })
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getAuthUser(request).catch(() => null)
  if (!auth) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 })

  const { id } = await params
  const ticket = await loadTicket(id)
  if (!ticket) return NextResponse.json({ error: 'Ticket not found.' }, { status: 404 })

  const admin = isAdminRole(auth.role)
  if (!admin && ticket.userId !== auth.userId) {
    return NextResponse.json({ error: 'You can only manage your own tickets.' }, { status: 403 })
  }

  let body: { status?: unknown; priority?: unknown }
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  const data: { status?: string; priority?: string } = {}
  if (typeof body.status === 'string' && (STATUSES as readonly string[]).includes(body.status)) {
    // The owner may only close (or re-open) their own ticket.
    if (!admin && !['closed', 'open'].includes(body.status)) {
      return NextResponse.json({ error: 'You can close or re-open your ticket; the support team manages the rest.' }, { status: 403 })
    }
    data.status = body.status
  }
  if (admin && typeof body.priority === 'string' && (PRIORITIES as readonly string[]).includes(body.priority)) {
    data.priority = body.priority
  }
  if (!data.status && !data.priority) {
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 })
  }

  const updated = await withSupportTicketTable(() => db.supportTicket.update({
    where: { id: ticket.id },
    data,
    select: { id: true, ref: true, status: true, priority: true },
  }))

  audit({
    actorEmail: ticket.user.email,
    actorName: null,
    actorRole: auth.role ?? null,
    action: 'SUPPORT_TICKET_UPDATE',
    entityType: 'support_ticket',
    entityId: ticket.id,
    entityLabel: `Support ticket ${ticket.ref}`,
    details: JSON.stringify(data),
    ip: auditIpFromRequest(request),
    userAgent: auditUserAgentFromRequest(request) || null,
  })

  return NextResponse.json({ ok: true, ticket: updated })
}
