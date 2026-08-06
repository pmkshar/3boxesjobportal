/**
 * Email Template System — 3 Boxes Jobs
 *
 * Professional, responsive HTML email templates with 3 Boxes Jobs branding.
 * Green theme (#014217), responsive, with logo placeholder and footer.
 */

// ─── Brand Constants ──────────────────────────────────────────────

const BRAND = {
  name: '3 Boxes Jobs',
  tagline: 'India\'s First AI-Powered Job Portal',
  primary: '#014217',
  primaryLight: '#066722',
  accent: '#f26405',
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
    ? `<p style="margin: 4px 0;"><a href="${unsubscribeLink}" style="color: ${BRAND.primary}; text-decoration: underline;">Unsubscribe</a> &middot; <a href="${BRAND.website}/notification-preferences" style="color: ${BRAND.primary}; text-decoration: underline;">Manage preferences</a></p>`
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
    <a href="${url}" style="background: ${BRAND.accent}; color: ${BRAND.white}; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">${text}</a>
  </div>`
}

function contentCard(innerHtml: string): string {
  return `<div class="content-card" style="background: ${BRAND.white}; border-radius: 12px; padding: 32px; box-shadow: 0 2px 12px rgba(0,0,0,0.08);">
    ${innerHtml}
  </div>`
}

function supportLine(): string {
  return `<p style="color: ${BRAND.textMuted}; font-size: 14px; border-top: 1px solid ${BRAND.borderLight}; padding-top: 16px;">If you have any questions, reply to this email or reach us at <a href="mailto:${BRAND.supportEmail}" style="color: ${BRAND.primary};">${BRAND.supportEmail}</a></p>`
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
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${data.candidateName},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Your application for <strong>${data.jobTitle}</strong> at <strong>${data.companyName}</strong> has been received successfully.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
        <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Application ID</p>
        <p style="margin: 4px 0 0; color: ${BRAND.textDark}; font-weight: 600; font-size: 14px;">${data.applicationId}</p>
      </div>
      <h3 style="color: ${BRAND.primary};">What happens next?</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li>Your application will be reviewed by the hiring team</li>
        <li>AI-powered skill matching is being performed on your profile</li>
        <li>You'll receive updates as your application progresses</li>
      </ul>
      ${ctaButton('Track Your Application', `${BRAND.website}/dashboard/applications`)}
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=applicationReceived`)}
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
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${data.candidateName},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Your application for <strong>${data.jobTitle}</strong> at <strong>${data.companyName}</strong> has been updated.</p>
      <div style="background: ${isPositive ? '#e8f5e9' : '#fff3e0'}; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
        <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Status</p>
        <p style="margin: 4px 0 0; color: ${isPositive ? BRAND.primary : BRAND.accent}; font-weight: 700; font-size: 18px;">${statusEmoji} ${newStatusLabel}</p>
      </div>
      ${data.previousStatus ? `<p style="color: ${BRAND.textMuted}; font-size: 14px;">Previous status: ${statusLabels[data.previousStatus] || data.previousStatus}</p>` : ''}
      ${ctaButton('View Application Details', data.applicationLink)}
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=applicationStatusUpdate`)}
  `)
  return { subject, html }
}

