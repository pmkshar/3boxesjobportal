import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email/sender'

export const dynamic = 'force-dynamic'

// GET /api/agents/[id]/emails - List emails for an agent from REAL database
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const searchParams = request.nextUrl.searchParams
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')
    const status = searchParams.get('status') || undefined

    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    }

    const where: any = { agentId: id }
    if (status) where.status = status

    const [total, emails] = await Promise.all([
      db.aIAgentEmail.count({ where }),
      db.aIAgentEmail.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ])

    return NextResponse.json({
      emails: emails.map(e => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
        updatedAt: e.updatedAt.toISOString(),
        sentAt: e.sentAt?.toISOString() || null,
        deliveredAt: e.deliveredAt?.toISOString() || null,
        openedAt: e.openedAt?.toISOString() || null,
        repliedAt: e.repliedAt?.toISOString() || null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error: any) {
    console.error('[agents/emails] Error:', error)
    return NextResponse.json({ error: 'Failed to fetch emails', details: error.message }, { status: 500 })
  }
}

// POST /api/agents/[id]/emails - Send a REAL email via Resend
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const {
      toEmail,
      toName,
      company,
      subject,
      body: emailBody,
      templateId,
      templateData,
      followUpSequence,
      parentEmailId,
    } = body

    if (!toEmail || !subject || !emailBody) {
      return NextResponse.json(
        { error: 'toEmail, subject, and body are required' },
        { status: 400 }
      )
    }

    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    }

    if (agent.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Cannot send emails for inactive agent' },
        { status: 400 }
      )
    }

    // Check daily limit
    const now = new Date()
    const resetDate = new Date(agent.dailyResetAt)
    const needsReset = now.getDate() !== resetDate.getDate() ||
      now.getMonth() !== resetDate.getMonth() ||
      now.getFullYear() !== resetDate.getFullYear()

    const currentDailySent = needsReset ? 0 : agent.dailySent

    if (currentDailySent >= agent.dailyLimit) {
      return NextResponse.json(
        { error: `Daily email limit (${agent.dailyLimit}) reached` },
        { status: 429 }
      )
    }

    // Check Resend is configured
    if (!process.env.RESEND_API_KEY) {
      return NextResponse.json({ error: 'RESEND_API_KEY is not configured' }, { status: 503 })
    }

    // Actually send the email via Resend
    const sendResult = await sendEmail({
      to: toEmail,
      subject,
      html: emailBody,
    })

    // Record the email with REAL delivery status
    const emailRecord = await db.aIAgentEmail.create({
      data: {
        agentId: id,
        toEmail,
        toName: toName || null,
        company: company || null,
        subject,
        body: emailBody,
        templateId: templateId || null,
        templateData: templateData ? (typeof templateData === 'string' ? templateData : JSON.stringify(templateData)) : null,
        followUpSequence: followUpSequence || 0,
        parentEmailId: parentEmailId || null,
        status: sendResult.success ? 'SENT' : 'FAILED',
        sentAt: sendResult.success ? now : null,
        bouncedReason: sendResult.success ? null : sendResult.error,
      },
    })

    // Update agent counters with REAL data
    const newTotalSent = agent.totalEmailsSent + (sendResult.success ? 1 : 0)
    const newDailySent = needsReset ? (sendResult.success ? 1 : 0) : agent.dailySent + (sendResult.success ? 1 : 0)
    const newTotalFailed = agent.totalFailed + (sendResult.success ? 0 : 1)

    await db.aIAgent.update({
      where: { id },
      data: {
        totalEmailsSent: newTotalSent,
        totalFailed: newTotalFailed,
        dailySent: newDailySent,
        dailyResetAt: needsReset ? now : agent.dailyResetAt,
        lastRunAt: now,
        avgResponseRate: newTotalSent > 0 ? agent.totalResponses / newTotalSent : 0,
      },
    })

    // Update today's daily stats
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const existingStat = await db.aIAgentDailyStat.findUnique({
      where: { agentId_date: { agentId: id, date: today } },
    }).catch(() => null)

    if (existingStat) {
      await db.aIAgentDailyStat.update({
        where: { id: existingStat.id },
        data: {
          emailsSent: existingStat.emailsSent + (sendResult.success ? 1 : 0),
          emailsDelivered: existingStat.emailsDelivered + (sendResult.success ? 1 : 0),
          emailsBounced: existingStat.emailsBounced + (sendResult.success ? 0 : 1),
        },
      }).catch(() => null)
    } else if (sendResult.success) {
      await db.aIAgentDailyStat.create({
        data: {
          agentId: id,
          date: today,
          emailsSent: 1,
          emailsDelivered: 1,
        },
      }).catch(() => null)
    }

    return NextResponse.json(
      {
        email: {
          ...emailRecord,
          createdAt: emailRecord.createdAt.toISOString(),
          updatedAt: emailRecord.updatedAt.toISOString(),
          sentAt: emailRecord.sentAt?.toISOString() || null,
          deliveredAt: emailRecord.deliveredAt?.toISOString() || null,
          openedAt: emailRecord.openedAt?.toISOString() || null,
          repliedAt: emailRecord.repliedAt?.toISOString() || null,
        },
        success: sendResult.success,
        message: sendResult.success
          ? 'Email sent successfully via Resend'
          : `Failed to send email: ${sendResult.error}`,
        messageId: sendResult.id,
      },
      { status: sendResult.success ? 201 : 500 }
    )
  } catch (error: any) {
    console.error('[agents/emails/send] Error:', error)
    return NextResponse.json({ error: 'Failed to send email', details: error.message }, { status: 500 })
  }
}
