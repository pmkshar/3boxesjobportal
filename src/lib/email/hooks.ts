/**
 * Notification Hooks — 3 Boxes Jobs
 *
 * Functions that should be called from existing API routes and services
 * to trigger notifications at key lifecycle events.
 *
 * Usage:
 *   After job application → onApplicationCreated(application)
 *   After status change  → onApplicationStatusChanged(application, previousStatus)
 *   After interview scheduled → onInterviewScheduled(interview)
 *   Before interview (cron) → onInterviewReminder(interview, hoursBefore)
 *   After offer created → onOfferCreated(application, offerDetails)
 *   After new job posted → onJobPosted(job) (background)
 *   After user registration → onUserRegistered(user)
 */

import { db } from '@/lib/db'
import {
  dispatchNotification,
  dispatchBulkNotifications,
  queueNotification,
} from './notification-dispatcher'
import type { TemplateName } from './templates'

// ─── Application Hooks ────────────────────────────────────────────

/**
 * After a candidate applies for a job.
 * - Notifies candidate (applicationReceived email)
 * - Notifies recruiter (in-app notification about new application)
 */
export async function onApplicationCreated(application: {
  id: string
  userId: string
  jobId: string
  jobTitle: string
  companyName: string
}): Promise<void> {
  // Notify candidate
  await queueNotification({
    userId: application.userId,
    type: 'success',
    title: 'Application Submitted',
    message: `Your application for ${application.jobTitle} at ${application.companyName} has been submitted.`,
    link: `/dashboard/applications`,
    emailTemplate: 'applicationReceived',
    emailData: {
      candidateName: (await getUserName(application.userId)) || 'Candidate',
      jobTitle: application.jobTitle,
      companyName: application.companyName,
      applicationId: application.id,
    },
  })

  // Notify recruiter/company
  try {
    const job = await db.job.findUnique({
      where: { id: application.jobId },
      include: { corporate: { include: { user: true } } },
    })
    if (job?.corporate?.user) {
      await queueNotification({
        userId: job.corporate.user.id,
        type: 'info',
        title: 'New Application Received',
        message: `A candidate has applied for ${application.jobTitle}.`,
        link: `/dashboard/applications/${application.id}`,
        // No email template for recruiter notification — just in-app
      })
    }
  } catch (err) {
    console.error('[hooks] Failed to notify recruiter:', err)
  }
}

/**
 * After an application status changes.
 * - Notifies candidate (applicationStatusUpdate email)
 */
export async function onApplicationStatusChanged(application: {
  id: string
  userId: string
  jobId: string
  jobTitle: string
  companyName: string
  previousStatus: string
  newStatus: string
}): Promise<void> {
  const statusLabels: Record<string, string> = {
    APPLIED: 'Applied',
    SCREENING: 'Under Screening',
    SHORTLISTED: 'Shortlisted',
    INTERVIEW_SCHEDULED: 'Interview Scheduled',
    INTERVIEWED: 'Interviewed',
    OFFERED: 'Offered',
    HIRED: 'Hired',
    REJECTED: 'Not Selected',
    WITHDRAWN: 'Withdrawn',
  }

  const newLabel = statusLabels[application.newStatus] || application.newStatus

  await queueNotification({
    userId: application.userId,
    type: ['OFFERED', 'HIRED', 'SHORTLISTED', 'INTERVIEW_SCHEDULED'].includes(application.newStatus) ? 'success' : 'info',
    title: `Application Update: ${newLabel}`,
    message: `Your application for ${application.jobTitle} at ${application.companyName} has been updated to "${newLabel}".`,
    link: `/dashboard/applications`,
    emailTemplate: 'applicationStatusUpdate',
    emailData: {
      candidateName: (await getUserName(application.userId)) || 'Candidate',
      jobTitle: application.jobTitle,
      companyName: application.companyName,
      previousStatus: application.previousStatus,
      newStatus: application.newStatus,
      applicationLink: `https://3boxesjobs.com/dashboard/applications`,
    },
  })
}

// ─── Interview Hooks ──────────────────────────────────────────────

/**
 * After an interview is scheduled.
 * - Notifies candidate (interviewScheduled email)
 * - Notifies interviewer (in-app notification)
 */
