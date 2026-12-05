/**
 * Email Template System — 3 Boxes Jobs
 *
 * Professional, responsive HTML email templates with 3 Boxes Jobs branding.
 * Green theme (#05264e), responsive, with logo placeholder and footer.
 */

// ─── Brand Constants ──────────────────────────────────────────────

const BRAND = {
  name: '3 Boxes Jobs',
  tagline: 'India\'s First AI-Powered Job Portal',
  primary: '#05264e',
  primaryLight: '#3c65f5',
  accent: '#3c65f5',
  white: '#ffffff',
  bgLight: '#f5f7fc',
  textDark: '#202124',
  textMuted: '#5f6368',
  borderLight: '#ecedf2',
  website: 'https://3boxesjobs.com',
  supportEmail: 'support@3boxesjobs.com',
  company: '3 Boxes Technologies Pvt Ltd',
  year: new Date().getFullYear(),
} as const

// ─── Shared Layout Parts ──────────────────────────────────────────

function header(subtitle?: string): string {
  return `
  <div style="background: linear-gradient(135deg, ${BRAND.primary}, ${BRAND.primaryLight}); border-radius: 16px; padding: 32px; text-align: center; margin-bottom: 24px;">
    <h1 style="color: ${BRAND.white}; margin: 0; font-size: 28px;">${BRAND.name}</h1>
    <p style="color: rgba(255,255,255,0.7); margin: 8px 0 0;">${subtitle || BRAND.tagline}</p>
  </div>`
}

function footer(unsubscribeLink?: string): string {
  const unsubHtml = unsubscribeLink
    ? `<p style="margin: 4px 0;">You receive these emails because notifications are on for your account. <a href="${unsubscribeLink}" style="color: ${BRAND.primary}; text-decoration: underline;">Manage notification preferences</a></p>`
    : ''
  return `
  <div style="text-align: center; margin-top: 24px; color: ${BRAND.textMuted}; font-size: 12px;">
    <p>&copy; ${BRAND.year} ${BRAND.company} &middot; <a href="${BRAND.website}" style="color: ${BRAND.primary};">${BRAND.website.replace('https://', '')}</a></p>
    <p>${BRAND.tagline}</p>
    ${unsubHtml}
  </div>`
}