export function interviewScheduled(data: InterviewScheduledData): { subject: string; html: string } {
  const subject = `Interview Scheduled: ${data.jobTitle} at ${data.companyName}`
  const html = wrapper(`
    ${header('Interview Invitation')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${data.candidateName},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Great news! You've been invited to an interview for <strong>${data.jobTitle}</strong> at <strong>${data.companyName}</strong>.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 120px;">Date</td><td style="font-weight: 600;">${data.interviewDate}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Time</td><td style="font-weight: 600;">${data.interviewTime}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Type</td><td style="font-weight: 600;">${data.interviewType}</td></tr>
          ${data.interviewerName ? `<tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Interviewer</td><td style="font-weight: 600;">${data.interviewerName}</td></tr>` : ''}
          ${data.durationMinutes ? `<tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Duration</td><td style="font-weight: 600;">${data.durationMinutes} minutes</td></tr>` : ''}
        </table>
      </div>
      ${data.meetingLink ? `
        <div style="background: #e8f5e9; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
          <p style="margin: 0 0 8px; color: ${BRAND.primary}; font-weight: 600;">Join Meeting</p>
          <a href="${data.meetingLink}" style="color: ${BRAND.primary}; word-break: break-all; font-size: 14px;">${data.meetingLink}</a>
        </div>
      ` : ''}
      ${data.location ? `
        <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Venue</p>
          <p style="margin: 4px 0 0; color: ${BRAND.textDark}; font-weight: 600;">${data.location}</p>
        </div>
      ` : ''}
      <h3 style="color: ${BRAND.primary};">Tips for your interview:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li>Test your audio/video setup before the interview</li>
        <li>Review the job description and company research</li>
        <li>Use our <strong>AI Mock Interview</strong> feature to practice</li>
      </ul>
      ${ctaButton('Practice with AI Mock Interview', `${BRAND.website}/ai-interview`)}
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=interviewScheduled`)}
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
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${data.candidateName},</h2>
      <div style="background: ${data.hoursBefore <= 1 ? '#ffebee' : '#fff3e0'}; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
        <p style="margin: 0; color: ${urgencyColor}; font-weight: 700; font-size: 18px;">⏰ ${urgencyText}</p>
      </div>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">This is a reminder for your <strong>${data.jobTitle}</strong> interview at <strong>${data.companyName}</strong>.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 120px;">Date</td><td style="font-weight: 600;">${data.interviewDate}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Time</td><td style="font-weight: 600;">${data.interviewTime}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Type</td><td style="font-weight: 600;">${data.interviewType}</td></tr>
        </table>
      </div>
      ${data.meetingLink ? ctaButton('Join Meeting Now', data.meetingLink) : ''}
      ${data.location ? `
        <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
          <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Venue</p>
          <p style="margin: 4px 0 0; color: ${BRAND.textDark}; font-weight: 600;">${data.location}</p>
        </div>
      ` : ''}
      <p style="color: ${BRAND.textMuted}; font-size: 14px;">Good luck! You've got this. 💪</p>
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=interviewReminder`)}
  `)
  return { subject, html }
}

export function offerLetter(data: OfferLetterData): { subject: string; html: string } {
  const subject = `🎉 Offer Letter — ${data.jobTitle} at ${data.companyName}`
  const html = wrapper(`
    ${header('Congratulations!')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">🎉 Congratulations, ${data.candidateName}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">We're thrilled to inform you that <strong>${data.companyName}</strong> has extended an offer for <strong>${data.jobTitle}</strong>.</p>
      <div style="background: #e8f5e9; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Position</td><td style="font-weight: 600;">${data.jobTitle}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Company</td><td style="font-weight: 600;">${data.companyName}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Compensation</td><td style="font-weight: 600;">${data.salary}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Start Date</td><td style="font-weight: 600;">${data.startDate}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Offer Expires</td><td style="font-weight: 600; color: ${BRAND.accent};">${data.offerExpiryDate}</td></tr>
        </table>
      </div>
      ${ctaButton('Review & Accept Offer', data.offerLink)}
      <p style="color: ${BRAND.textMuted}; font-size: 14px; text-align: center;">Please respond before the offer expiry date.</p>
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=offerLetter`)}
  `)
  return { subject, html }
}

export function jobAlert(data: JobAlertData): { subject: string; html: string } {
  const subject = `🔥 ${data.jobs.length} New Job${data.jobs.length > 1 ? 's' : ''} Matching Your Profile`
  const jobRows = data.jobs.map(job => `
    <tr>
      <td style="padding: 12px 8px; border-bottom: 1px solid ${BRAND.borderLight};">
        <a href="${job.jobLink}" style="color: ${BRAND.primary}; font-weight: 600; text-decoration: none;">${job.title}</a>
        <p style="margin: 4px 0 0; color: ${BRAND.textMuted}; font-size: 13px;">${job.companyName} &middot; ${job.location}${job.salary ? ` &middot; ${job.salary}` : ''}</p>
        ${job.matchScore ? `<p style="margin: 2px 0 0; color: ${BRAND.primary}; font-size: 12px;">Match Score: ${job.matchScore}%</p>` : ''}
      </td>
    </tr>
  `).join('')

  const html = wrapper(`
    ${header('New Job Matches')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${data.candidateName},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">We found <strong>${data.jobs.length}</strong> new job${data.jobs.length > 1 ? 's' : ''} that match your skills and preferences.</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        ${jobRows}
      </table>
      ${ctaButton('View All Matching Jobs', `${BRAND.website}/find-jobs`)}
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=jobAlert`)}
  `)
  return { subject, html }
}

