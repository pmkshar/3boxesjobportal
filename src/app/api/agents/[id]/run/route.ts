/**
 * Run an agent — sends the e-mails queued for it
 *
 *   POST /api/agents/{id}/run
 *
 * Auth: Bearer access token of an administrator. A mail provider must be configured.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { runAgent } from '@/lib/ai/agent-runner'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { dailyAllowance, emailDeliveryConfigured } from '@/lib/agents'
import { EMAIL_NOT_CONFIGURED_MESSAGE } from '@/lib/email/sender'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    if (agent.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Agent is not active. Current status: ' + agent.status }, { status: 400 })
    }
    if (!(await emailDeliveryConfigured())) {
      return NextResponse.json({ error: EMAIL_NOT_CONFIGURED_MESSAGE }, { status: 503 })
    }
    if (dailyAllowance(agent) <= 0) {
      return NextResponse.json({ error: 'Daily limit reached. The limit restarts tomorrow.' }, { status: 429 })
    }

    const result = await runAgent(id)

    const summary = result.emailsSent > 0
      ? `The mail server accepted ${result.emailsSent} e-mail${result.emailsSent === 1 ? '' : 's'}`
      : 'No queued e-mails to send'
    const failed = result.emailsFailed > 0 ? `, ${result.emailsFailed} failed` : ''
    const waiting = result.tasksAwaitingApproval > 0 ? `. ${result.tasksAwaitingApproval} task(s) are waiting for approval` : ''
    const none = result.emailsSent === 0 && result.emailsFailed === 0 ? '. Queue recipients for this agent first' : ''

    return NextResponse.json({ success: true, message: `${summary}${failed}${waiting}${none}.`, runSummary: result })
  } catch (error: any) {
    console.error('[agents/run] Error:', error)
    return NextResponse.json({ error: 'Agent run failed', details: error.message }, { status: 500 })
  }
}