function wrapper(innerHtml: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>body{margin:0;padding:0;} a{text-decoration:none;} @media only screen and (max-width:600px){.email-body{padding:12px!important;} .content-card{padding:20px!important;}}</style>
</head>
<body style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: ${BRAND.bgLight};">
  <div class="email-body" style="padding:20px;">
    ${innerHtml}
  </div>
</body>
</html>`
}

function ctaButton(text: string, url: string): string {
  return `<div style="text-align: center; margin: 24px 0;">
    <a href="${esc(url)}" style="background: ${BRAND.accent}; color: ${BRAND.white}; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">${esc(text)}</a>
  </div>`
}

function contentCard(innerHtml: string): string {
  return `<div class="content-card" style="background: ${BRAND.white}; border-radius: 12px; padding: 32px; box-shadow: 0 2px 12px rgba(0,0,0,0.08);">
    ${innerHtml}
  </div>`
}

/** Escapes user-supplied text before it is placed into email HTML (names, job titles, messages). */
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Keeps line breaks in free-text messages after escaping. */
function escParagraphs(value: unknown): string {
  return esc(value)
    .split(/\r?\n\s*\r?\n/)
    .map(p => `<p style="color: ${BRAND.textDark}; line-height: 1.6;">${p.replace(/\r?\n/g, '<br>')}</p>`)
    .join('\n      ')
}

/** Notification-preferences page of the recipient's portal (used as the email "unsubscribe" link). */
function preferencesLink(portal: 'candidate' | 'employer' | 'recruiter' | 'admin'): string {
  return `${BRAND.website}/login?next=/${portal}/notifications`
}

function supportLine(): string {
  return `<p style="color: ${BRAND.textMuted}; font-size: 14px; border-top: 1px solid ${BRAND.borderLight}; padding-top: 16px;">If you have any questions, reply to this email or reach us at <a href="mailto:${BRAND.supportEmail}" style="color: ${BRAND.primary};">${BRAND.supportEmail}</a></p>`
}

// ─── Celebration Parts (invites & welcome mails) ──────────────────

const CONFETTI_COLORS = ['#F26405', '#FFC728', '#EF476F', '#06D6A0', '#3c65f5', '#B388FF', '#00B8D9', '#FF6B6B']

/**
 * Big celebratory banner for invite/welcome mails: deep brand gradient, a
 * confetti dot strip and the headline. Email-safe (inline styles only).
 */
function celebrationHeadline(name?: string): string {
  const confetti = CONFETTI_COLORS.map((c, i) => {
    const size = i % 3 === 0 ? 10 : i % 3 === 1 ? 7 : 5
    return `<span style="display:inline-block;width:${size}px;height:${size}px;background:${c};border-radius:50%;margin:0 3px;"></span>`
  }).join('')
  return `
  <div style="background: linear-gradient(135deg, #05264e 0%, #12407e 55%, #3c65f5 100%); border-radius: 20px; padding: 34px 24px 26px; text-align: center; margin-bottom: 20px;">
    <div style="background: #ffffff; width: 64px; height: 64px; line-height: 64px; border-radius: 50%; margin: 0 auto 12px; font-size: 34px; box-shadow: 0 4px 14px rgba(0,0,0,0.25);">&#127881;</div>
    <h1 style="color: #ffffff; margin: 0; font-size: 30px; letter-spacing: 1px;">Congratulations${name ? `, ${esc(name.split(' ')[0])}` : ''}!</h1>
    <p style="color: rgba(255,255,255,0.85); margin: 10px 0 0; font-size: 15px;">Your 3 Boxes Jobs account is ready to celebrate with you 🎊</p>
    <div style="margin-top: 14px;">${confetti}</div>
    <div style="margin-top: 14px;">
      <span style="background: #FFC728; color: #05264e; font-weight: 700; font-size: 14px; padding: 8px 18px; border-radius: 999px; display: inline-block;">&#127881; 100% FREE &mdash; start using it at no cost</span>
    </div>
  </div>`
}

/** Colourful benefit chips row (2 per row, email-safe table). */
function benefitChips(chips: Array<{ emoji: string; label: string; bg: string; color: string }>): string {
  const rows: string[] = []
  for (let i = 0; i < chips.length; i += 2) {
    const pair = chips.slice(i, i + 2)
    rows.push(`<tr>
      ${pair.map(c => `<td style="width:50%; padding:5px;">
        <div style="background:${c.bg}; border-radius:12px; padding:12px 14px; text-align:center;">
          <span style="font-size:18px;">${c.emoji}</span>
          <span style="color:${c.color}; font-weight:600; font-size:13px; display:inline-block; margin-left:6px;">${c.label}</span>
        </div>
      </td>`).join('')}
      ${pair.length === 1 ? '<td style="width:50%; padding:5px;"></td>' : ''}
    </tr>`)
  }
  return `<table style="width:100%; border-collapse:separate; border-spacing:0; margin: 4px 0 8px;">${rows.join('')}</table>`
}

// ─── Template Types & Data ────────────────────────────────────────

export interface ApplicationReceivedData {
  candidateName: string
  jobTitle: string
  companyName: string
  applicationId: string
}

export interface ApplicationStatusUpdateData {
  candidateName: string
  jobTitle: string
  companyName: string
  previousStatus: string
  newStatus: string
  applicationLink: string
}

export interface InterviewScheduledData {
  candidateName: string
  jobTitle: string
  companyName: string
  interviewDate: string
  interviewTime: string
  interviewType: string
  meetingLink?: string
  location?: string
  interviewerName?: string
  durationMinutes?: number
}

export interface InterviewReminderData {
  candidateName: string
  jobTitle: string
  companyName: string
  interviewDate: string
  interviewTime: string
  interviewType: string
  meetingLink?: string
  location?: string
  hoursBefore: number
}

export interface OfferLetterData {
  candidateName: string
  jobTitle: string
  companyName: string
  salary: string
  startDate: string
  offerExpiryDate: string
  offerLink: string
}

export interface JobAlertData {
  candidateName: string
  jobs: Array<{
    title: string
    companyName: string
    location: string
    salary?: string
    matchScore?: number
    jobLink: string
  }>
}

export interface WelcomeCandidateData {
  name: string
  email?: string
  tempPassword?: string
  loginUrl?: string
}

export interface WelcomeRecruiterData {
  name: string
  companyName: string
}

export interface WelcomeCompanyData {
  name: string
  companyName: string
  email?: string
  tempPassword?: string
  loginUrl?: string
}

export interface PasswordResetData {
  name: string
  resetLink: string
  expiryHours: number
}

export interface EmailVerificationData {
  name: string
  verificationLink: string
}

export interface ReferralInviteData {
  referrerName: string
  referrerCompany: string
  jobTitle?: string
  referralLink: string
}

// ─── Template Functions ───────────────────────────────────────────

export function applicationReceived(data: ApplicationReceivedData): { subject: string; html: string } {
  const subject = `Application Received — ${data.jobTitle} at ${data.companyName}`
  const html = wrapper(`
    ${header('Application Confirmation')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${esc(data.candidateName)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Your application for <strong>${esc(data.jobTitle)}</strong> at <strong>${esc(data.companyName)}</strong> has been received successfully.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
        <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Application ID</p>
        <p style="margin: 4px 0 0; color: ${BRAND.textDark}; font-weight: 600; font-size: 14px;">${esc(data.applicationId)}</p>
      </div>
      <h3 style="color: ${BRAND.primary};">What happens next?</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li>Your application will be reviewed by the hiring team</li>
        <li>AI-powered skill matching is being performed on your profile</li>
        <li>You'll receive updates as your application progresses</li>
      </ul>
      ${ctaButton('Track Your Application', `${BRAND.website}/candidate/applications`)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function applicationStatusUpdate(data: ApplicationStatusUpdateData): { subject: string; html: string } {
  const statusLabels: Record<string, string> = {
    SCREENING: 'Under Screening',
    SHORTLISTED: 'Shortlisted',
    INTERVIEW_SCHEDULED: 'Interview Scheduled',
    INTERVIEWED: 'Interview Completed',
    OFFERED: 'Offer Extended',
    HIRED: 'Hired',
    REJECTED: 'Application Not Selected',
    WITHDRAWN: 'Application Withdrawn',
  }
  const newStatusLabel = statusLabels[data.newStatus] || data.newStatus
  const isPositive = ['SHORTLISTED', 'INTERVIEW_SCHEDULED', 'INTERVIEWED', 'OFFERED', 'HIRED'].includes(data.newStatus)
  const statusEmoji = isPositive ? '🎉' : '📋'

  const subject = `${statusEmoji} Application Update: ${data.jobTitle} — ${newStatusLabel}`
  const html = wrapper(`
    ${header('Application Status Update')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${esc(data.candidateName)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Your application for <strong>${esc(data.jobTitle)}</strong> at <strong>${esc(data.companyName)}</strong> has been updated.</p>
      <div style="background: ${isPositive ? '#eff2fb' : '#fff3e0'}; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
        <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Status</p>
        <p style="margin: 4px 0 0; color: ${isPositive ? BRAND.primary : BRAND.accent}; font-weight: 700; font-size: 18px;">${statusEmoji} ${newStatusLabel}</p>
      </div>
      ${data.previousStatus ? `<p style="color: ${BRAND.textMuted}; font-size: 14px;">Previous status: ${statusLabels[data.previousStatus] || esc(data.previousStatus)}</p>` : ''}
      ${ctaButton('View Application Details', data.applicationLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function interviewScheduled(data: InterviewScheduledData): { subject: string; html: string } {
  const subject = `Interview Scheduled: ${data.jobTitle} at ${data.companyName}`
  const html = wrapper(`
    ${header('Interview Invitation')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${esc(data.candidateName)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Great news! You've been invited to an interview for <strong>${esc(data.jobTitle)}</strong> at <strong>${esc(data.companyName)}</strong>.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 120px;">Date</td><td style="font-weight: 600;">${esc(data.interviewDate)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Time</td><td style="font-weight: 600;">${esc(data.interviewTime)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Type</td><td style="font-weight: 600;">${esc(data.interviewType)}</td></tr>
          ${data.interviewerName ? `<tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Interviewer</td><td style="font-weight: 600;">${esc(data.interviewerName)}</td></tr>` : ''}
          ${data.durationMinutes ? `<tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Duration</td><td style="font-weight: 600;">${esc(data.durationMinutes)} minutes</td></tr>` : ''}
        </table>
      </div>
      ${data.meetingLink ? `
        <div style="background: #eff2fb; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
          <p style="margin: 0 0 8px; color: ${BRAND.primary}; font-weight: 600;">Join Meeting</p>
          <a href="${esc(data.meetingLink)}" style="color: ${BRAND.primary}; word-break: break-all; font-size: 14px;">${esc(data.meetingLink)}</a>
        </div>
      ` : ''}
      ${data.location ? `
        <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Venue</p>
          <p style="margin: 4px 0 0; color: ${BRAND.textDark}; font-weight: 600;">${esc(data.location)}</p>
        </div>
      ` : ''}
      <h3 style="color: ${BRAND.primary};">Tips for your interview:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li>Test your audio/video setup before the interview</li>
        <li>Review the job description and company research</li>
        <li>Use our <strong>AI Mock Interview</strong> feature to practice</li>
      </ul>
      ${ctaButton('View Interview Details', `${BRAND.website}/candidate/schedule`)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function interviewReminder(data: InterviewReminderData): { subject: string; html: string } {
  const urgencyColor = data.hoursBefore <= 1 ? '#d32f2f' : BRAND.accent
  const urgencyText = data.hoursBefore <= 1 ? 'Starting in 1 hour!' : `Starting in ${data.hoursBefore} hours`
  const subject = `⏰ Interview Reminder: ${data.jobTitle} — ${urgencyText}`

  const html = wrapper(`
    ${header('Interview Reminder')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${esc(data.candidateName)},</h2>
      <div style="background: ${data.hoursBefore <= 1 ? '#ffebee' : '#fff3e0'}; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
        <p style="margin: 0; color: ${urgencyColor}; font-weight: 700; font-size: 18px;">⏰ ${urgencyText}</p>
      </div>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">This is a reminder for your <strong>${esc(data.jobTitle)}</strong> interview at <strong>${esc(data.companyName)}</strong>.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 120px;">Date</td><td style="font-weight: 600;">${esc(data.interviewDate)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Time</td><td style="font-weight: 600;">${esc(data.interviewTime)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Type</td><td style="font-weight: 600;">${esc(data.interviewType)}</td></tr>
        </table>
      </div>
      ${data.meetingLink ? ctaButton('Join Meeting Now', data.meetingLink) : ''}
      ${data.location ? `
        <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Venue</p>
          <p style="margin: 4px 0 0; color: ${BRAND.textDark}; font-weight: 600;">${esc(data.location)}</p>
        </div>
      ` : ''}
      <p style="color: ${BRAND.textMuted}; font-size: 14px;">Good luck! You've got this. 💪</p>
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function offerLetter(data: OfferLetterData): { subject: string; html: string } {
  const subject = `🎉 Offer Letter — ${data.jobTitle} at ${data.companyName}`
  const html = wrapper(`
    ${header('Congratulations!')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">🎉 Congratulations, ${esc(data.candidateName)}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">We're thrilled to inform you that <strong>${esc(data.companyName)}</strong> has extended an offer for <strong>${esc(data.jobTitle)}</strong>.</p>
      <div style="background: #eff2fb; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Position</td><td style="font-weight: 600;">${esc(data.jobTitle)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Company</td><td style="font-weight: 600;">${esc(data.companyName)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Compensation</td><td style="font-weight: 600;">${esc(data.salary)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Start Date</td><td style="font-weight: 600;">${esc(data.startDate)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Offer Expires</td><td style="font-weight: 600; color: ${BRAND.accent};">${esc(data.offerExpiryDate)}</td></tr>
        </table>
      </div>
      ${ctaButton('Review & Accept Offer', data.offerLink)}
      <p style="color: ${BRAND.textMuted}; font-size: 14px; text-align: center;">Please respond before the offer expiry date.</p>
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function jobAlert(data: JobAlertData): { subject: string; html: string } {
  const subject = `🔥 ${data.jobs.length} New Job${data.jobs.length > 1 ? 's' : ''} Matching Your Profile`
  const jobRows = data.jobs.map(job => `
    <tr>
      <td style="padding: 12px 8px; border-bottom: 1px solid ${BRAND.borderLight};">
        <a href="${esc(job.jobLink)}" style="color: ${BRAND.primary}; font-weight: 600; text-decoration: none;">${esc(job.title)}</a>
        <p style="margin: 4px 0 0; color: ${BRAND.textMuted}; font-size: 13px;">${esc(job.companyName)} &middot; ${esc(job.location)}${job.salary ? ` &middot; ${esc(job.salary)}` : ''}</p>
        ${job.matchScore ? `<p style="margin: 2px 0 0; color: ${BRAND.primary}; font-size: 12px;">Match Score: ${job.matchScore}%</p>` : ''}
      </td>
    </tr>
  `).join('')

  const html = wrapper(`
    ${header('New Job Matches')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${esc(data.candidateName)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">We found <strong>${data.jobs.length}</strong> new job${data.jobs.length > 1 ? 's' : ''} that match your skills and preferences.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        ${jobRows}
      </table>
      ${ctaButton('View All Matching Jobs', `${BRAND.website}/find-jobs`)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function welcomeCandidate(data: WelcomeCandidateData): { subject: string; html: string } {
  const subject = 'Welcome to 3 Boxes Jobs — Your AI-Powered Career Journey Begins!'
  const loginUrl = data.loginUrl || `${BRAND.website}/login`
  const credentialsHtml = (data.email && data.tempPassword) ? `
    <div style="background: #eff2fb; border-radius: 8px; padding: 20px; margin: 16px 0;">
      <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Credentials</h3>
      <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${esc(data.email)}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${esc(data.tempPassword)}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${esc(loginUrl)}" style="color: ${BRAND.primary};">${esc(loginUrl).replace('https://', '')}</a></td></tr>
      </table>
      <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">⚠ Please change your password after first login for security.</p>
    </div>
  ` : ''
  const html = wrapper(`
    ${header('AI-Powered Career Platform')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Welcome aboard, ${esc(data.name)}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Thank you for joining <strong>3 Boxes Jobs</strong> &mdash; India's first AI-powered job portal that matches you with the perfect opportunities using intelligent skill analysis.</p>
      ${credentialsHtml}
      <h3 style="color: ${BRAND.primary};">What you can do now:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li><strong>AI Resume Builder</strong> &mdash; Create an ATS-optimized resume in minutes</li>
        <li><strong>Smart Job Matching</strong> &mdash; Get matched to jobs based on your skills and preferences</li>
        <li><strong>AI Mock Interviews</strong> &mdash; Practice with AI-powered interview simulations</li>
        <li><strong>Skill Auto-Updates</strong> &mdash; Keep your profile current with market trends</li>
        <li><strong>Job Alerts</strong> &mdash; Set reminders and never miss an opportunity</li>
      </ul>
      ${ctaButton('Start Exploring Jobs', `${BRAND.website}/find-jobs`)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function welcomeRecruiter(data: WelcomeRecruiterData): { subject: string; html: string } {
  const subject = `🎉 Congratulations ${data.name.split(' ')[0]}! Welcome to 3 Boxes Jobs — start FREE`
  const html = wrapper(`
    ${header('AI-Powered Recruitment Platform')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Welcome, ${esc(data.name)}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">You're now part of <strong>${esc(data.companyName)}</strong>'s recruitment team on <strong>3 Boxes Jobs</strong>. Here's what you can do:</p>
      <h3 style="color: ${BRAND.primary};">Your recruiter toolkit:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li><strong>AI Job Matching</strong> &mdash; Get matched candidates ranked by AI skill scores</li>
        <li><strong>Smart Screening</strong> &mdash; AI-powered resume analysis and ranking</li>
        <li><strong>Interview Scheduling</strong> &mdash; Built-in scheduling and AI mock interview tools</li>
        <li><strong>Candidate Outreach</strong> &mdash; Send personalized messages to top candidates</li>
        <li><strong>Analytics Dashboard</strong> &mdash; Track hiring pipeline and performance metrics</li>
      </ul>
      ${ctaButton('Go to Your Portal', `${BRAND.website}/recruiter`)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('recruiter'))}
  `)
  return { subject, html }
}

export function welcomeCompany(data: WelcomeCompanyData): { subject: string; html: string } {
  const subject = `${data.companyName} is Now Onboarded on 3 Boxes Jobs!`
  const loginUrl = data.loginUrl || `${BRAND.website}/login`
  const credentialsHtml = (data.email && data.tempPassword) ? `
    <div style="background: #eff2fb; border-radius: 8px; padding: 20px; margin: 16px 0;">
      <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Credentials</h3>
      <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${esc(data.email)}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${esc(data.tempPassword)}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${esc(loginUrl)}" style="color: ${BRAND.primary};">${esc(loginUrl).replace('https://', '')}</a></td></tr>
      </table>
      <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">⚠ Please change your password after first login for security.</p>
    </div>
  ` : ''
  const html = wrapper(`
    ${header('AI-Powered Recruitment Platform')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Welcome, ${esc(data.companyName)}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Your company is now officially onboarded on <strong>3 Boxes Jobs</strong> &mdash; India's most innovative AI-powered recruitment platform. We're excited to help you find the best talent.</p>
      ${credentialsHtml}
      <h3 style="color: ${BRAND.primary};">Your recruitment toolkit:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li><strong>AI Job Matching</strong> &mdash; Get matched candidates ranked by AI skill scores</li>
        <li><strong>Smart Candidate Screening</strong> &mdash; AI-powered resume analysis and ranking</li>
        <li><strong>Automated Outreach</strong> &mdash; Send personalized emails to top candidates</li>
        <li><strong>Interview Scheduling</strong> &mdash; Built-in scheduling and AI mock interview tools</li>
        <li><strong>Analytics Dashboard</strong> &mdash; Track hiring pipeline and performance metrics</li>
      </ul>
      ${ctaButton('Go to Your Portal', `${BRAND.website}/employer`)}
      <p style="color: ${BRAND.textMuted}; font-size: 14px; border-top: 1px solid ${BRAND.borderLight}; padding-top: 16px;">Need help? Reach us at <a href="mailto:${BRAND.supportEmail}" style="color: ${BRAND.primary};">${BRAND.supportEmail}</a></p>
    `)}
    ${footer(preferencesLink('employer'))}
  `)
  return { subject, html }
}

// ─── Welcome Greeting Card (all roles) ────────────────────────────

export interface WelcomeCardData {
  name: string
  email: string
  /** Raw portal role (JOB_SEEKER, CORPORATE, RECRUITER, ADMIN, …) — labels are derived here. */
  role: string
  /** Temporary password, shown in the credentials box (admin-created users). */
  tempPassword?: string
  loginUrl?: string
  /** Where the user signed up themselves — changes the wording from "we created" to "you joined". */
  selfRegistered?: boolean
}

const WELCOME_ROLE_LABELS: Record<string, string> = {
  JOB_SEEKER: 'Job Seeker',
  CORPORATE: 'Corporate',
  RECRUITER: 'Recruiter',
  ADMIN: 'Administrator',
  SUPER_ADMIN: 'Administrator',
  HR_MANAGER: 'HR Manager',
  INTERVIEWER: 'Interviewer',
}

function welcomeRoleHighlights(role: string): string {
  if (role === 'JOB_SEEKER') {
    return `
      <li><strong>Smart Job Matching</strong> &mdash; see jobs that fit your skills</li>
      <li><strong>AI Resume Builder</strong> &mdash; an ATS-friendly resume in minutes</li>
      <li><strong>AI Mock Interviews</strong> &mdash; practice before the real one</li>
      <li><strong>Application Tracker</strong> &mdash; every status in one place</li>`
  }
  if (role === 'CORPORATE' || role === 'HR_MANAGER') {
    return `
      <li><strong>Post jobs</strong> and let AI match candidates for you</li>
      <li><strong>Smart screening</strong> &mdash; ranked resumes with skill scores</li>
      <li><strong>Interview scheduling</strong> and offers in one pipeline</li>
      <li><strong>Analytics dashboard</strong> for your hiring funnel</li>`
  }
  if (role === 'RECRUITER' || role === 'INTERVIEWER') {
    return `
      <li><strong>AI candidate matching</strong> with skill-score rankings</li>
      <li><strong>Resume screening</strong> tools and candidate outreach</li>
      <li><strong>Interview scheduling</strong> with built-in video slots</li>
      <li><strong>Analytics</strong> on your placements and pipeline</li>`
  }
  return `
    <li><strong>Full portal administration</strong> &mdash; users, roles and settings</li>
    <li><strong>Analytics &amp; reports</strong> across the whole platform</li>
    <li><strong>Email &amp; notification centre</strong> for every announcement</li>`
}

/**
 * Greeting-card welcome email — sent automatically for every newly created user
 * (admin-created or self-registered), for every role. The card image is served
 * from the site itself: https://3boxesjobs.com/images/welcome-card.jpg
 */
export function welcomeCard(data: WelcomeCardData): { subject: string; html: string } {
  const loginUrl = data.loginUrl || `${BRAND.website}/login`
  const roleLabel = WELCOME_ROLE_LABELS[data.role] || 'Member'
  const subject = `🎉 Congratulations ${data.name.split(' ')[0]}! Welcome to 3 Boxes Jobs — start FREE`
  const credentialsHtml = data.tempPassword ? `
    <div style="background: #eff2fb; border-radius: 8px; padding: 20px; margin: 16px 0;">
      <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Details</h3>
      <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${esc(data.email)}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${esc(data.tempPassword)}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${esc(loginUrl)}" style="color: ${BRAND.primary};">${esc(loginUrl).replace('https://', '')}</a></td></tr>
      </table>
      <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">&#9888; Please change your password after your first login for security.</p>
    </div>
  ` : `
    <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
      <p style="margin: 0; color: ${BRAND.textDark}; font-size: 14px;">Sign in with the email address <strong>${esc(data.email)}</strong> and the password you chose.</p>
    </div>
  `
  const intro = data.selfRegistered
    ? `🎉 <strong>Congratulations</strong> on joining <strong>3 Boxes Jobs</strong>! Your <strong>${roleLabel}</strong> account is ready — and the whole software is yours to use <strong>completely FREE</strong>. Log in any time and explore everything it can do for you.`
    : `🎉 <strong>Congratulations, ${esc(data.name.split(' ')[0])}!</strong> Your <strong>${roleLabel}</strong> account on <strong>3 Boxes Jobs</strong> has just been created for you — the full software is yours to use <strong>completely FREE</strong>. Log in with the details below and take a look around; everything is ready to go.`
  const html = wrapper(`
    ${contentCard(`
      ${celebrationHeadline(data.name)}
      <a href="${esc(loginUrl)}" style="text-decoration: none; display: block;">
        <img src="${BRAND.website}/images/welcome-card.jpg" alt="A warm welcome from 3 Boxes Jobs" width="600"
             style="width: 100%; max-width: 600px; height: auto; display: block; border-radius: 8px; margin: 0 auto;" />
      </a>
      <h2 style="color: ${BRAND.primary}; margin-top: 20px;">Dear ${esc(data.name)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">${intro}</p>
      ${credentialsHtml}
      <h3 style="color: ${BRAND.primary};">What you can do in the software:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        ${welcomeRoleHighlights(data.role)}
      </ul>
      ${ctaButton('Login & Explore the Portal', `${loginUrl}`)}
      ${supportLine()}
    `)}
    ${footer()}
  `)
  return { subject, html }
}

export function passwordReset(data: PasswordResetData): { subject: string; html: string } {  const subject = 'Reset Your Password — 3 Boxes Jobs'
  const html = wrapper(`
    ${header('Account Security')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${esc(data.name)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">We received a request to reset your password. Click the button below to create a new password.</p>
      ${ctaButton('Reset Password', data.resetLink)}
      <p style="color: ${BRAND.textMuted}; font-size: 14px; text-align: center;">This link expires in <strong>${esc(data.expiryHours)} hours</strong>.</p>
      <p style="color: ${BRAND.textMuted}; font-size: 13px;">If you didn't request a password reset, you can safely ignore this email. Your password will remain unchanged.</p>
      ${supportLine()}
    `)}
    ${footer()}
  `)
  return { subject, html }
}

export function emailVerification(data: EmailVerificationData): { subject: string; html: string } {
  const subject = 'Verify Your Email — 3 Boxes Jobs'
  const html = wrapper(`
    ${header('Email Verification')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${esc(data.name)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Please verify your email address to complete your registration and access all features of 3 Boxes Jobs.</p>
      ${ctaButton('Verify Email Address', data.verificationLink)}
      <p style="color: ${BRAND.textMuted}; font-size: 13px; text-align: center;">This link expires in 24 hours. If you didn't create an account, you can safely ignore this email.</p>
      ${supportLine()}
    `)}
    ${footer()}
  `)
  return { subject, html }
}

export function referralInvite(data: ReferralInviteData): { subject: string; html: string } {
  const subject = data.jobTitle
    ? `${data.referrerName} wants you to apply for ${data.jobTitle}!`
    : `${data.referrerName} invited you to join 3 Boxes Jobs!`

  const html = wrapper(`
    ${header('You\'ve Been Referred!')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">You've been referred by ${esc(data.referrerName)}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">${esc(data.referrerName)} from <strong>${esc(data.referrerCompany)}</strong> thinks you'd be a great fit${data.jobTitle ? ` for <strong>${esc(data.jobTitle)}</strong>` : ''}.</p>
      ${data.jobTitle ? `
        <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
          <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Position</p>
          <p style="margin: 4px 0 0; color: ${BRAND.primary}; font-weight: 600; font-size: 16px;">${esc(data.jobTitle)}</p>
        </div>
      ` : ''}
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">3 Boxes Jobs uses AI-powered matching to connect you with the best opportunities. Join now to get started!</p>
      ${ctaButton('Accept Referral & Join', data.referralLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

// ─── Onboarding Invite Template ──────────────────────────────────

export interface OnboardingInviteData {
  name: string
  email: string
  tempPassword: string
  loginUrl?: string
  role: 'candidate' | 'company'
  customMessage?: string
}

export function onboardingInvite(data: OnboardingInviteData): { subject: string; html: string } {
  const loginUrl = data.loginUrl || `${BRAND.website}/login`
  const isCandidate = data.role === 'candidate'
  const roleLabel = isCandidate ? 'Candidate' : 'Company'
  const subject = `🎉 Congratulations ${data.name.split(' ')[0]}! Your 3 Boxes Jobs ${roleLabel} account is ready — start FREE`
  const featuresHtml = isCandidate ? `
    <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
      <li><strong>AI Resume Builder</strong> &mdash; Create an ATS-optimized resume in minutes</li>
      <li><strong>Smart Job Matching</strong> &mdash; Get matched to jobs based on your skills and preferences</li>
      <li><strong>AI Mock Interviews</strong> &mdash; Practice with AI-powered interview simulations</li>
      <li><strong>Skill Auto-Updates</strong> &mdash; Keep your profile current with market trends</li>
      <li><strong>Job Alerts</strong> &mdash; Set reminders and never miss an opportunity</li>
    </ul>
  ` : `
    <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
      <li><strong>AI Job Matching</strong> &mdash; Get matched candidates ranked by AI skill scores</li>
      <li><strong>Smart Candidate Screening</strong> &mdash; AI-powered resume analysis and ranking</li>
      <li><strong>Automated Outreach</strong> &mdash; Send personalized emails to top candidates</li>
      <li><strong>Interview Scheduling</strong> &mdash; Built-in scheduling and AI mock interview tools</li>
      <li><strong>Analytics Dashboard</strong> &mdash; Track hiring pipeline and performance metrics</li>
    </ul>
  `
  const customMessageHtml = data.customMessage ? `
    <div style="background: ${BRAND.bgLight}; border-left: 4px solid ${BRAND.accent}; border-radius: 8px; padding: 16px; margin: 16px 0;">
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">${escParagraphs(data.customMessage)}</p>
    </div>
  ` : ''

  const featureChips = isCandidate ? [
    { emoji: '📝', label: 'AI Resume Builder', bg: '#EEF2FF', color: '#05264e' },
    { emoji: '🎯', label: 'Smart Job Matching', bg: '#ECFDF5', color: '#065F46' },
    { emoji: '🤖', label: 'AI Mock Interviews', bg: '#FFF4EC', color: '#9A3412' },
    { emoji: '📈', label: 'Skill Auto-Updates', bg: '#FDF2F8', color: '#9D174D' },
    { emoji: '🔔', label: 'Instant Job Alerts', bg: '#ECFEFF', color: '#155E75' },
    { emoji: '🏆', label: 'Ranked Job Fit', bg: '#F5F3FF', color: '#5B21B6' },
  ] : [
    { emoji: '🎯', label: 'AI Job Matching', bg: '#EEF2FF', color: '#05264e' },
    { emoji: '🧠', label: 'Candidate Screening', bg: '#ECFDF5', color: '#065F46' },
    { emoji: '✉️', label: 'Automated Outreach', bg: '#FFF4EC', color: '#9A3412' },
    { emoji: '📅', label: 'Interview Scheduling', bg: '#FDF2F8', color: '#9D174D' },
    { emoji: '📊', label: 'Hiring Analytics', bg: '#ECFEFF', color: '#155E75' },
    { emoji: '🛡️', label: 'Verified Companies', bg: '#F5F3FF', color: '#5B21B6' },
  ]

  const html = wrapper(`
    ${celebrationHeadline(data.name)}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Welcome aboard, ${esc(data.name)}! 🎉</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">You have been invited to join <strong>3 Boxes Jobs</strong> &mdash; India's first AI-powered job portal. Your <strong>${roleLabel}</strong> account has been created and everything is set up for you.</p>
      <p style="color: ${BRAND.textDark}; line-height: 1.6; font-size: 15px;"><strong>Best part:</strong> start using the software <span style="background:#FFC728; color:#05264e; font-weight:700; padding:2px 10px; border-radius:999px; display:inline-block;">completely FREE</span> &mdash; no charges, no credit card, full access.</p>
      ${customMessageHtml}
      <div style="background: #eff2fb; border-left: 4px solid ${BRAND.accent}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Credentials</h3>
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${esc(data.email)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${esc(data.tempPassword)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${esc(loginUrl)}" style="color: ${BRAND.primary};">${esc(loginUrl).replace('https://', '')}</a></td></tr>
        </table>
        <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">&#9888; Please change your password after first login for security.</p>
      </div>
      <h3 style="color: ${BRAND.primary};">What's waiting for you inside:</h3>
      ${benefitChips(featureChips)}
      <div style="text-align: center; margin: 26px 0 8px;">
        <a href="${esc(loginUrl)}" style="background: linear-gradient(135deg, #F26405, #FF8A3D); color: #ffffff; padding: 16px 38px; border-radius: 12px; text-decoration: none; font-weight: 700; font-size: 16px; display: inline-block; box-shadow: 0 6px 16px rgba(242,100,5,0.35);">Start Using It Free &rarr;</a>
      </div>
      <p style="color: ${BRAND.textMuted}; font-size: 12px; text-align: center; margin: 8px 0 0;">One click signs you in with your email &mdash; your journey starts today.</p>
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

// ─── Admin Data Sourcing ──────────────────────────────────────────

export interface SourcingCompanyInviteData {
  contactName: string
  companyName: string
  corporateEmail: string
  corporatePassword: string
  recruiterEmail?: string
  recruiterPassword?: string
  jobTitle?: string
  jobLink?: string
  customMessage?: string
}

/**
 * Sent when a sourced job post becomes company + recruiter accounts. One mail
 * carries both logins so the contact person can sign in immediately, check the
 * requirement and start sourcing profiles.
 */
export function sourcingCompanyInvite(data: SourcingCompanyInviteData): { subject: string; html: string } {
  const loginUrl = `${BRAND.website}/login`
  const jobLine = data.jobTitle
    ? `<p style="color: ${BRAND.textDark}; line-height: 1.6;">We have posted your requirement <strong>${esc(data.jobTitle)}</strong> on the portal${data.jobLink ? ` &mdash; <a href="${esc(data.jobLink)}" style="color: ${BRAND.primary}; text-decoration: underline;">view the job</a>` : ''}. Sign in to review it, edit the details and start sourcing candidate profiles.</p>`
    : `<p style="color: ${BRAND.textDark}; line-height: 1.6;">Sign in to check the requirement and source candidate profiles.</p>`
  const credentialBlock = (label: string, email: string, password: string) => `
    <div style="background: #eff2fb; border-radius: 8px; padding: 16px; margin: 12px 0;">
      <h3 style="color: ${BRAND.primary}; margin: 0 0 8px; font-size: 15px;">${esc(label)}</h3>
      <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
        <tr><td style="padding: 4px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${esc(email)}</td></tr>
        <tr><td style="padding: 4px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${esc(password)}</td></tr>
      </table>
    </div>`
  const recruiterBlock = data.recruiterEmail && data.recruiterPassword
    ? credentialBlock('Recruiter Login', data.recruiterEmail, data.recruiterPassword)
    : ''
  const customHtml = data.customMessage
    ? `<div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;"><p style="color: ${BRAND.textDark}; line-height: 1.6;">${escParagraphs(data.customMessage)}</p></div>`
    : ''
  const html = wrapper(`
    ${celebrationHeadline(data.contactName || data.companyName)}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Dear ${esc(data.contactName || data.companyName)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;"><strong>${esc(data.companyName)}</strong> has been added to <strong>3 Boxes Jobs</strong> &mdash; India's first AI-powered job portal. Your corporate and recruiter accounts are ready.</p>
      ${credentialBlock('Corporate Login', data.corporateEmail, data.corporatePassword)}
      ${recruiterBlock}
      ${jobLine}
      ${customHtml}
      <p style="color: #d32f2f; font-weight: 600; font-size: 13px;">&#9888; Please change your password after first login for security.</p>
      ${ctaButton('Sign In & Check the Requirement', loginUrl)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('employer'))}
  `)
  return { subject: `${data.companyName} — Your Corporate & Recruiter Access to 3 Boxes Jobs`, html }
}

export interface SourcingCandidateWelcomeData {
  name: string
  email: string
  tempPassword: string
  loginUrl?: string
  customMessage?: string
}

/** Sent when a parsed resume becomes a job-seeker account. */
export function sourcingCandidateWelcome(data: SourcingCandidateWelcomeData): { subject: string; html: string } {
  const loginUrl = data.loginUrl || `${BRAND.website}/login`
  const customHtml = data.customMessage
    ? `<div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;"><p style="color: ${BRAND.textDark}; line-height: 1.6;">${escParagraphs(data.customMessage)}</p></div>`
    : ''
  const html = wrapper(`
    ${header('Welcome to 3 Boxes Jobs!')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Dear ${esc(data.name)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Welcome to <strong>3 Boxes Jobs</strong> &mdash; India's first AI-powered job portal. We received your resume and created your job-seeker account so you never miss an opportunity.</p>
      ${customHtml}
      <div style="background: #eff2fb; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Credentials</h3>
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${esc(data.email)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${esc(data.tempPassword)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${esc(loginUrl)}" style="color: ${BRAND.primary};">${esc(loginUrl).replace('https://', '')}</a></td></tr>
        </table>
        <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">&#9888; Please change your password after first login for security.</p>
      </div>
      <h3 style="color: ${BRAND.primary};">What you can do next:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li><strong>More Job Options</strong> &mdash; Log in for personalised job recommendations matching your skills</li>
        <li><strong>AI Resume Builder</strong> &mdash; Polish your resume into an ATS-optimised profile</li>
        <li><strong>Job Alerts</strong> &mdash; Get notified the moment a matching job is posted</li>
        <li><strong>AI Mock Interviews</strong> &mdash; Practise before the real interview</li>
      </ul>
      ${ctaButton('Log In for More Job Options', loginUrl)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject: 'Welcome to 3 Boxes Jobs — Log In for More Job Options', html }
}

// ─── Activity & Administrative Templates ─────────────────────────

export interface NewApplicationData {
  candidateName: string
  jobTitle: string
  companyName: string
  matchScore?: number
  applicationLink: string
}

export interface AnnouncementData {
  name: string
  title: string
  message: string
  link?: string
  linkLabel?: string
  /** Recipient's portal; drives the "manage preferences" link (defaults to candidate). */
  portal?: 'candidate' | 'employer' | 'recruiter'
}

export interface NewRegistrationData {
  name: string
  email: string
  role: string
  profileLink: string
}

export interface NewJobPostedData {
  jobTitle: string
  companyName: string
  postedBy: string
  jobLink: string
}

export interface CompanyVerificationData {
  contactName: string
  companyName: string
  approved: boolean
  note?: string
  portalUrl: string
}

export function newApplication(data: NewApplicationData): { subject: string; html: string } {
  const subject = `New Application: ${data.candidateName} for ${data.jobTitle}`
  const html = wrapper(`
    ${header('New Job Application')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hello ${esc(data.companyName)} team,</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;"><strong>${esc(data.candidateName)}</strong> has applied for <strong>${esc(data.jobTitle)}</strong>.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
        <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">AI match score</p>
        <p style="margin: 4px 0 0; color: ${BRAND.primary}; font-weight: 700; font-size: 20px;">${Number.isFinite(data.matchScore) ? `${data.matchScore}%` : 'Being calculated'}</p>
      </div>
      <p style="color: ${BRAND.textMuted}; line-height: 1.6; font-size: 14px;">Review the profile and update the application status to keep the candidate informed.</p>
      ${ctaButton('Review Application', data.applicationLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('employer'))}
  `)
  return { subject, html }
}

export function announcement(data: AnnouncementData): { subject: string; html: string } {
  const html = wrapper(`
    ${header('Announcement')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">${esc(data.title)}</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Hello ${esc(data.name)},</p>
      ${escParagraphs(data.message)}
      ${data.link ? ctaButton(esc(data.linkLabel || 'Open'), data.link) : ''}
      ${supportLine()}
    `)}
    ${footer(preferencesLink(data.portal || 'candidate'))}
  `)
  return { subject: data.title, html }
}

export function newRegistration(data: NewRegistrationData): { subject: string; html: string } {
  const subject = `New Registration: ${data.name} (${data.role})`
  const html = wrapper(`
    ${header('New User Registration')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">A new user just joined</h2>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Name</td><td style="font-weight: 600;">${esc(data.name)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Email</td><td style="font-weight: 600;">${esc(data.email)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Registered as</td><td style="font-weight: 600;">${esc(data.role)}</td></tr>
        </table>
      </div>
      ${ctaButton('View User', data.profileLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('admin'))}
  `)
  return { subject, html }
}

export function newJobPosted(data: NewJobPostedData): { subject: string; html: string } {
  const subject = `New Job Posted: ${data.jobTitle} at ${data.companyName}`
  const html = wrapper(`
    ${header('New Job Posting')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">A new job is live on the portal</h2>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Job title</td><td style="font-weight: 600;">${esc(data.jobTitle)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Company</td><td style="font-weight: 600;">${esc(data.companyName)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Posted by</td><td style="font-weight: 600;">${esc(data.postedBy)}</td></tr>
        </table>
      </div>
      ${ctaButton('Review Job', data.jobLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('admin'))}
  `)
  return { subject, html }
}

export function companyVerification(data: CompanyVerificationData): { subject: string; html: string } {
  const subject = data.approved
    ? `Company Verified: ${data.companyName} on 3 Boxes Jobs`
    : `Company Verification Needs Attention: ${data.companyName}`
  const html = wrapper(`
    ${header(data.approved ? 'Company Verified' : 'Verification Update')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hello ${esc(data.contactName)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">${data.approved
        ? `Good news! <strong>${esc(data.companyName)}</strong> is now a <strong>verified company</strong> on 3 Boxes Jobs. A verified badge is shown next to your jobs and company profile.`
        : `We could not verify <strong>${esc(data.companyName)}</strong> yet. ${data.note ? esc(data.note) : 'Please check the company details in your profile (legal name, website and documents) and submit again.'}`}</p>
      ${ctaButton(data.approved ? 'Go to Your Portal' : 'Update Company Profile', data.portalUrl)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('employer'))}
  `)
  return { subject, html }
}

export interface GenericAlertData {
  name: string
  title: string
  message: string
  link?: string
  linkLabel?: string
  /** Recipient's portal; drives the "manage preferences" link (defaults to candidate). */
  portal?: 'candidate' | 'employer' | 'recruiter'
}

/** Alert for events without a dedicated template (interview cancelled, offer withdrawn, …). */
export function genericAlert(data: GenericAlertData): { subject: string; html: string } {
  const html = wrapper(`
    ${header('Account Alert')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">${esc(data.title)}</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Hello ${esc(data.name)},</p>
      ${escParagraphs(data.message)}
      ${data.link ? ctaButton(esc(data.linkLabel || 'View Details'), data.link) : ''}
      ${supportLine()}
    `)}
    ${footer(preferencesLink(data.portal || 'candidate'))}
  `)
  return { subject: data.title, html }
}

// ─── Template Registry ────────────────────────────────────────────

export type TemplateName =
  | 'applicationReceived'
  | 'applicationStatusUpdate'
  | 'interviewScheduled'
  | 'interviewReminder'
  | 'offerLetter'
  | 'jobAlert'
  | 'welcomeCandidate'
  | 'welcomeRecruiter'
  | 'welcomeCompany'
  | 'welcomeCard'
  | 'passwordReset'
  | 'emailVerification'
  | 'referralInvite'
  | 'onboardingInvite'
  | 'sourcingCompanyInvite'
  | 'sourcingCandidateWelcome'
  | 'newApplication'
  | 'announcement'
  | 'newRegistration'
  | 'newJobPosted'
  | 'companyVerification'
  | 'genericAlert'

/**
 * Map template names to their render functions.
 * Used by sendTemplateEmail to dynamically invoke a template.
 */
export const templateRegistry: Record<TemplateName, (data: any) => { subject: string; html: string }> = {
  applicationReceived,
  applicationStatusUpdate,
  interviewScheduled,
  interviewReminder,
  offerLetter,
  jobAlert,
  welcomeCandidate,
  welcomeRecruiter,
  welcomeCompany,
  welcomeCard,
  passwordReset,
  emailVerification,
  referralInvite,
  onboardingInvite,
  sourcingCompanyInvite,
  sourcingCandidateWelcome,
  newApplication,
  announcement,
  newRegistration,
  newJobPosted,
  companyVerification,
  genericAlert,
}
