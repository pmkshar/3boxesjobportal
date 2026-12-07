/**
 * Support request — POST /api/support/request
 *
 * Body: { category, subject?, message, email? (guests only), page?, conversation?: [{ role, text }] }
 * Answer: { ok: true, ref: 'SR-1A2B3C' } | { error }
 *
 * Sends the request as one e-mail to the support mailbox (Admin → Site Settings, default
 * support@3boxesjobs.com) with Reply-To set to the user's own address, so the team can simply
 * answer the mail. The reference shown to the user is repeated in the subject line.
 *
 * Auth: optional. Signed-in users are identified by their token and their address is used;
 * guests must give an e-mail address. When the mail cannot be sent the user is told so and an
 * in-app notification is left for the administrator instead.
 */

import { randomBytes } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { audit, auditIpFromRequest, auditUserAgentFromRequest } from '@/lib/audit'
import { getAuthUser } from '@/lib/auth-helpers'
import { formatIst, sendAdminAlert } from '@/lib/email/admin-alerts'
import { notifyAdmins } from '@/lib/notify'
import { checkBucket, getClientIP } from '@/lib/rate-limiter'
import { getRoleLabel } from '@/lib/routes'
import { DEFAULT_SUPPORT_EMAIL, SUPPORT_CATEGORIES, supportCategoryLabel, type SupportCategory } from '@/lib/ismarq/shared'

export const dynamic = 'force-dynamic'

const REQUEST_LIMIT = 5
const REQUEST_WINDOW_MS = 60 * 60 * 1000
const MAX_MESSAGE_CHARS = 3000
const MAX_SUBJECT_CHARS = 120
/** Chat lines quoted in the e-mail, so the team sees what was already tried. */
const MAX_QUOTED_MESSAGES = 8

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function describeBrowser(userAgent: string): string {
  const os = /\bAndroid\b/.test(userAgent)
    ? 'Android'
    : /\biPhone|iPad|iPod\b/.test(userAgent)
      ? 'iOS'
      : /\bWindows\b/.test(userAgent)
        ? 'Windows'
        : /\bMac OS X\b/.test(userAgent)
          ? 'macOS'
          : /\bLinux\b/.test(userAgent)
            ? 'Linux'
            : 'Unknown device'
  const browser = /\bEdg\//.test(userAgent)
    ? 'Edge'
    : /\bOPR\//.test(userAgent)
      ? 'Opera'
      : /\bFirefox\//.test(userAgent)
        ? 'Firefox'
        : /\bChrome\//.test(userAgent)
          ? 'Chrome'
          : /\bSafari\//.test(userAgent)
            ? 'Safari'
            : 'Unknown browser'
  return `${browser} on ${os}`
}

/** "Visitor: …" / "iSmarq AI: …" lines of the conversation that led to the request. */
function quoteConversation(value: unknown): string {
  if (!Array.isArray(value)) return ''
  const lines: string[] = []
  for (const item of value.slice(-MAX_QUOTED_MESSAGES)) {
    if (!item || typeof item !== 'object') continue
    const { role, text } = item as { role?: unknown; text?: unknown }
    if (typeof text !== 'string' || !text.trim()) continue
    const who = role === 'assistant' ? 'iSmarq AI' : 'Visitor'
    lines.push(`${who}: ${text.trim().replace(/\s+/g, ' ').slice(0, 300)}`)
  }
  return lines.join('\n')
}

