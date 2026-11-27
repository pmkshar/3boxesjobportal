/**
 * Notification helpers for the moments a user should hear about: an application is submitted or
 * its status changes, a job is posted, someone registers, an interview or offer is created, a
 * company is verified, an administrator broadcasts an announcement.
 *
 * Design:
 *   - The in-app notification is written immediately (one fast insert) so it is there when the
 *     user opens the bell.
 *   - The email is sent after the response has been returned (next/server `after()`), so the
 *     action that triggered it stays fast even when the mail server is slow.
 *   - Nothing here ever throws: a failed notification must not fail the action itself.
 */

import { after } from 'next/server'
import { db } from '@/lib/db'
import { dispatchBulkNotifications, dispatchNotification } from '@/lib/email/notification-dispatcher'
import type { TemplateName } from '@/lib/email/templates'
import { getRoleLabel } from '@/lib/routes'
import { absoluteUrl } from '@/lib/site'

export type NotificationType = 'info' | 'success' | 'warning' | 'error'

export interface NotifyInput {
  title: string
  message: string
  type?: NotificationType
  /** Site-relative path of the page the notification leads to, e.g. /candidate/applications */
  link?: string
  emailTemplate?: TemplateName
  /** Template variables; `*Link` values that start with "/" are turned into absolute URLs. */
  emailData?: Record<string, unknown>
  /** Set false for in-app only. */
  sendEmail?: boolean
  /** Override for the "only email verified addresses" site setting. */
  requireVerified?: boolean
}

const MAX_TITLE = 120
const MAX_MESSAGE = 1000

function clip(text: unknown, max: number): string {
  return String(text ?? '').slice(0, max)
}

/** Email links must be absolute; template data may carry portal-relative paths. */
function withAbsoluteLinks(data?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!data) return data
  const out: Record<string, unknown> = { ...data }
  for (const key of Object.keys(out)) {
    const value = out[key]
    if (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && /link|url/i.test(key)) {
      out[key] = absoluteUrl(value)
    }
  }
  return out
}

/** Runs work after the response is sent; outside a request scope it runs immediately. */
function runAfterResponse(work: () => Promise<unknown>): void {
  const safe = () => work().catch((error) => console.error('[notify] deferred notification failed:', error))
  try {
    after(safe)
  } catch {
    void safe()
  }
}

/** In-app notification now, email (if a template is given) after the response. */
export async function notifyUser(userId: string | null | undefined, input: NotifyInput): Promise<void> {
  if (!userId) return
  const base = {
    userId,
    type: input.type ?? 'info',
    title: clip(input.title, MAX_TITLE),
    message: clip(input.message, MAX_MESSAGE),
    link: input.link,
  }
  try {
    await dispatchNotification({ ...base, sendEmail: false })
  } catch (error) {
    console.error('[notify] Could not create in-app notification:', error)
  }
  if (input.emailTemplate && input.sendEmail !== false) {
    runAfterResponse(() =>
      dispatchNotification({
        ...base,
        sendInApp: false,
        emailTemplate: input.emailTemplate,
        emailData: withAbsoluteLinks(input.emailData),
        requireVerified: input.requireVerified,
      })
    )
  }
}

/** Notifies every active administrator (SUPER_ADMIN, ADMIN). Returns the number of notifications created. */
export async function notifyAdmins(input: NotifyInput): Promise<number> {
  try {
    const admins = await db.user.findMany({
      where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, isActive: true },
      select: { id: true },
    })
    if (admins.length === 0) return 0
    const shared = {
      userIds: admins.map((admin) => admin.id),
      type: input.type ?? 'info',
      title: clip(input.title, MAX_TITLE),
      message: clip(input.message, MAX_MESSAGE),
      link: input.link,
    }
    const result = await dispatchBulkNotifications({ ...shared, sendEmail: false })
    if (input.emailTemplate && input.sendEmail !== false) {
      runAfterResponse(() =>
        dispatchBulkNotifications({ ...shared, sendInApp: false, emailTemplate: input.emailTemplate, emailData: input.emailData })
      )
    }
    return result.inAppCreated
  } catch (error) {
    console.error('[notify] Could not notify administrators:', error)
    return 0
  }
}

