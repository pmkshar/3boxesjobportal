import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

// GET /api/agents/[id]/stats - Get agent stats from REAL database
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params

    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    }

    // Get last 30 days of REAL daily stats
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    const dailyStats = await db.aIAgentDailyStat.findMany({
      where: { agentId: id, date: { gte: thirtyDaysAgo } },
      orderBy: { date: 'asc' },
    })

    // Aggregate over the 30-day window
    const aggregate = dailyStats.reduce((acc, s) => ({
      tasksCreated: acc.tasksCreated + s.tasksCreated,
      tasksCompleted: acc.tasksCompleted + s.tasksCompleted,
      tasksFailed: acc.tasksFailed + s.tasksFailed,
      emailsSent: acc.emailsSent + s.emailsSent,
      emailsDelivered: acc.emailsDelivered + s.emailsDelivered,
      emailsOpened: acc.emailsOpened + s.emailsOpened,
      emailsReplied: acc.emailsReplied + s.emailsReplied,
      emailsBounced: acc.emailsBounced + s.emailsBounced,
      companiesScraped: acc.companiesScraped + s.companiesScraped,
      contactsFound: acc.contactsFound + s.contactsFound,
      jobsApplied: acc.jobsApplied + s.jobsApplied,
      interviewsScheduled: acc.interviewsScheduled + s.interviewsScheduled,
      onboardingsStarted: acc.onboardingsStarted + s.onboardingsStarted,
      onboardingsCompleted: acc.onboardingsCompleted + s.onboardingsCompleted,
    }), {
      tasksCreated: 0, tasksCompleted: 0, tasksFailed: 0,
      emailsSent: 0, emailsDelivered: 0, emailsOpened: 0, emailsReplied: 0, emailsBounced: 0,
      companiesScraped: 0, contactsFound: 0, jobsApplied: 0, interviewsScheduled: 0,
      onboardingsStarted: 0, onboardingsCompleted: 0,
    })

    // Get task & email status breakdowns from REAL data
    const [tasks, emails] = await Promise.all([
      db.aIAgentTask.findMany({ where: { agentId: id }, take: 500, orderBy: { createdAt: 'desc' } }),
      db.aIAgentEmail.findMany({ where: { agentId: id }, take: 500, orderBy: { createdAt: 'desc' } }),
    ])

    const taskStatusMap: Record<string, number> = {}
    for (const task of tasks) {
      const status = task.status || 'UNKNOWN'
      taskStatusMap[status] = (taskStatusMap[status] || 0) + 1
    }
    const taskStatusBreakdown = Object.entries(taskStatusMap).map(([status, count]) => ({ status, count }))

    const emailStatusMap: Record<string, number> = {}
    for (const email of emails) {
      const status = email.status || 'UNKNOWN'
      emailStatusMap[status] = (emailStatusMap[status] || 0) + 1
    }
    const emailStatusBreakdown = Object.entries(emailStatusMap).map(([status, count]) => ({ status, count }))

    // Calculate real rates from real aggregates
    const last30DayRates = {
      deliveryRate: aggregate.emailsSent > 0 ? aggregate.emailsDelivered / aggregate.emailsSent : 0,
      openRate: aggregate.emailsDelivered > 0 ? aggregate.emailsOpened / aggregate.emailsDelivered : 0,
      replyRate: aggregate.emailsOpened > 0 ? aggregate.emailsReplied / aggregate.emailsOpened : 0,
      bounceRate: aggregate.emailsSent > 0 ? aggregate.emailsBounced / aggregate.emailsSent : 0,
      conversionRate: aggregate.emailsReplied > 0 ? aggregate.onboardingsCompleted / aggregate.emailsReplied : 0,
      taskSuccessRate: aggregate.tasksCreated > 0 ? aggregate.tasksCompleted / aggregate.tasksCreated : 0,
    }

    const overallSummary = {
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
    }

    return NextResponse.json({
      agentId: id,
      agentName: agent.name,
      agentType: agent.type,
      dailyStats: dailyStats.map(s => ({
        ...s,
        date: s.date.toISOString(),
      })),
      aggregate,
      last30DayRates,
      overallSummary,
      taskStatusBreakdown,
      emailStatusBreakdown,
    })
  } catch (error: any) {
    console.error('[agents/stats] Error:', error)
    return NextResponse.json({ error: 'Failed to fetch agent stats', details: error.message }, { status: 500 })
  }
}