export function welcomeCandidate(data: WelcomeCandidateData): { subject: string; html: string } {
  const subject = 'Welcome to 3 Boxes Jobs — Your AI-Powered Career Journey Begins!'
  const loginUrl = data.loginUrl || BRAND.website
  const credentialsHtml = (data.email && data.tempPassword) ? `
    <div style="background: #e8f5e9; border-radius: 8px; padding: 20px; margin: 16px 0;">
      <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Credentials</h3>
      <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${data.email}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${data.tempPassword}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${loginUrl}" style="color: ${BRAND.primary};">${loginUrl.replace('https://', '')}</a></td></tr>
      </table>
      <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">⚠ Please change your password after first login for security.</p>
    </div>
  ` : ''
  const html = wrapper(`
    ${header('AI-Powered Career Platform')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Welcome aboard, ${data.name}!</h2>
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
    ${footer(`${BRAND.website}/unsubscribe?template=welcomeCandidate`)}
  `)
  return { subject, html }
}

export function welcomeRecruiter(data: WelcomeRecruiterData): { subject: string; html: string } {
  const subject = `Welcome to 3 Boxes Jobs, ${data.name}!`
  const html = wrapper(`
    ${header('AI-Powered Recruitment Platform')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Welcome, ${data.name}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">You're now part of <strong>${data.companyName}</strong>'s recruitment team on <strong>3 Boxes Jobs</strong>. Here's what you can do:</p>
      <h3 style="color: ${BRAND.primary};">Your recruiter toolkit:</h3>
      <ul style="color: ${BRAND.textMuted}; line-height: 1.8;">
        <li><strong>AI Job Matching</strong> &mdash; Get matched candidates ranked by AI skill scores</li>
        <li><strong>Smart Screening</strong> &mdash; AI-powered resume analysis and ranking</li>
        <li><strong>Interview Scheduling</strong> &mdash; Built-in scheduling and AI mock interview tools</li>
        <li><strong>Candidate Outreach</strong> &mdash; Send personalized messages to top candidates</li>
        <li><strong>Analytics Dashboard</strong> &mdash; Track hiring pipeline and performance metrics</li>
      </ul>
      ${ctaButton('Go to Your Dashboard', `${BRAND.website}/dashboard`)}
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=welcomeRecruiter`)}
  `)
  return { subject, html }
}

export function welcomeCompany(data: WelcomeCompanyData): { subject: string; html: string } {
  const subject = `${data.companyName} is Now Onboarded on 3 Boxes Jobs!`
  const loginUrl = data.loginUrl || BRAND.website
  const credentialsHtml = (data.email && data.tempPassword) ? `
    <div style="background: #e8f5e9; border-radius: 8px; padding: 20px; margin: 16px 0;">
      <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Credentials</h3>
      <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${data.email}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${data.tempPassword}</td></tr>
        <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${loginUrl}" style="color: ${BRAND.primary};">${loginUrl.replace('https://', '')}</a></td></tr>
      </table>
      <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">⚠ Please change your password after first login for security.</p>
    </div>
  ` : ''
  const html = wrapper(`
    ${header('AI-Powered Recruitment Platform')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Welcome, ${data.companyName}!</h2>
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
      ${ctaButton('Go to Your Dashboard', `${BRAND.website}/dashboard`)}
      <p style="color: ${BRAND.textMuted}; font-size: 14px; border-top: 1px solid ${BRAND.borderLight}; padding-top: 16px;">Need help? Reach us at <a href="mailto:${BRAND.supportEmail}" style="color: ${BRAND.primary};">${BRAND.supportEmail}</a></p>
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=welcomeCompany`)}
  `)
  return { subject, html }
}

