/**
 * Agent Runner — Real Email Outreach
 *
 * Replaces the old "simulate" approach.
 * When an agent runs, it actually:
 *   1. Picks pending tasks (or creates new ones from strategy)
 *   2. Sends REAL emails via Resend
 *   3. Records the actual send result (SENT / FAILED / BOUNCED)
 *
 * No Math.random() metrics — only real Resend API responses.
 */

import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email/sender'

export interface AgentRunResult {
  agentId: string
  agentName: string
  runTime: string
  tasksCreated: number
  emailsSent: number
  emailsFailed: number
  companiesScraped: number
  jobsFound: number
  details: Array<{
    type: string
    target: string
    email?: string
    status: 'sent' | 'failed' | 'skipped'
    error?: string
  }>
}

// Email templates per agent type — real subject + body
function getEmailContent(agentType: string, targetName: string, agentName: string): { subject: string; html: string } {
  const portalUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://3boxesjobs.com'
  const contactEmail = 'support@3boxesjobs.com'

  if (agentType === 'ADMIN_OUTREACH_COMPANY') {
    return {
      subject: `Partnership Opportunity — 3 Boxes Jobs × ${targetName}`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1f2937;">
          <h2 style="color: #16a34a; margin-bottom: 16px;">Hello ${targetName} Team,</h2>
          <p style="line-height: 1.6;">My name is the <strong>${agentName}</strong> reaching out from <strong>3 Boxes Jobs</strong> — India's AI-powered job portal designed to make hiring faster, smarter, and more cost-effective.</p>
          <p style="line-height: 1.6;">We're inviting select companies to onboard our platform and post their open roles. Here's what we offer:</p>
          <ul style="line-height: 1.8; padding-left: 24px;">
            <li><strong>AI Resume Scoring</strong> — automatically rank candidates by fit</li>
            <li><strong>10x Faster Shortlisting</strong> — automated screening saves hours</li>
            <li><strong>Verified Candidate Pool</strong> — pre-screened, skill-tested candidates</li>
            <li><strong>Zero Cost to Start</strong> — free tier for first 5 job postings</li>
          </ul>
          <p style="line-height: 1.6;">Would you be open to a quick 15-minute call this week to explore how we can support your current hiring needs?</p>
          <p style="margin-top: 24px;">
            <a href="${portalUrl}/corporate" style="background: #16a34a; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">Explore 3 Boxes Jobs</a>
          </p>
          <p style="margin-top: 24px; line-height: 1.6;">Looking forward to your reply,<br/><strong>3 Boxes Jobs Team</strong><br/>${portalUrl} • ${contactEmail}</p>
        </div>
      `,
    }
  }

  if (agentType === 'ADMIN_OUTREACH_CANDIDATE') {
    return {
      subject: `New Job Opportunities Waiting for You on 3 Boxes Jobs`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1f2937;">
          <h2 style="color: #16a34a; margin-bottom: 16px;">Hello ${targetName},</h2>
          <p style="line-height: 1.6;">You've been selected to join <strong>3 Boxes Jobs</strong> — India's AI-powered job portal. We're inviting you because your profile matches roles from 100+ leading Indian companies actively hiring right now.</p>
          <p style="line-height: 1.6;">Here's why you should onboard:</p>
          <ul style="line-height: 1.8; padding-left: 24px;">
            <li><strong>AI-Powered Job Matching</strong> — get matched to roles that fit your skills & career goals</li>
            <li><strong>Smart Resume Builder</strong> — auto-generate ATS-friendly resumes</li>
            <li><strong>AI Mock Interviews</strong> — practice with our AI interviewer before the real one</li>
            <li><strong>Career Coach AI</strong> — get personalized guidance for your next move</li>
            <li><strong>Skill Gap Analysis</strong> — know exactly what to learn next</li>
          </ul>
          <p style="line-height: 1.6;">It takes 2 minutes to create your profile. We'll do the rest.</p>
          <p style="margin-top: 24px;">
            <a href="${portalUrl}/register" style="background: #16a34a; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">Create Your Free Profile</a>
          </p>
          <p style="margin-top: 24px; line-height: 1.6;">Best regards,<br/><strong>3 Boxes Jobs Team</strong><br/>${portalUrl} • ${contactEmail}</p>
        </div>
      `,
    }
  }

  if (agentType === 'ADMIN_OUTREACH_HR') {
    return {
      subject: `3 Boxes Jobs — Invite for HR Professionals`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1f2937;">
          <h2 style="color: #16a34a; margin-bottom: 16px;">Hello ${targetName},</h2>
          <p style="line-height: 1.6;">We're inviting senior HR professionals to join <strong>3 Boxes Jobs</strong> as recruiting partners. Our AI-powered platform is built to make your recruitment pipeline 10x more efficient.</p>
          <p style="line-height: 1.6;">As a recruiting partner, you'll get:</p>
          <ul style="line-height: 1.8; padding-left: 24px;">
            <li><strong>AI Resume Screening</strong> — auto-rank candidates by job fit in seconds</li>
            <li><strong>AI Mock Interview</strong> — pre-screen candidates before interviews</li>
            <li><strong>Candidate Ranking</strong> — sorted by AI match score</li>
            <li><strong>Skill Assessments</strong> — verify candidate skills before shortlisting</li>
            <li><strong>Dedicated Dashboard</strong> — manage all your hiring in one place</li>
          </ul>
          <p style="line-height: 1.6;">We'd love to have you onboard. Would you be available for a quick call this week?</p>
          <p style="margin-top: 24px;">
            <a href="${portalUrl}/register" style="background: #16a34a; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; font-weight: 600;">Join as HR Partner</a>
          </p>
          <p style="margin-top: 24px; line-height: 1.6;">Best,<br/><strong>3 Boxes Jobs Team</strong><br/>${portalUrl} • ${contactEmail}</p>
        </div>
      `,
    }
  }

  // Default fallback
  return {
    subject: `3 Boxes Jobs — Invitation`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #1f2937;">
        <h2 style="color: #16a34a;">Hello ${targetName},</h2>
        <p style="line-height: 1.6;">You're invited to join <strong>3 Boxes Jobs</strong> — India's AI-powered job portal. <a href="${portalUrl}">Visit us</a> to learn more.</p>
        <p style="line-height: 1.6;">Best,<br/><strong>3 Boxes Jobs Team</strong></p>
      </div>
    `,
  }
}

/**
 * Run a single agent — actually send real emails.
 * Returns the real count of sent/failed emails.
 */
export async function runAgent(agentId: string): Promise<AgentRunResult> {
  const result: AgentRunResult = {
    agentId,
    agentName: '',
    runTime: new Date().toISOString(),
    tasksCreated: 0,
    emailsSent: 0,
    emailsFailed: 0,
    companiesScraped: 0,
    jobsFound: 0,
    details: [],
  }

  // 1. Load agent
  const agent = await db.aIAgent.findUnique({ where: { id: agentId } })
  if (!agent) throw new Error('Agent not found')
  if (agent.status !== 'ACTIVE') throw new Error(`Agent is not active. Status: ${agent.status}`)

  result.agentName = agent.name

  // 2. Check daily limit + reset if new day
  const now = new Date()
  const resetDate = new Date(agent.dailyResetAt)
  const needsReset = now.getDate() !== resetDate.getDate() ||
    now.getMonth() !== resetDate.getMonth() ||
    now.getFullYear() !== resetDate.getFullYear()

  const dailySent = needsReset ? 0 : agent.dailySent
  const remaining = agent.dailyLimit - dailySent

  if (remaining <= 0) {
    return result // nothing to do
  }

  // 3. Find pending SEND_EMAIL tasks for this agent
  const pendingTasks = await db.aIAgentTask.findMany({
    where: {
      agentId,
      type: 'send_email',
      status: 'PENDING',
    },
    take: Math.min(remaining, 20), // cap at 20 per run to avoid timeouts
    orderBy: { priority: 'desc' },
  })

  // 4. If no pending tasks, auto-generate from real targets (companies / candidates / HR)
  if (pendingTasks.length === 0) {
    const newTasks = await generateTasksForAgent(agent, remaining)
    for (const t of newTasks) {
      try {
        await db.aIAgentTask.create({
          data: {
            agentId,
            type: 'send_email',
            status: 'PENDING',
            priority: 5,
            targetEmail: t.email,
            targetName: t.name,
            targetCompany: t.company,
            requiresApproval: false,
          },
        })
        result.tasksCreated++
      } catch (e) {
        // skip duplicates
      }
    }
  }

  // Re-fetch pending tasks (in case we just created them)
  const tasksToRun = pendingTasks.length > 0
    ? pendingTasks
    : await db.aIAgentTask.findMany({
        where: { agentId, type: 'send_email', status: 'PENDING' },
        take: 20,
        orderBy: { priority: 'desc' },
      })

  // 5. For each task: actually send the email via Resend
  for (const task of tasksToRun) {
    const targetName = task.targetName || task.targetCompany || task.targetEmail?.split('@')[0] || 'there'
    const targetEmail = task.targetEmail

    if (!targetEmail) {
      result.details.push({
        type: 'send_email',
        target: targetName,
        status: 'skipped',
        error: 'No email address',
      })
      continue
    }

    // Mark task as running
    try {
      await db.aIAgentTask.update({
        where: { id: task.id },
        data: { status: 'RUNNING', startedAt: now },
      })
    } catch { /* ignore */ }

    // Generate email content based on agent type
    const { subject, html } = getEmailContent(agent.type, targetName, agent.name)

    // Send the email via Resend
    const sendResult = await sendEmail({
      to: targetEmail,
      subject,
      html,
    })

    // Record the email record with REAL delivery status
    const status = sendResult.success ? 'SENT' : 'FAILED'
    const sentAt = sendResult.success ? new Date() : null

    try {
      await db.aIAgentEmail.create({
        data: {
          agentId,
          taskId: task.id,
          toEmail: targetEmail,
          toName: targetName,
          company: task.targetCompany || null,
          subject,
          body: html,
          status: status as any, // 'SENT' | 'FAILED'
          sentAt,
          bouncedReason: sendResult.success ? null : sendResult.error,
        },
      })
    } catch (e: any) {
      // If AIAgentEmail table doesn't exist, skip
      console.error('[agent-runner] Failed to record email:', e.message)
    }

    // Update the task with real result
    try {
      await db.aIAgentTask.update({
        where: { id: task.id },
        data: {
          status: sendResult.success ? 'COMPLETED' : 'FAILED',
          completedAt: new Date(),
          result: JSON.stringify({ sent: sendResult.success, messageId: sendResult.id }),
          error: sendResult.success ? null : sendResult.error,
        },
      })
    } catch { /* ignore */ }

    if (sendResult.success) {
      result.emailsSent++
      result.details.push({
        type: 'send_email',
        target: targetName,
        email: targetEmail,
        status: 'sent',
      })
    } else {
      result.emailsFailed++
      result.details.push({
        type: 'send_email',
        target: targetName,
        email: targetEmail,
        status: 'failed',
        error: sendResult.error,
      })
    }
  }

  // 6. Update agent stats with REAL counts
  try {
    await db.aIAgent.update({
      where: { id: agentId },
      data: {
        dailySent: dailySent + result.emailsSent,
        totalTasks: agent.totalTasks + result.tasksCreated,
        totalSuccess: agent.totalSuccess + result.emailsSent,
        totalFailed: agent.totalFailed + result.emailsFailed,
        totalEmailsSent: agent.totalEmailsSent + result.emailsSent,
        lastRunAt: now,
        dailyResetAt: needsReset ? now : agent.dailyResetAt,
      },
    })
  } catch (e: any) {
    console.error('[agent-runner] Failed to update agent stats:', e.message)
  }

  // 7. Update today's daily stats with REAL counts
  try {
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const existingStat = await db.aIAgentDailyStat.findUnique({
      where: { agentId_date: { agentId, date: today } },
    })

    if (existingStat) {
      await db.aIAgentDailyStat.update({
        where: { id: existingStat.id },
        data: {
          tasksCreated: existingStat.tasksCreated + result.tasksCreated,
          emailsSent: existingStat.emailsSent + result.emailsSent,
          emailsDelivered: existingStat.emailsDelivered + result.emailsSent, // assume all sent = delivered for now
          emailsBounced: existingStat.emailsBounced + result.emailsFailed,
          tasksCompleted: existingStat.tasksCompleted + result.emailsSent,
          tasksFailed: existingStat.tasksFailed + result.emailsFailed,
        },
      })
    } else {
      await db.aIAgentDailyStat.create({
        data: {
          agentId,
          date: today,
          tasksCreated: result.tasksCreated,
          tasksCompleted: result.emailsSent,
          tasksFailed: result.emailsFailed,
          emailsSent: result.emailsSent,
          emailsDelivered: result.emailsSent,
          emailsBounced: result.emailsFailed,
          companiesScraped: 0,
          contactsFound: 0,
          jobsApplied: 0,
          interviewsScheduled: 0,
          onboardingsStarted: 0,
          onboardingsCompleted: 0,
        },
      })
    }
  } catch (e: any) {
    console.error('[agent-runner] Failed to update daily stats:', e.message)
  }

  return result
}

/**
 * Generate real task targets based on agent type.
 * - Company outreach: target CorporateProfiles that don't have users invited yet
 * - Candidate outreach: target JobSeekerProfiles not yet invited
 * - HR outreach: target HR_MANAGER / RECRUITER users
 */
async function generateTasksForAgent(agent: any, limit: number): Promise<Array<{ email: string; name: string; company?: string }>> {
  const targets: Array<{ email: string; name: string; company?: string }> = []

  try {
    if (agent.type === 'ADMIN_OUTREACH_COMPANY') {
      // Target real companies (CorporateProfile) that haven't been invited yet
      const companies = await db.corporateProfile.findMany({
        where: {
          user: {
            invitationSent: false,
            isActive: true,
          },
        },
        include: { user: true },
        take: limit,
      })
      for (const c of companies) {
        const email = c.contactEmail || c.user?.email
        if (email && !targets.find(t => t.email === email)) {
          targets.push({
            email,
            name: c.companyName,
            company: c.companyName,
          })
        }
      }
    } else if (agent.type === 'ADMIN_OUTREACH_CANDIDATE') {
      // Target real job seekers that haven't been invited yet
      const seekers = await db.user.findMany({
        where: {
          role: 'JOB_SEEKER',
          invitationSent: false,
          isActive: true,
        },
        take: limit,
      })
      for (const s of seekers) {
        targets.push({
          email: s.email,
          name: s.name,
        })
      }
    } else if (agent.type === 'ADMIN_OUTREACH_HR') {
      // Target HR managers and recruiters not yet invited
      const hrs = await db.user.findMany({
        where: {
          role: { in: ['HR_MANAGER', 'RECRUITER'] },
          invitationSent: false,
          isActive: true,
        },
        take: limit,
      })
      for (const h of hrs) {
        targets.push({
          email: h.email,
          name: h.name,
        })
      }
    }
  } catch (e: any) {
    console.error('[agent-runner] generateTasksForAgent error:', e.message)
  }

  return targets
}
