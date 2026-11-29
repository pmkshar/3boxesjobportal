/**
 * E-mails of one agent
 *
 *   GET  /api/agents/{id}/emails?page=&limit=&status=    stored e-mails, newest first
 *   POST /api/agents/{id}/emails { toEmail, subject, body, toName?, company?, templateId? }
 *        send one e-mail now and store the mail server's answer
 *
 * Auth: Bearer access token of an administrator. Sending needs a configured mail provider
 * (SMTP settings or Resend) and counts against the agent's daily limit.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { NO_STORE, dailyAllowance, emailDeliveryConfigured, recordDailyActivity } from '@/lib/agents'
import { EMAIL_NOT_CONFIGURED_MESSAGE, sendEmail } from '@/lib/email/sender'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const searchParams = request.nextUrl.searchParams
    const page = Math.max(parseInt(searchParams.get('page') || '1') || 1, 1)
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20') || 20, 1), 100)
    const status = searchParams.get('status') || undefined

    const agent = await db.aIAgent.findUnique({ where: { id }, select: { id: true } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })

    const where: Record<string, unknown> = { agentId: id }
    if (status) where.status = status.toUpperCase()

    const [total, emails] = await Promise.all([
      db.aIAgentEmail.count({ where }),
      db.aIAgentEmail.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    ])

    return NextResponse.json({ emails, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }, { headers: NO_STORE })
  } catch (error) {
    console.error('[agents/emails] Error:', error)
    return NextResponse.json({ error: 'Failed to load e-mails. Please try again.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown> = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }

  const toEmail = typeof body.toEmail === 'string' ? body.toEmail.trim() : ''
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 300) : ''
  const emailBody = typeof body.body === 'string' ? body.body.slice(0, 100000) : ''
  if (!EMAIL_PATTERN.test(toEmail) || !subject || !emailBody) {
    return NextResponse.json({ error: 'A valid toEmail, subject and body are required' }, { status: 400 })
  }

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    if (agent.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Cannot send e-mails for an inactive agent' }, { status: 400 })
    }
    if (dailyAllowance(agent) <= 0) {
      return NextResponse.json({ error: `Daily e-mail limit (${agent.dailyLimit}) reached` }, { status: 429 })
    }
    if (!(await emailDeliveryConfigured())) {
      return NextResponse.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, { status: 503 })
    }

    const now = new Date()
    const toName = typeof body.toName === 'string' ? body.toName.trim().slice(0, 200) || null : null
    const company = typeof body.company === 'string' ? body.company.trim().slice(0, 200) || null : null
    const templateId = typeof body.templateId === 'string' ? body.templateId.trim() || null : null

    const sendResult = await sendEmail({ to: toEmail, subject, html: emailBody })

    const emailRecord = await db.aIAgentEmail.create({
      data: {
        agentId: id,
        toEmail,
        toName,
        company,
        subject,
        body: emailBody,
        templateId,
        followUpSequence: 0,
        status: sendResult.success ? 'SENT' : 'FAILED',
        sentAt: sendResult.success ? now : null,
        bouncedReason: sendResult.success ? null : sendResult.error || null,
      },
    })

    // Counters follow the mail server's answer, not the attempt.
    const sentToday = agent.dailyLimit - dailyAllowance(agent)
    await db.aIAgent.update({
      where: { id },
      data: {
        totalEmailsSent: agent.totalEmailsSent + (sendResult.success ? 1 : 0),
        totalFailed: agent.totalFailed + (sendResult.success ? 0 : 1),
        dailySent: sentToday + 1,
        dailyResetAt: now,
        lastRunAt: now,
      },
    })
    await recordDailyActivity(id, { tasksCompleted: sendResult.success ? 1 : 0, tasksFailed: sendResult.success ? 0 : 1, emailsSent: sendResult.success ? 1 : 0, emailsFailed: sendResult.success ? 0 : 1 })

    return NextResponse.json(
      {
        email: emailRecord,
        success: sendResult.success,
        message: sendResult.success ? 'The mail server accepted the e-mail' : `The e-mail could not be sent: ${sendResult.error}`,
        messageId: sendResult.id,
      },
      { status: sendResult.success ? 201 : 502 }
    )
  } catch (error) {
    console.error('[agents/emails/send] Error:', error)
    return NextResponse.json({ error: 'Failed to send e-mail. Please try again.' }, { status: 503 })
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: { ids?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON: { ids: string[] }' }, { status: 400 })
  }

  const ids = Array.isArray(body.ids) ? body.ids.filter((v): v is string => typeof v === 'string' && v.length > 0) : []
  if (ids.length === 0) return NextResponse.json({ error: 'Provide { ids: string[] } with at least one e-mail id' }, { status: 400 })

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id }, select: { id: true } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })

    // Scoped to this agent's own e-mails — ids belonging to another agent are ignored.
    const result = await db.aIAgentEmail.deleteMany({ where: { id: { in: ids }, agentId: id } })
    return NextResponse.json({ deleted: result.count, requested: ids.length }, { headers: NO_STORE })
  } catch (error) {
    console.error('[agents/emails/delete] Error:', error)
    return NextResponse.json({ error: 'Failed to delete e-mails. Please try again.' }, { status: 503 })
  }
}