export async function POST(request: NextRequest) {
  // Signed-in users are limited per account, guests per IP address.
  const auth = await getAuthUser(request).catch(() => null)
  const bucket = checkBucket(
    auth ? `support-request:user:${auth.userId}` : `support-request:ip:${getClientIP(request)}`,
    REQUEST_LIMIT,
    REQUEST_WINDOW_MS
  )
  if (!bucket.allowed) {
    return NextResponse.json(
      { error: `You have already sent ${REQUEST_LIMIT} support requests in the last hour. Please e-mail us directly at ${DEFAULT_SUPPORT_EMAIL}.` },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(bucket.retryAfterMs / 1000)) } }
    )
  }

  let body: { category?: unknown; subject?: unknown; message?: unknown; email?: unknown; page?: unknown; conversation?: unknown }
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : ''
  if (message.length < 5) {
    return NextResponse.json({ error: 'Please describe what you need in at least a few words.' }, { status: 400 })
  }

  const category = (SUPPORT_CATEGORIES as readonly { value: string }[]).some((item) => item.value === body.category)
    ? (body.category as SupportCategory)
    : 'other'
  const categoryLabel = supportCategoryLabel(category)
  const subject = (typeof body.subject === 'string' ? body.subject.trim().slice(0, MAX_SUBJECT_CHARS) : '')
    || `${categoryLabel} — ${message.replace(/\s+/g, ' ').slice(0, 80)}${message.length > 80 ? '…' : ''}`

  let page = ''
  if (typeof body.page === 'string' && body.page.startsWith('/') && !body.page.startsWith('//')) {
    page = body.page.slice(0, 200)
  }

  // Who is asking: the signed-in account, or the address a guest typed.
  let name = ''
  let replyTo = ''
  let roleLabel = 'Visitor (not signed in)'
  if (auth) {
    const user = await db.user.findUnique({
      where: { id: auth.userId },
      select: { name: true, email: true, role: true },
    }).catch(() => null)
    if (!user) {
      return NextResponse.json({ error: 'Your session has expired. Please sign in again.' }, { status: 401 })
    }
    name = user.name
    replyTo = user.email
    roleLabel = getRoleLabel(user.role)
  } else {
    replyTo = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!EMAIL_PATTERN.test(replyTo)) {
      return NextResponse.json({ error: 'Please enter a valid e-mail address so the team can reply to you.' }, { status: 400 })
    }
  }

  const ref = `SR-${randomBytes(3).toString('hex').toUpperCase()}`
  const ip = auditIpFromRequest(request)
  const userAgent = auditUserAgentFromRequest(request) || ''
  const conversation = quoteConversation(body.conversation)

  const result = await sendAdminAlert({
    subject: `[Support ${ref}] ${subject}`,
    heading: 'New support request from iSmarq AI',
    intro: auth
      ? `${name} raised a support request through the iSmarq AI assistant. Reply to this e-mail to answer.`
      : 'A visitor raised a support request through the iSmarq AI assistant. Reply to this e-mail to answer.',
    rows: [
      { label: 'Reference', value: ref },
      { label: 'Name', value: name || 'Not signed in' },
      { label: 'E-mail', value: replyTo },
      { label: 'Account type', value: roleLabel },
      { label: 'Category', value: categoryLabel },
      ...(page ? [{ label: 'Page', value: page }] : []),
      { label: 'Raised at', value: formatIst() },
      { label: 'Browser', value: describeBrowser(userAgent) },
      ...(ip ? [{ label: 'IP address', value: ip }] : []),
    ],
    quote: {
      title: 'What they need',
      body: conversation ? `${message}\n\n— Their chat with iSmarq AI before raising this request —\n${conversation}` : message,
    },
    note: 'This message was sent automatically. Press “Reply” — your answer goes to the address above.',
    replyTo,
  })

  if (!result.success) {
    // The mailbox could not be reached: keep the request visible to the administrator anyway.
    await notifyAdmins({
      type: 'warning',
      title: `Support request ${ref} could not be e-mailed`,
      message: `${name || 'A visitor'} (${replyTo}): ${subject}. Details are in the audit trail.`,
      link: '/notifications',
    })
  }

  audit({
    actorEmail: replyTo,
    actorName: name || null,
    actorRole: auth?.role ?? null,
    action: 'SUPPORT_REQUEST',
    entityType: 'support',
    entityId: ref,
    entityLabel: `Support request ${ref}: ${subject}`,
    details: `${categoryLabel}${result.success ? '' : ' — e-mail failed'} — ${message.slice(0, 600)}`,
    ip,
    userAgent: userAgent || null,
  })

  if (!result.success) {
    return NextResponse.json(
      { error: `Your request was noted but could not be e-mailed just now. Please write to us directly at ${DEFAULT_SUPPORT_EMAIL}.`, ref },
      { status: 502 }
    )
  }

  return NextResponse.json({
    ok: true,
    ref,
    provider: result.provider,
    viaFallback: result.viaFallback,
    message: 'Your support request has been sent. Our team will reply to your e-mail.',
  })
}
