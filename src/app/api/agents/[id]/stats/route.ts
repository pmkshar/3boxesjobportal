/**
 * Statistics of one agent (last 30 days)
 *
 *   GET /api/agents/{id}/stats
 *
 * Auth: Bearer access token of an administrator. Every figure is counted from the agent's
 * stored tasks, e-mails and daily rows. Delivery, open and reply figures stay at zero until
 * the mail provider reports them.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { NO_STORE } from '@/lib/agents'

export const dynamic = 'force-dynamic'

const EMPTY_AGGREGATE = {
  tasksCreated: 0, tasksCompleted: 0, tasksFailed: 0,
  emailsSent: 0, emailsDelivered: 0, emailsOpened: 0, emailsReplied: 0, emailsBounced: 0,
  companiesScraped: 0, contactsFound: 0, jobsApplied: 0, interviewsScheduled: 0,
  onboardingsStarted: 0, onboardingsCompleted: 0,
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })

    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    const [dailyStats, tasks, emails] = await Promise.all([
      db.aIAgentDailyStat.findMany({ where: { agentId: id, date: { gte: thirtyDaysAgo } }, orderBy: { date: 'asc' } }),
      db.aIAgentTask.findMany({ where: { agentId: id }, take: 500, orderBy: { createdAt: 'desc' }, select: { status: true } }),
      db.aIAgentEmail.findMany({ where: { agentId: id }, take: 500, orderBy: { createdAt: 'desc' }, select: { status: true } }),
    ])

    const aggregate = dailyStats.reduce((acc, s) => ({
      tasksCreated: acc.tasksCreated + s.tasksCreated,
      tasksCompleted: acc.tasksCompleted + s.tasksCompleted,
      tasksFailed: acc.tasksFailed + s.tasksFailed,
      emailsSent: acc.emailsSent + s.emailsSent,
      emailsDelivered: acc.emailsDelivered + s.emailsDelivered,
      emailsOpened: acc.emailsOpened + s.emailsOpened,
      emailsReplied: acc.emailsReplied + s.emailsReplied,
      emailsBounced: acc.emailsBounced + s.emailsBounced,
      companiesScraped: 0,
      contactsFound: 0,
      jobsApplied: 0,
      interviewsScheduled: 0,
      onboardingsStarted: 0,
      onboardingsCompleted: 0,
    }), { ...EMPTY_AGGREGATE })

    const countBy = (rows: Array<{ status: string }>) => {
      const map: Record<string, number> = {}
      for (const row of rows) map[row.status] = (map[row.status] || 0) + 1
      return Object.entries(map).map(([status, count]) => ({ status, count }))
    }

    const last30DayRates = {
      deliveryRate: aggregate.emailsSent > 0 ? aggregate.emailsDelivered / aggregate.emailsSent : 0,
      openRate: aggregate.emailsDelivered > 0 ? aggregate.emailsOpened / aggregate.emailsDelivered : 0,
      replyRate: aggregate.emailsOpened > 0 ? aggregate.emailsReplied / aggregate.emailsOpened : 0,
      bounceRate: aggregate.emailsSent > 0 ? aggregate.emailsBounced / aggregate.emailsSent : 0,
      taskSuccessRate: aggregate.tasksCreated + aggregate.tasksCompleted + aggregate.tasksFailed > 0
        ? aggregate.tasksCompleted / (aggregate.tasksCompleted + aggregate.tasksFailed)
        : 0,
    }

    return NextResponse.json({
      agentId: id,
      agentName: agent.name,
      agentType: agent.type,
      dailyStats,
      aggregate,
      last30DayRates,
      overallSummary: {
        totalTasks: agent.totalTasks,
        totalSuccess: agent.totalSuccess,
        totalFailed: agent.totalFailed,
        totalEmailsSent: agent.totalEmailsSent,
        totalResponses: agent.totalResponses,
        totalConversions: agent.totalConversions,
        avgResponseRate: agent.avgResponseRate,
        dailyLimit: agent.dailyLimit,
        dailySent: agent.dailySent,
        lastRunAt: agent.lastRunAt?.toISOString() || null,
        status: agent.status,
      },
      taskStatusBreakdown: countBy(tasks),
      emailStatusBreakdown: countBy(emails),
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('[agents/stats] Error:', error)
    return NextResponse.json({ error: 'Failed to load agent statistics. Please try again.' }, { status: 503 })
  }
}
