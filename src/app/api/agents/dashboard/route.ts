import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

// GET /api/agents/dashboard - Get super admin dashboard data from REAL database
export async function GET() {
  try {
    // ─── Load agents from DB ────────────────────────────────────────
    const agents = await db.aIAgent.findMany({
      orderBy: { createdAt: 'asc' },
    })

    // ─── Today's stats aggregated from real AIAgentDailyStat records ────
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const todayStats = await db.aIAgentDailyStat.findMany({
      where: { date: { gte: today } },
    })

    const todayAggregate = todayStats.reduce((acc, s) => ({
      emailsSent: acc.emailsSent + s.emailsSent,
      emailsDelivered: acc.emailsDelivered + s.emailsDelivered,
      emailsOpened: acc.emailsOpened + s.emailsOpened,
      emailsReplied: acc.emailsReplied + s.emailsReplied,
      emailsBounced: acc.emailsBounced + s.emailsBounced,
      tasksCreated: acc.tasksCreated + s.tasksCreated,
      tasksCompleted: acc.tasksCompleted + s.tasksCompleted,
      tasksFailed: acc.tasksFailed + s.tasksFailed,
      companiesScraped: acc.companiesScraped + s.companiesScraped,
      contactsFound: acc.contactsFound + s.contactsFound,
      jobsApplied: acc.jobsApplied + s.jobsApplied,
      interviewsScheduled: acc.interviewsScheduled + s.interviewsScheduled,
      onboardingsStarted: acc.onboardingsStarted + s.onboardingsStarted,
      onboardingsCompleted: acc.onboardingsCompleted + s.onboardingsCompleted,
    }), {
      emailsSent: 0, emailsDelivered: 0, emailsOpened: 0, emailsReplied: 0, emailsBounced: 0,
      tasksCreated: 0, tasksCompleted: 0, tasksFailed: 0, companiesScraped: 0, contactsFound: 0,
      jobsApplied: 0, interviewsScheduled: 0, onboardingsStarted: 0, onboardingsCompleted: 0,
    })

    // ─── Overall totals from REAL agent records ────────────────────────
    const overallTotals = agents.reduce((acc, a) => ({
      totalTasks: acc.totalTasks + a.totalTasks,
      totalSuccess: acc.totalSuccess + a.totalSuccess,
      totalFailed: acc.totalFailed + a.totalFailed,
      totalEmailsSent: acc.totalEmailsSent + a.totalEmailsSent,
      totalResponses: acc.totalResponses + a.totalResponses,
      totalConversions: acc.totalConversions + a.totalConversions,
    }), { totalTasks: 0, totalSuccess: 0, totalFailed: 0, totalEmailsSent: 0, totalResponses: 0, totalConversions: 0 })

    // ─── Agent type breakdown ────────────────────────────────────────
    const agentTypeBreakdown: Record<string, any> = {}
    for (const agent of agents) {
      if (!agentTypeBreakdown[agent.type]) {
        agentTypeBreakdown[agent.type] = {
          count: 0, totalEmailsSent: 0, totalResponses: 0, totalConversions: 0,
          totalTasks: 0, totalSuccess: 0, avgResponseRate: 0, activeCount: 0,
        }
      }
      const b = agentTypeBreakdown[agent.type]
      b.count++
      b.totalEmailsSent += agent.totalEmailsSent
      b.totalResponses += agent.totalResponses
      b.totalConversions += agent.totalConversions
      b.totalTasks += agent.totalTasks
      b.totalSuccess += agent.totalSuccess
      if (agent.status === 'ACTIVE') b.activeCount++
      if (b.totalEmailsSent > 0) b.avgResponseRate = b.totalResponses / b.totalEmailsSent
    }

    // ─── Activity feed from REAL tasks + emails ────────────────────
    const [recentTasks, recentEmails] = await Promise.all([
      db.aIAgentTask.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
      db.aIAgentEmail.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    ])

    const activityFeed = [
      ...recentTasks.map(t => ({
        id: t.id,
        type: 'task' as const,
        taskType: t.type,
        agentId: t.agentId,
        agentName: agents.find(a => a.id === t.agentId)?.name || '',
        agentType: agents.find(a => a.id === t.agentId)?.type || '',
        status: t.status,
        target: t.targetCompany || t.targetName || t.targetEmail || 'N/A',
        createdAt: t.createdAt.toISOString(),
        completedAt: t.completedAt?.toISOString() || null,
      })),
      ...recentEmails.map(e => ({
        id: e.id,
        type: 'email' as const,
        taskType: 'email',
        agentId: e.agentId,
        agentName: agents.find(a => a.id === e.agentId)?.name || '',
        agentType: agents.find(a => a.id === e.agentId)?.type || '',
        status: e.status,
        target: e.company || e.toName || e.toEmail,
        subject: e.subject,
        createdAt: e.createdAt.toISOString(),
        sentAt: e.sentAt?.toISOString() || null,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 20)

    // ─── Real rates ─────────────────────────────────────────────────
    const overallRates = {
      responseRate: overallTotals.totalEmailsSent > 0 ? overallTotals.totalResponses / overallTotals.totalEmailsSent : 0,
      conversionRate: overallTotals.totalResponses > 0 ? overallTotals.totalConversions / overallTotals.totalResponses : 0,
      taskSuccessRate: overallTotals.totalTasks > 0 ? overallTotals.totalSuccess / overallTotals.totalTasks : 0,
      todayDeliveryRate: todayAggregate.emailsSent > 0 ? todayAggregate.emailsDelivered / todayAggregate.emailsSent : 0,
      todayOpenRate: todayAggregate.emailsDelivered > 0 ? todayAggregate.emailsOpened / todayAggregate.emailsDelivered : 0,
      todayReplyRate: todayAggregate.emailsOpened > 0 ? todayAggregate.emailsReplied / todayAggregate.emailsOpened : 0,
      todayBounceRate: todayAggregate.emailsSent > 0 ? todayAggregate.emailsBounced / todayAggregate.emailsSent : 0,
    }

    // ─── Per-agent stats ────────────────────────────────────────────
    const agentsWithCounts = await Promise.all(
      agents.map(async a => {
        const [taskCount, emailCount, todayStats] = await Promise.all([
          db.aIAgentTask.count({ where: { agentId: a.id } }),
          db.aIAgentEmail.count({ where: { agentId: a.id } }),
          db.aIAgentDailyStat.findUnique({
            where: { agentId_date: { agentId: a.id, date: today } },
          }),
        ])
        return {
          ...a,
          taskCount,
          emailCount,
          todayStats,
          strategy: a.strategy,
          createdBy: a.createdBy,
          lastRunAt: a.lastRunAt?.toISOString() || null,
          dailyResetAt: a.dailyResetAt.toISOString(),
          createdAt: a.createdAt.toISOString(),
          updatedAt: a.updatedAt.toISOString(),
        }
      })
    )

    return NextResponse.json({
      overview: {
        totalAgents: agents.length,
        activeAgents: agents.filter(a => a.status === 'ACTIVE').length,
        pausedAgents: agents.filter(a => a.status === 'PAUSED').length,
        stoppedAgents: agents.filter(a => a.status === 'STOPPED').length,
        errorAgents: agents.filter(a => a.status === 'ERROR').length,
      },
      todayMetrics: todayAggregate,
      overallTotals,
      overallRates,
      agentTypeBreakdown,
      agents: agentsWithCounts,
      activityFeed,
      // ─── Real system status ──────────────────────────────────────
      resendConfigured: !!process.env.RESEND_API_KEY,
    })
  } catch (error: any) {
    console.error('[agents/dashboard] Error:', error)
    // If tables don't exist yet, return empty dashboard
    return NextResponse.json({
      overview: { totalAgents: 0, activeAgents: 0, pausedAgents: 0, stoppedAgents: 0, errorAgents: 0 },
      todayMetrics: {
        emailsSent: 0, emailsDelivered: 0, emailsOpened: 0, emailsReplied: 0, emailsBounced: 0,
        tasksCreated: 0, tasksCompleted: 0, tasksFailed: 0, companiesScraped: 0, contactsFound: 0,
        jobsApplied: 0, interviewsScheduled: 0, onboardingsStarted: 0, onboardingsCompleted: 0,
      },
      overallTotals: { totalTasks: 0, totalSuccess: 0, totalFailed: 0, totalEmailsSent: 0, totalResponses: 0, totalConversions: 0 },
      overallRates: {
        responseRate: 0, conversionRate: 0, taskSuccessRate: 0,
        todayDeliveryRate: 0, todayOpenRate: 0, todayReplyRate: 0, todayBounceRate: 0,
      },
      agentTypeBreakdown: {},
      agents: [],
      activityFeed: [],
      resendConfigured: !!process.env.RESEND_API_KEY,
      error: error.message,
    })
  }
}