export function passwordReset(data: PasswordResetData): { subject: string; html: string } {
  const subject = 'Reset Your Password — 3 Boxes Jobs'
  const html = wrapper(`
    ${header('Account Security')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${data.name},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">We received a request to reset your password. Click the button below to create a new password.</p>
      ${ctaButton('Reset Password', data.resetLink)}
      <p style="color: ${BRAND.textMuted}; font-size: 14px; text-align: center;">This link expires in <strong>${data.expiryHours} hours</strong>.</p>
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
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hi ${data.name},</h2>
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
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">You've been referred by ${data.referrerName}!</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">${data.referrerName} from <strong>${data.referrerCompany}</strong> thinks you'd be a great fit${data.jobTitle ? ` for <strong>${data.jobTitle}</strong>` : ''}.</p>
      ${data.jobTitle ? `
        <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0; text-align: center;">
          <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">Position</p>
          <p style="margin: 4px 0 0; color: ${BRAND.primary}; font-weight: 600; font-size: 16px;">${data.jobTitle}</p>
        </div>
      ` : ''}
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">3 Boxes Jobs uses AI-powered matching to connect you with the best opportunities. Join now to get started!</p>
      ${ctaButton('Accept Referral & Join', data.referralLink)}
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=referralInvite`)}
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
  const loginUrl = data.loginUrl || BRAND.website
  const isCandidate = data.role === 'candidate'
  const roleLabel = isCandidate ? 'Candidate' : 'Company'
  const subject = `You're Invited! Join 3 Boxes Jobs as a ${roleLabel}`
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
    <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">${data.customMessage}</p>
    </div>
  ` : ''
  const html = wrapper(`
    ${header('You\'re Invited to Join!')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Dear ${data.name},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">You have been invited to join <strong>3 Boxes Jobs</strong> &mdash; India's first AI-powered job portal. We're excited to have you on board!</p>
      ${customMessageHtml}
      <div style="background: #e8f5e9; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <h3 style="color: ${BRAND.primary}; margin-top: 0;">Your Login Credentials</h3>
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Login ID (Email)</td><td style="font-weight: 600;">${data.email}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Temporary Password</td><td style="font-weight: 600; font-family: monospace; letter-spacing: 1px;">${data.tempPassword}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Login URL</td><td style="font-weight: 600;"><a href="${loginUrl}" style="color: ${BRAND.primary};">${loginUrl.replace('https://', '')}</a></td></tr>
        </table>
        <p style="color: #d32f2f; font-weight: 600; margin-top: 12px; font-size: 13px;">⚠ Please change your password after first login for security.</p>
      </div>
      <h3 style="color: ${BRAND.primary};">Portal Features:</h3>
      ${featuresHtml}
      ${ctaButton('Change Password & Get Started', `${loginUrl}/change-password`)}
      ${supportLine()}
    `)}
    ${footer(`${BRAND.website}/unsubscribe?template=onboardingInvite`)}
  `)
  return { subject, html }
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
  | 'passwordReset'
  | 'emailVerification'
  | 'referralInvite'
  | 'onboardingInvite'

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
  passwordReset,
  emailVerification,
  referralInvite,
  onboardingInvite,
}
