/**
 * Agent Runner — sends the outreach e-mails an administrator has queued for an agent.
 *
 * When an agent runs it:
 *   1. Takes the agent's queued `send_email` tasks (approved, or not requiring approval)
 *   2. Renders each e-mail from the template chosen in the agent's strategy, or from a
 *      plain factual text
 *   3. Sends it through the configured mail provider and stores the real result
 *
 * The runner never invents recipients: only tasks that were queued explicitly are processed.
 * Delivery and reply figures stay at zero until the provider or a webhook reports them.
 */

import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email/sender'
import { dailyAllowance, recordDailyActivity, renderTemplate } from '@/lib/agents'

export interface AgentRunResult {
  agentId: string
  agentName: string
  runTime: string
  emailsSent: number
  emailsFailed: number
  tasksAwaitingApproval: number
  details: Array<{
    taskId: string
    type: string
    target: string
    email?: string
    status: 'sent' | 'failed' | 'skipped'
    error?: string
  }>
}

/** Maximum e-mails in one run so a request finishes within the serverless time limit. */
const MAX_EMAILS_PER_RUN = 20

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Plain factual text per agent type, used when no template is selected. */
function fallbackEmail(agentType: string, targetName: string, portalUrl: string, contactEmail: string): { subject: string; html: string } {
  const signature = `<p style="margin-top:24px;line-height:1.6;">Regards,<br/><strong>3 Boxes Jobs Team</strong><br/><a href="${escapeHtml(portalUrl)}">${escapeHtml(portalUrl)}</a></p>`
  const open = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;padding:24px;color:#1f2937;"><p style="line-height:1.6;">Hello ${escapeHtml(targetName)},</p>`
  const close = `</div>`

  if (agentType === 'ADMIN_OUTREACH_COMPANY') {
    return {
      subject: `Introducing 3 Boxes Jobs`,
      html: `${open}<p style="line-height:1.6;">We are writing from <strong>3 Boxes Jobs</strong>, a job portal where companies post their open roles and manage applications.</p><p style="line-height:1.6;">If you are hiring, you can create a free company account and post your roles at <a href="${escapeHtml(portalUrl)}/corporate">${escapeHtml(portalUrl)}/corporate</a>. Reply to this e-mail with any questions.</p>${signature}${close}`,
    }
  }
  if (agentType === 'ADMIN_OUTREACH_CANDIDATE') {
    return {
      subject: `Job listings on 3 Boxes Jobs`,
      html: `${open}<p style="line-height:1.6;">We are writing from <strong>3 Boxes Jobs</strong>, a job portal with current openings across India.</p><p style="line-height:1.6;">You can browse the live listings and apply with a profile at <a href="${escapeHtml(portalUrl)}/find-jobs">${escapeHtml(portalUrl)}/find-jobs</a>.</p>${signature}${close}`,
    }
  }
  if (agentType === 'ADMIN_OUTREACH_HR') {
    return {
      subject: `3 Boxes Jobs for recruiting teams`,
      html: `${open}<p style="line-height:1.6;">We are writing from <strong>3 Boxes Jobs</strong>, a job portal for posting roles, screening applications and scheduling interviews in one place.</p><p style="line-height:1.6;">If this could be useful for your team, you can read more at <a href="${escapeHtml(portalUrl)}/corporate">${escapeHtml(portalUrl)}/corporate</a> or reply to this e-mail.</p>${signature}${close}`,
    }
  }
  return {
    subject: `3 Boxes Jobs`,
    html: `${open}<p style="line-height:1.6;">You are invited to have a look at <strong>3 Boxes Jobs</strong>: <a href="${escapeHtml(portalUrl)}">${escapeHtml(portalUrl)}</a>.</p>${signature}${close}`,
  }
}

/** Subject and body for one recipient: the selected template when it exists and is active. */
async function emailContent(
  agent: { id: string; type: string; strategy: string | null },
  task: { targetName: string | null; targetCompany: string | null; targetEmail: string | null }
): Promise<{ subject: string; html: string; templateId: string | null }> {
  const portalUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://3boxesjobs.com'
  const targetName = task.targetName || task.targetCompany || task.targetEmail?.split('@')[0] || 'there'
  const values = {
    recipientName: targetName,
    recipientEmail: task.targetEmail || '',
    companyName: task.targetCompany || targetName,
    agentName: agent.type,
    portalUrl,
    contactEmail: 'support@3boxesjobs.com',
  }

  let templateId: string | null = null
  try {
    const strategy = agent.strategy ? JSON.parse(agent.strategy) : null
    templateId = typeof strategy?.emailTemplateId === 'string' ? strategy.emailTemplateId : null
  } catch { /* no usable strategy */ }

  if (templateId) {
    const template = await db.aIEmailTemplate.findUnique({ where: { id: templateId } })
    if (template && template.isActive) {
      const body = template.body.trim()
      const looksLikeHtml = /<[a-z][\s\S]*>/i.test(body)
      return {
        templateId,
        subject: renderTemplate(template.subject, values),
        html: looksLikeHtml ? renderTemplate(body, values) : `<pre style="font-family:inherit;white-space:pre-wrap;">${escapeHtml(renderTemplate(body, values))}</pre>`,
      }
    }
  }

  const fallback = fallbackEmail(agent.type, targetName, portalUrl, values.contactEmail)
  return { ...fallback, templateId: null }
}