/** Notifies the user who owns a company profile. */
export async function notifyCompany(corporateProfileId: string | null | undefined, input: NotifyInput): Promise<void> {
  if (!corporateProfileId) return
  try {
    const profile = await db.corporateProfile.findUnique({ where: { id: corporateProfileId }, select: { userId: true } })
    await notifyUser(profile?.userId, input)
  } catch (error) {
    console.error('[notify] Could not notify company:', error)
  }
}

// ─── Concrete events ───────────────────────────────────────────────

const APPLICATION_STATUS_LABELS: Record<string, string> = {
  APPLIED: 'Submitted',
  SCREENING: 'Under Screening',
  SHORTLISTED: 'Shortlisted',
  INTERVIEW_SCHEDULED: 'Interview Scheduled',
  INTERVIEWED: 'Interview Completed',
  OFFERED: 'Offer Extended',
  HIRED: 'Hired',
  REJECTED: 'Not Selected',
  WITHDRAWN: 'Withdrawn',
}

export function applicationStatusLabel(status: string): string {
  return APPLICATION_STATUS_LABELS[status] ?? String(status).replace(/_/g, ' ')
}

const APPLICATION_STATUS_TITLES: Record<string, string> = {
  APPLIED: 'Application submitted',
  SCREENING: 'Application under screening',
  SHORTLISTED: 'You have been shortlisted',
  INTERVIEW_SCHEDULED: 'Interview scheduled',
  INTERVIEWED: 'Interview completed',
  OFFERED: 'Offer extended',
  HIRED: 'Congratulations — you are hired!',
  REJECTED: 'Application not selected',
  WITHDRAWN: 'Application withdrawn',
}

/** Candidate applied → confirmation to the candidate, alert to the company. */
export async function notifyApplicationSubmitted(params: {
  applicationId: string
  candidateId: string
  candidateName: string
  jobTitle: string
  corporateId: string
  companyName: string
  matchScore?: number | null
}): Promise<void> {
  const { applicationId, candidateId, candidateName, jobTitle, corporateId, companyName, matchScore } = params
  const score = typeof matchScore === 'number' ? Math.round(matchScore) : undefined

  await notifyUser(candidateId, {
    type: 'success',
    title: 'Application submitted',
    message: `Your application for ${jobTitle} at ${companyName} has been received${score !== undefined ? ` (AI match ${score}%)` : ''}.`,
    link: '/candidate/applications',
    emailTemplate: 'applicationReceived',
    emailData: { candidateName, jobTitle, companyName, applicationId },
  })

  await notifyCompany(corporateId, {
    type: 'info',
    title: 'New job application',
    message: `${candidateName} applied for ${jobTitle}.`,
    link: '/employer/applications',
    emailTemplate: 'newApplication',
    emailData: {
      candidateName,
      jobTitle,
      companyName,
      matchScore: score,
      applicationLink: '/employer/applications',
    },
  })
}

/** Company changed an application status → alert to the candidate. */
export async function notifyApplicationStatusChanged(params: {
  candidateId: string
  candidateName: string
  jobTitle: string
  companyName: string
  previousStatus?: string | null
  status: string
}): Promise<void> {
  const { candidateId, candidateName, jobTitle, companyName, previousStatus, status } = params
  const label = applicationStatusLabel(status)

  await notifyUser(candidateId, {
    type: status === 'REJECTED' || status === 'WITHDRAWN' ? 'warning' : 'success',
    title: APPLICATION_STATUS_TITLES[status] ?? 'Application status updated',
    message: `${jobTitle} at ${companyName}: your application is now “${label}”.`,
    link: '/candidate/applications',
    emailTemplate: 'applicationStatusUpdate',
    emailData: {
      candidateName,
      jobTitle,
      companyName,
      previousStatus: previousStatus ?? '',
      newStatus: status,
      applicationLink: '/candidate/applications',
    },
  })
}

