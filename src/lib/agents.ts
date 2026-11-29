/**
 * Shared helpers for the AI agent routes (/api/agents/**).
 *
 * Agents are an administrator tool: they queue outreach e-mails and record what the mail
 * server actually accepted. Every number shown for an agent comes from the stored task and
 * e-mail rows — nothing is simulated, estimated or carried over between days.
 */

import { db } from '@/lib/db'
import { isEmailConfigured } from '@/lib/email/sender'

/** Agent types that do real work. (CANDIDATE_BUDDY only exists in the database enum.) */
export const AGENT_TYPES = ['ADMIN_OUTREACH_COMPANY', 'ADMIN_OUTREACH_CANDIDATE', 'ADMIN_OUTREACH_HR', 'ADMIN_DATA_ENTRY'] as const

export const AGENT_STATUSES = ['ACTIVE', 'PAUSED', 'STOPPED', 'ERROR'] as const

/** Task types an administrator may queue by hand; both are executed exactly as stored. */
export const MANUAL_TASK_TYPES = ['send_email'] as const

export const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

/** E-mails an agent may still send today. The counter restarts on a new calendar day (server time). */
export function dailyAllowance(agent: { dailySent: number; dailyLimit: number; dailyResetAt: Date }, now = new Date()): number {
  const reset = new Date(agent.dailyResetAt)
  const sameDay = now.getFullYear() === reset.getFullYear() && now.getMonth() === reset.getMonth() && now.getDate() === reset.getDate()
  return Math.max(0, agent.dailyLimit - (sameDay ? agent.dailySent : 0))
}

/** True when some mail provider (SMTP settings or Resend) is able to send. */
export async function emailDeliveryConfigured(): Promise<boolean> {
  return isEmailConfigured()
}

function startOfDay(date: Date): Date {
  const day = new Date(date)
  day.setHours(0, 0, 0, 0)
  return day
}

/**
 * Adds one run to the agent's row for the current day. A failed run must not lose the
 * count, so a broken statistics table is reported and otherwise ignored.
 */
export async function recordDailyActivity(
  agentId: string,
  activity: { tasksCreated?: number; tasksCompleted?: number; tasksFailed?: number; emailsSent?: number; emailsFailed?: number }
): Promise<void> {
  const today = startOfDay(new Date())
  try {
    const existing = await db.aIAgentDailyStat.findUnique({ where: { agentId_date: { agentId, date: today } } })
    if (existing) {
      await db.aIAgentDailyStat.update({
        where: { id: existing.id },
        data: {
          tasksCreated: existing.tasksCreated + (activity.tasksCreated ?? 0),
          tasksCompleted: existing.tasksCompleted + (activity.tasksCompleted ?? 0),
          tasksFailed: existing.tasksFailed + (activity.tasksFailed ?? 0),
          emailsSent: existing.emailsSent + (activity.emailsSent ?? 0),
          emailsBounced: existing.emailsBounced + (activity.emailsFailed ?? 0),
        },
      })
    } else {
      await db.aIAgentDailyStat.create({
        data: {
          agentId,
          date: today,
          tasksCreated: activity.tasksCreated ?? 0,
          tasksCompleted: activity.tasksCompleted ?? 0,
          tasksFailed: activity.tasksFailed ?? 0,
          emailsSent: activity.emailsSent ?? 0,
          emailsBounced: activity.emailsFailed ?? 0,
        },
      })
    }
  } catch (error) {
    console.error('[agents] Could not record daily activity:', error)
  }
}

/** Replaces `{{name}}` placeholders; unknown placeholders are removed instead of being mailed literally. */
export function renderTemplate(body: string, values: Record<string, string>): string {
  return body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => values[key] ?? '')
}