/** Runs one agent and returns what the mail server answered. Throws when the agent cannot run. */
export async function runAgent(agentId: string): Promise<AgentRunResult> {
  const result: AgentRunResult = {
    agentId,
    agentName: '',
    runTime: new Date().toISOString(),
    emailsSent: 0,
    emailsFailed: 0,
    tasksAwaitingApproval: 0,
    details: [],
  }

  const agent = await db.aIAgent.findUnique({ where: { id: agentId } })
  if (!agent) throw new Error('Agent not found')
  if (agent.status !== 'ACTIVE') throw new Error(`Agent is not active. Status: ${agent.status}`)
  result.agentName = agent.name

  const allowance = Math.min(dailyAllowance(agent), MAX_EMAILS_PER_RUN)
  if (allowance <= 0) return result

  const tasksAwaitingApproval = await db.aIAgentTask.count({
    where: { agentId, type: 'send_email', status: 'PENDING', requiresApproval: true },
  })
  result.tasksAwaitingApproval = tasksAwaitingApproval

  // Queued = approved, or queued without an approval requirement. Pending approvals are left alone.
  const tasks = await db.aIAgentTask.findMany({
    where: { agentId, type: 'send_email', OR: [{ status: 'APPROVED' }, { status: 'PENDING', requiresApproval: false }] },
    orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    take: allowance,
  })

  for (const task of tasks) {
    const targetName = task.targetName || task.targetCompany || task.targetEmail?.split('@')[0] || 'there'
    if (!task.targetEmail) {
      result.details.push({ taskId: task.id, type: task.type, target: targetName, status: 'skipped', error: 'No e-mail address' })
      continue
    }

    await db.aIAgentTask.update({ where: { id: task.id }, data: { status: 'RUNNING', startedAt: new Date() } })

    const content = await emailContent(agent, task)
    const sendResult = await sendEmail({ to: task.targetEmail, subject: content.subject, html: content.html })
    const sentAt = new Date()

    await db.aIAgentEmail.create({
      data: {
        agentId,
        taskId: task.id,
        toEmail: task.targetEmail,
        toName: targetName,
        company: task.targetCompany || null,
        subject: content.subject,
        body: content.html,
        templateId: content.templateId,
        templateData: JSON.stringify({ recipientName: targetName, companyName: task.targetCompany || '' }),
        status: sendResult.success ? 'SENT' : 'FAILED',
        sentAt: sendResult.success ? sentAt : null,
        bouncedReason: sendResult.success ? null : sendResult.error || null,
      },
    })

    await db.aIAgentTask.update({
      where: { id: task.id },
      data: {
        status: sendResult.success ? 'COMPLETED' : 'FAILED',
        completedAt: sentAt,
        result: JSON.stringify({ sent: sendResult.success, messageId: sendResult.id || null }),
        error: sendResult.success ? null : sendResult.error || null,
      },
    })

    if (sendResult.success) result.emailsSent++
    else result.emailsFailed++
    result.details.push({
      taskId: task.id,
      type: task.type,
      target: targetName,
      email: task.targetEmail,
      status: sendResult.success ? 'sent' : 'failed',
      error: sendResult.success ? undefined : sendResult.error,
    })
  }

  if (tasks.length > 0) {
    await db.aIAgent.update({
      where: { id: agentId },
      data: {
        dailySent: (agent.dailyLimit - dailyAllowance(agent)) + result.emailsSent + result.emailsFailed,
        totalSuccess: agent.totalSuccess + result.emailsSent,
        totalFailed: agent.totalFailed + result.emailsFailed,
        totalEmailsSent: agent.totalEmailsSent + result.emailsSent,
        lastRunAt: new Date(),
        dailyResetAt: new Date(),
      },
    })
    await recordDailyActivity(agentId, {
      tasksCompleted: result.emailsSent,
      tasksFailed: result.emailsFailed,
      emailsSent: result.emailsSent,
      emailsFailed: result.emailsFailed,
    })
  }

  return result
}
