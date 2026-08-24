import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { runAgent } from '@/lib/ai/agent-runner'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// POST /api/agents/[id]/run - Actually run the agent and send real emails via Resend
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    }

    if (agent.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Agent is not active. Current status: ' + agent.status },
        { status: 400 }
      )
    }

    // Check if Resend is configured — if not, no point in running
    if (!process.env.RESEND_API_KEY) {
      return NextResponse.json({
        error: 'Resend API key is not configured. Cannot send real emails. Set RESEND_API_KEY in Vercel env vars.',
      }, { status: 503 })
    }

    // Check daily limit
    const now = new Date()
    const resetDate = new Date(agent.dailyResetAt)
    const needsReset = now.getDate() !== resetDate.getDate() ||
      now.getMonth() !== resetDate.getMonth() ||
      now.getFullYear() !== resetDate.getFullYear()

    const dailySent = needsReset ? 0 : agent.dailySent
    const remaining = agent.dailyLimit - dailySent

    if (remaining <= 0) {
      return NextResponse.json(
        { error: 'Daily limit reached. No more actions can be taken today. Limits reset at midnight.' },
        { status: 429 }
      )
    }

    // Actually run the agent (sends real emails via Resend)
    const result = await runAgent(id)

    return NextResponse.json({
      success: true,
      message: result.emailsSent > 0
        ? `Sent ${result.emailsSent} real email${result.emailsSent === 1 ? '' : 's'} via Resend`
        : 'No pending tasks to process. Add tasks by creating targets (companies/candidates/HR) in the DB or invite users via the Invite & Onboard tab.',
      runSummary: result,
    })
  } catch (error: any) {
    console.error('[agents/run] Error:', error)
    return NextResponse.json({
      error: 'Agent run failed',
      details: error.message,
    }, { status: 500 })
  }
}