/** Company published a job → confirmation to the company, heads-up to administrators. */
export async function notifyJobPosted(params: {
  jobId: string
  jobTitle: string
  corporateId: string
  companyName: string
  postedBy: string
}): Promise<void> {
  const { jobId, jobTitle, corporateId, companyName, postedBy } = params
  await notifyCompany(corporateId, {
    type: 'success',
    title: 'Job published',
    message: `“${jobTitle}” is live and visible to job seekers.`,
    link: '/employer/my-jobs',
  })
  await notifyAdmins({
    type: 'info',
    title: 'New job posted',
    message: `${postedBy} (${companyName}) posted “${jobTitle}”.`,
    link: `/admin/reports`,
    emailTemplate: 'newJobPosted',
    emailData: { jobTitle, companyName, postedBy, jobLink: '/jobs/' + jobId },
  })
}

/** Someone signed up → welcome in-app alert to the user, heads-up to administrators. */
export async function notifyUserRegistered(params: { userId: string; name: string; email: string; role: string }): Promise<void> {
  const { userId, name, email, role } = params
  const roleLabel = getRoleLabel(role)
  const home = role === 'CORPORATE' ? '/employer' : role === 'RECRUITER' ? '/recruiter' : '/candidate'
  await notifyUser(userId, {
    type: 'success',
    title: `Welcome to 3 Boxes Jobs, ${name.split(' ')[0]}!`,
    message: 'Complete your profile to get better matches. Alerts about applications, interviews and offers will appear here.',
    link: `${home}/profile`,
  })
  await notifyAdmins({
    type: 'info',
    title: 'New registration',
    message: `${name} (${email}) joined as ${roleLabel}.`,
    link: '/admin/users',
    emailTemplate: 'newRegistration',
    emailData: { name, email, role: roleLabel, profileLink: '/admin/users' },
  })
}

/** Interview scheduled for a candidate. */
export async function notifyInterviewScheduled(params: {
  candidateId: string
  candidateName: string
  jobTitle: string
  companyName: string
  when: Date
  type: string
  meetingLink?: string | null
  location?: string | null
  interviewerName?: string | null
  durationMinutes?: number | null
}): Promise<void> {
  const { candidateId, candidateName, jobTitle, companyName, when, type, meetingLink, location, interviewerName, durationMinutes } = params
  const whenText = when.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST'
  await notifyUser(candidateId, {
    type: 'success',
    title: 'Interview scheduled',
    message: `${type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} interview for ${jobTitle} at ${companyName} on ${whenText}.`,
    link: CANDIDATE_SCHEDULE_PATH,
    emailTemplate: 'interviewScheduled',
    emailData: {
      candidateName,
      jobTitle,
      companyName,
      interviewDate: when.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }),
      interviewTime: when.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST',
      interviewType: type.replace(/_/g, ' '),
      meetingLink: meetingLink || undefined,
      location: location || undefined,
      interviewerName: interviewerName || undefined,
      durationMinutes: durationMinutes || undefined,
    },
  })
}

/** Portal page where a candidate sees scheduled interviews and can answer offers. */
export const CANDIDATE_SCHEDULE_PATH = '/candidate/schedule'
const CANDIDATE_OFFERS_PATH = `${CANDIDATE_SCHEDULE_PATH}?tab=offers`

/** Interview cancelled by the company. */
export async function notifyInterviewCancelled(params: {
  candidateId: string
  candidateName: string
  jobTitle: string
  companyName: string
}): Promise<void> {
  const { candidateId, candidateName, jobTitle, companyName } = params
  await notifyUser(candidateId, {
    type: 'warning',
    title: 'Interview cancelled',
    message: `${companyName} cancelled your interview for ${jobTitle}. They will contact you if a new time is proposed.`,
    link: CANDIDATE_SCHEDULE_PATH,
    emailTemplate: 'genericAlert',
    emailData: {
      name: candidateName,
      title: 'Interview cancelled',
      message: `${companyName} has cancelled your interview for ${jobTitle}. No action is needed from your side — if a new time is proposed you will receive a new invitation.`,
      link: CANDIDATE_SCHEDULE_PATH,
    },
  })
}

