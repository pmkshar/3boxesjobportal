/**
 * Agents overview (admin dashboard)
 *
 *   GET /api/agents/dashboard
 *
 * Auth: Bearer access token of an administrator. All figures are summed from the stored
 * agent, task, e-mail and daily-statistic rows.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { NO_STORE, emailDeliveryConfigured } from '@/lib/agents'

export const dynamic = 'force-dynamic'

const EMPTY_TODAY = {
  emailsSent: 0, emailsDelivered: 0, emailsOpened: 0, emailsReplied: 0, emailsBounced: 0,
  tasksCreated: 0, tasksCompleted: 0, tasksFailed: 0, companiesScraped: 0, contactsFound: 0,
  jobsApplied: 0, interviewsScheduled: 0, onboardingsStarted: 0, onboardingsCompleted: 0,
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const agents = await db.aIAgent.findMany({ orderBy: { createdAt: 'asc' } })

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const [todayStats, recentTasks, recentEmails] = await Promise.all([
      db.aIAgentDailyStat.findMany({ where: { date: { gte: today } } }),
      db.aIAgentTask.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
      db.aIAgentEmail.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
    ])

    const todayMetrics = todayStats.reduce((acc, s) => {
      for (const key of Object.keys(EMPTY_TODAY) as Array<keyof typeof EMPTY_TODAY>) {
        acc[key] += s[key]
      }
      return acc
    }, { ...EMPTY_TODAY })

    const sum = (pick: (a: { totalTasks: number; totalSuccess: number; totalFailed: number; totalEmailsSent: number; totalResponses: number; totalConversions: number }) => number) =>
      agents.reduce((total, a) => total + pick(a), 0)
    const overallTotals = {
      totalTasks: sum(a => a.totalTasks),
      totalSuccess: sum(a => a.totalSuccess),
      totalFailed: sum(a => a.totalFailed),
      totalEmailsSent: sum(a => a.totalEmailsSent),
      totalResponses: sum(a => a.totalResponses),
      totalConversions: sum(a => a.totalConversions),
    }

    const agentTypeBreakdown: Record<string, {
      count: number; totalEmailsSent: number; totalResponses: number; totalConversions: number
      totalTasks: number; totalSuccess: number; avgResponseRate: number; activeCount: number
    }> = {}
    for (const agent of agents) {
      const b = agentTypeBreakdown[agent.type] ??= {
        count: 0, totalEmailsSent: 0, totalResponses: 0, totalConversions: 0,
        totalTasks: 0, totalSuccess: 0, avgResponseRate: 0, activeCount: 0,
      }
      b.count++
      b.totalEmailsSent += agent.totalEmailsSent
      b.totalResponses += agent.totalResponses
      b.totalConversions += agent.totalConversions
      b.totalTasks += agent.totalTasks
      b.totalSuccess += agent.totalSuccess
      if (agent.status === 'ACTIVE') b.activeCount++
    }
    for (const b of Object.values(agentTypeBreakdown)) {
      b.avgResponseRate = b.totalEmailsSent > 0 ? b.totalResponses / b.totalEmailsSent : 0
    }

    const nameOf = (agentId: string) => agents.find(a => a.id === agentId)?.name || ''
    const typeOf = (agentId: string) => agents.find(a => a.id === agentId)?.type || ''
    const activityFeed = [
      ...recentTasks.map(t => ({
        id: t.id,
        type: 'task' as const,
        taskType: t.type,
        agentId: t.agentId,
        agentName: nameOf(t.agentId),
        agentType: typeOf(t.agentId),
        status: t.status,
        target: t.targetCompany || t.targetName || t.targetEmail || '',
        createdAt: t.createdAt.toISOString(),
        completedAt: t.completedAt?.toISOString() || null,
      })),
      ...recentEmails.map(e => ({
        id: e.id,
        type: 'email' as const,
        taskType: 'email',
        agentId: e.agentId,
        agentName: nameOf(e.agentId),
        agentType: typeOf(e.agentId),
        status: e.status,
        target: e.company || e.toName || e.toEmail,
        subject: e.subject,
        createdAt: e.createdAt.toISOString(),
        sentAt: e.sentAt?.toISOString() || null,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 20)

    const overallRates = {
      responseRate: overallTotals.totalEmailsSent > 0 ? overallTotals.totalResponses / overallTotals.totalEmailsSent : 0,
      conversionRate: overallTotals.totalResponses > 0 ? overallTotals.totalConversions / overallTotals.totalResponses : 0,
      taskSuccessRate: overallTotals.totalTasks > 0 ? overallTotals.totalSuccess / overallTotals.totalTasks : 0,
      todayDeliveryRate: todayMetrics.emailsSent > 0 ? todayMetrics.emailsDelivered / todayMetrics.emailsSent : 0,
      todayOpenRate: todayMetrics.emailsDelivered > 0 ? todayMetrics.emailsOpened / todayMetrics.emailsDelivered : 0,
      todayReplyRate: todayMetrics.emailsOpened > 0 ? todayMetrics.emailsReplied / todayMetrics.emailsOpened : 0,
      todayBounceRate: todayMetrics.emailsSent > 0 ? todayMetrics.emailsBounced / todayMetrics.emailsSent : 0,
    }

    const agentsWithCounts = await Promise.all(
      agents.map(async a => {
        const [taskCount, emailCount, todayStats] = await Promise.all([
          db.aIAgentTask.count({ where: { agentId: a.id } }),
          db.aIAgentEmail.count({ where: { agentId: a.id } }),
          db.aIAgentDailyStat.findUnique({ where: { agentId_date: { agentId: a.id, date: today } } }),
        ])
        return { ...a, taskCount, emailCount, todayStats }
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
      todayMetrics,
      overallTotals,
      overallRates,
      agentTypeBreakdown,
      agents: agentsWithCounts,
      activityFeed,
      emailConfigured: await emailDeliveryConfigured(),
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('[agents/dashboard] Error:', error)
    return NextResponse.json({ error: 'Failed to load the agents overview. Please try again.' }, { status: 503 })
  }
}