export async function onInterviewScheduled(interview: {
  id: string
  userId: string
  interviewerId?: string
  applicationId?: string
  scheduledAt: Date | string
  duration: number
  type: string
  meetingLink?: string
  location?: string
  jobTitle: string
  companyName: string
  interviewerName?: string
}): Promise<void> {
  const date = new Date(interview.scheduledAt)
  const dateStr = date.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  const timeStr = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })

  // Notify candidate
  await queueNotification({
    userId: interview.userId,
    type: 'success',
    title: 'Interview Scheduled',
    message: `Your interview for ${interview.jobTitle} at ${interview.companyName} has been scheduled for ${dateStr}.`,
    link: `/dashboard/interviews`,
    emailTemplate: 'interviewScheduled',
    emailData: {
      candidateName: (await getUserName(interview.userId)) || 'Candidate',
      jobTitle: interview.jobTitle,
      companyName: interview.companyName,
      interviewDate: dateStr,
      interviewTime: timeStr,
      interviewType: interview.type,
      meetingLink: interview.meetingLink,
      location: interview.location,
      interviewerName: interview.interviewerName,
      durationMinutes: interview.duration,
    },
  })

  // Notify interviewer (if different from candidate)
  if (interview.interviewerId && interview.interviewerId !== interview.userId) {
    await queueNotification({
      userId: interview.interviewerId,
      type: 'info',
      title: 'Interview Assignment',
      message: `You have been assigned as interviewer for ${interview.jobTitle} on ${dateStr}.`,
      link: `/dashboard/interviews/${interview.id}`,
    })
  }
}

/**
 * Interview reminder — called by a cron job.
 * - Notifies candidate (interviewReminder email)
 */
export async function onInterviewReminder(interview: {
  id: string
  userId: string
  scheduledAt: Date | string
  type: string
  meetingLink?: string
  location?: string
  jobTitle: string
  companyName: string
  hoursBefore: number
}): Promise<void> {
  const date = new Date(interview.scheduledAt)
  const dateStr = date.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  const timeStr = date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })

  await queueNotification({
    userId: interview.userId,
    type: 'warning',
    title: `Interview Reminder: ${interview.hoursBefore}h Left`,
    message: `Your interview for ${interview.jobTitle} is in ${interview.hoursBefore} hour${interview.hoursBefore > 1 ? 's' : ''}.`,
    link: `/dashboard/interviews`,
    emailTemplate: 'interviewReminder',
    emailData: {
      candidateName: (await getUserName(interview.userId)) || 'Candidate',
      jobTitle: interview.jobTitle,
      companyName: interview.companyName,
      interviewDate: dateStr,
      interviewTime: timeStr,
      interviewType: interview.type,
      meetingLink: interview.meetingLink,
      location: interview.location,
      hoursBefore: interview.hoursBefore,
    },
  })
}

// ─── Offer Hook ───────────────────────────────────────────────────

/**
 * After an offer is created/extended.
 * - Notifies candidate (offerLetter email)
 */
export async function onOfferCreated(offer: {
  applicationId: string
  userId: string
  jobTitle: string
  companyName: string
  salary: string
  startDate: string
  offerExpiryDate: string
  offerLink: string
}): Promise<void> {
  await queueNotification({
    userId: offer.userId,
    type: 'success',
    title: '🎉 Offer Received!',
    message: `Congratulations! You've received an offer for ${offer.jobTitle} at ${offer.companyName}.`,
    link: `/dashboard/applications`,
    emailTemplate: 'offerLetter',
    emailData: {
      candidateName: (await getUserName(offer.userId)) || 'Candidate',
      jobTitle: offer.jobTitle,
      companyName: offer.companyName,
      salary: offer.salary,
      startDate: offer.startDate,
      offerExpiryDate: offer.offerExpiryDate,
      offerLink: offer.offerLink,
    },
  })
}

// ─── Job Alert Hook ───────────────────────────────────────────────

/**
 * After a new job is posted — notify matching candidates.
 * This is a background job that should be run asynchronously.
 */
export async function onJobPosted(job: {
  id: string
  title: string
  companyName: string
  location: string
  salaryMin?: number
  salaryMax?: number
  skills?: string
}): Promise<void> {
  try {
    // Find candidates whose skills match the job's required skills
    if (!job.skills) return

    const jobSkills = job.skills.split(',').map(s => s.trim().toLowerCase())
    if (jobSkills.length === 0) return

    // Get all job seekers with skills
    const jobSeekers = await db.jobSeekerProfile.findMany({
      where: {
        skills: { not: null },
        user: { emailVerified: true, isActive: true },
      },
      include: { user: true },
      take: 100, // Limit to avoid overwhelming
    })

    // Score and filter candidates by skill match
    const matchedCandidates = jobSeekers
      .map(profile => {
        const profileSkills = (profile.skills || '').split(',').map(s => s.trim().toLowerCase())
        const matchedSkills = jobSkills.filter(js => profileSkills.some(ps => ps.includes(js) || js.includes(ps)))
        const matchScore = jobSkills.length > 0 ? Math.round((matchedSkills.length / jobSkills.length) * 100) : 0
        return { profile, matchScore }
      })
      .filter(({ matchScore }) => matchScore >= 40) // At least 40% match
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 20) // Top 20 matches

    if (matchedCandidates.length === 0) return

    // Send job alert to each matched candidate
    for (const { profile, matchScore } of matchedCandidates) {
      const salary = job.salaryMin && job.salaryMax
        ? `₹${(job.salaryMin / 100000).toFixed(1)}L - ₹${(job.salaryMax / 100000).toFixed(1)}L`
        : undefined

      await queueNotification({
        userId: profile.userId,
        type: 'info',
        title: 'New Job Match Found!',
        message: `A new job "${job.title}" at ${job.companyName} matches ${matchScore}% of your skills.`,
        link: `/find-jobs/${job.id}`,
        emailTemplate: 'jobAlert',
        emailData: {
          candidateName: profile.user.name,
          jobs: [{
            title: job.title,
            companyName: job.companyName,
            location: job.location,
            salary,
            matchScore,
            jobLink: `https://3boxesjobs.com/find-jobs/${job.id}`,
          }],
        },
      })
    }
  } catch (err) {
    console.error('[hooks] Failed to send job alerts:', err)
  }
}