/** Offer extended to a candidate. */
export async function notifyOfferExtended(params: {
  candidateId: string
  candidateName: string
  jobTitle: string
  companyName: string
  salary: string
  startDate: Date
  expiryDate: Date
}): Promise<void> {
  const { candidateId, candidateName, jobTitle, companyName, salary, startDate, expiryDate } = params
  const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' })
  await notifyUser(candidateId, {
    type: 'success',
    title: 'Offer letter received',
    message: `${companyName} has extended an offer for ${jobTitle} (${salary}). Please respond by ${fmt(expiryDate)}.`,
    link: CANDIDATE_OFFERS_PATH,
    emailTemplate: 'offerLetter',
    emailData: {
      candidateName,
      jobTitle,
      companyName,
      salary,
      startDate: fmt(startDate),
      offerExpiryDate: fmt(expiryDate),
      offerLink: CANDIDATE_OFFERS_PATH,
    },
  })
}

/**
 * Offer accepted / declined by the candidate, or withdrawn by the company.
 * The person who did NOT cause the change is the one who is told.
 */
export async function notifyOfferStatusChanged(params: {
  candidateId: string
  candidateName: string
  jobTitle: string
  companyName: string
  position: string
  status: string
  /** Company profile that owns the job; required when the candidate responds. */
  corporateId?: string | null
  /** Name of the company's contact person (falls back to the company name). */
  contactName?: string | null
  actor: 'candidate' | 'company'
}): Promise<void> {
  const { candidateId, candidateName, jobTitle, companyName, position, status, corporateId, contactName, actor } = params

  if (actor === 'candidate') {
    const accepted = status === 'accepted'
    const title = accepted ? 'Offer accepted' : 'Offer declined'
    const message = `${candidateName} ${accepted ? 'accepted' : 'declined'} the offer for ${position}.`
    await notifyCompany(corporateId, {
      type: accepted ? 'success' : 'warning',
      title,
      message,
      link: '/employer/offers',
      emailTemplate: 'genericAlert',
      emailData: { name: contactName || companyName, title, message, link: '/employer/offers', portal: 'employer' },
    })
    return
  }

  const title = status === 'withdrawn' ? 'Offer withdrawn' : 'Offer expired'
  const detail = status === 'withdrawn'
    ? `${companyName} has withdrawn the offer for ${position}. Your application for ${jobTitle} is marked as withdrawn.`
    : `The offer for ${position} at ${companyName} expired before it was answered.`
  await notifyUser(candidateId, {
    type: 'warning',
    title,
    message: detail,
    link: CANDIDATE_OFFERS_PATH,
    emailTemplate: 'genericAlert',
    emailData: { name: candidateName, title, message: detail, link: CANDIDATE_OFFERS_PATH },
  })
}

/** Administrator approved or rejected a company's verification. */
export async function notifyCompanyVerified(params: {
  corporateId: string
  contactName: string
  companyName: string
  approved: boolean
  note?: string | null
}): Promise<void> {
  const { corporateId, contactName, companyName, approved, note } = params
  await notifyCompany(corporateId, {
    type: approved ? 'success' : 'warning',
    title: approved ? 'Company verified' : 'Company verification needs attention',
    message: approved
      ? `${companyName} is now a verified company. Your jobs and profile show the verified badge.`
      : `We could not verify ${companyName} yet.${note ? ` ${note}` : ' Please review your company profile and submit again.'}`,
    link: '/employer/profile',
    emailTemplate: 'companyVerification',
    emailData: { contactName, companyName, approved, note: note || undefined, portalUrl: '/employer/profile' },
  })
}