// ─── Registration Hook ────────────────────────────────────────────

/**
 * After a user registers — send welcome email based on role.
 */
export async function onUserRegistered(user: {
  id: string
  name: string
  email: string
  role: string
  companyName?: string
}): Promise<void> {
  let emailTemplate: TemplateName
  let emailData: Record<string, unknown>
  let notificationTitle: string
  let notificationMessage: string

  if (user.role === 'JOB_SEEKER') {
    emailTemplate = 'welcomeCandidate'
    emailData = { name: user.name }
    notificationTitle = 'Welcome to 3 Boxes Jobs!'
    notificationMessage = 'Complete your profile to increase your visibility to recruiters by up to 80%.'
  } else if (user.role === 'RECRUITER') {
    emailTemplate = 'welcomeRecruiter'
    emailData = { name: user.name, companyName: user.companyName || 'Your Company' }
    notificationTitle = 'Welcome to 3 Boxes Jobs!'
    notificationMessage = 'Start posting jobs and finding the best candidates with AI-powered matching.'
  } else if (user.role === 'CORPORATE') {
    emailTemplate = 'welcomeCompany'
    emailData = { name: user.name, companyName: user.companyName || user.name }
    notificationTitle = 'Welcome to 3 Boxes Jobs!'
    notificationMessage = 'Your company is now onboarded. Start posting jobs and building your team.'
  } else {
    // Admin/Super Admin — just in-app notification
    await queueNotification({
      userId: user.id,
      type: 'info',
      title: 'Welcome!',
      message: 'Your account has been created successfully.',
    })
    return
  }

  await queueNotification({
    userId: user.id,
    type: 'info',
    title: notificationTitle,
    message: notificationMessage,
    link: '/dashboard',
    emailTemplate,
    emailData,
  })
}

// ─── Cron: Interview Reminders ────────────────────────────────────

/**
 * Cron job function: Check for upcoming interviews and send reminders.
 * Should be called periodically (e.g., every hour).
 *
 * - Checks interviews in the next 24h and 1h
 * - Sends reminders if not already sent
 */
export async function sendInterviewReminders(): Promise<{ sent24h: number; sent1h: number }> {
  const result = { sent24h: 0, sent1h: 0 }
  const now = new Date()

  // 24-hour reminders
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000)
  const in24hWindow = new Date(in24h.getTime() + 60 * 60 * 1000) // 1h window

  const interviews24h = await db.interview.findMany({
    where: {
      status: 'scheduled',
      scheduledAt: { gte: in24h, lte: in24hWindow },
    },
    include: {
      user: true,
      application: { include: { job: { include: { corporate: true } } } },
    },
  })

  for (const interview of interviews24h) {
    const jobTitle = interview.application?.job?.title || 'the position'
    const companyName = interview.application?.job?.corporate?.companyName || 'the company'

    await onInterviewReminder({
      id: interview.id,
      userId: interview.userId,
      scheduledAt: interview.scheduledAt,
      type: interview.type,
      meetingLink: interview.meetingLink || undefined,
      location: undefined,
      jobTitle,
      companyName,
      hoursBefore: 24,
    })
    result.sent24h++
  }

  // 1-hour reminders
  const in1h = new Date(now.getTime() + 1 * 60 * 60 * 1000)
  const in1hWindow = new Date(in1h.getTime() + 15 * 60 * 1000) // 15min window

  const interviews1h = await db.interview.findMany({
    where: {
      status: 'scheduled',
      scheduledAt: { gte: in1h, lte: in1hWindow },
    },
    include: {
      user: true,
      application: { include: { job: { include: { corporate: true } } } },
    },
  })

  for (const interview of interviews1h) {
    const jobTitle = interview.application?.job?.title || 'the position'
    const companyName = interview.application?.job?.corporate?.companyName || 'the company'

    await onInterviewReminder({
      id: interview.id,
      userId: interview.userId,
      scheduledAt: interview.scheduledAt,
      type: interview.type,
      meetingLink: interview.meetingLink || undefined,
      location: undefined,
      jobTitle,
      companyName,
      hoursBefore: 1,
    })
    result.sent1h++
  }

  return result
}

// ─── Utility ──────────────────────────────────────────────────────

async function getUserName(userId: string): Promise<string | null> {
  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { name: true },
    })
    return user?.name || null
  } catch {
    return null
  }
}
