/**
 * Conversion + email service for the admin Data Sourcing module.
 *
 * A sourced lead is converted into real portal records by an admin:
 *  - a job lead becomes a corporate user, a recruiter user (both with a
 *    temporary password) and an ACTIVE job for the company;
 *  - a resume lead becomes a job-seeker user with the facts read from the
 *    resume.
 *
 * Temporary passwords are generated at conversion and returned once so the
 * admin can share them manually when e-mail delivery is not configured. When
 * an invite e-mail is sent afterwards, the passwords are rotated and only the
 * fresh ones work — the e-mail is then the single source of the credentials.
 */

import { randomInt } from 'node:crypto'
import { db } from '@/lib/db'
import { withSourcedLeadTable } from '@/lib/db-selfheal'
import { dbAdapter } from '@/lib/db-adapter'
import { hashPassword } from '@/lib/auth'
import { sendTemplateEmail, isEmailConfigured, getDeliveryConfig, type SendEmailResult } from '@/lib/email/sender'
import type { SourcingCompanyInviteData, SourcingCandidateWelcomeData } from '@/lib/email/templates'

/** Branded sender for the Resend path only (SMTP sends from its own mailbox — see sendSourcingEmail). */
export const SOURCING_FROM = '3 Boxes HRMS <no-reply@3boxeshrms.com>'

export const LOGIN_URL = 'https://3boxesjobs.com/login'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** A strong temporary password; the recipient must replace it at first login. */
export function generateTempPassword(length = 12): string {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const lower = 'abcdefghijklmnopqrstuvwxyz'
  const digits = '0123456789'
  const special = '!@#$%&*'
  const all = upper + lower + digits + special
  const parts = [
    upper[randomInt(upper.length)],
    lower[randomInt(lower.length)],
    digits[randomInt(digits.length)],
    special[randomInt(special.length)],
  ]
  while (parts.length < length) parts.push(all[randomInt(all.length)])
  for (let i = parts.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[parts[i], parts[j]] = [parts[j], parts[i]]
  }
  return parts.join('')
}

export function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && EMAIL_RE.test(value.trim())
}

const clean = (value: unknown, max = 500): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

/**
 * Sends a sourcing e-mail. The branded no-reply@3boxeshrms.com identity is only
 * used with Resend (domains must be verified there). When the site's own SMTP
 * account delivers the mail, it must send from its own mailbox — SMTP servers
 * reject other senders with "550 Sender verification failed" — so the configured
 * SMTP From address is used instead.
 */
export async function sendSourcingEmail(
  to: string,
  templateName: 'sourcingCompanyInvite' | 'sourcingCandidateWelcome',
  data: SourcingCompanyInviteData | SourcingCandidateWelcomeData
): Promise<SendEmailResult> {
  const payload = data as unknown as Record<string, unknown>
  const delivery = await getDeliveryConfig()
  if (delivery.provider === 'smtp') {
    return sendTemplateEmail({ to, templateName, data: payload, from: delivery.from, delivery })
  }
  const first = await sendTemplateEmail({ to, templateName, data: payload, from: SOURCING_FROM, delivery })
  if (first.success || first.notConfigured || first.provider !== 'resend') return first
  return sendTemplateEmail({ to, templateName, data: payload, delivery })
}

// ─── Job-lead conversion ──────────────────────────────────────────

export interface ConvertedAccount {
  userId: string
  email: string
  name: string
  role: string
  tempPassword: string
  existing?: boolean
}

export interface JobConversionResult {
  corporate: ConvertedAccount
  recruiter: ConvertedAccount | null
  jobId: string
  jobTitle: string
  recruiterEmailNote?: string
}

/**
 * Turns a pending job lead into a corporate account, a recruiter account and
 * an ACTIVE job. The recruiter account is for the same contact person; when
 * no separate recruiter address exists, one is derived from the contact
 * address (`name.recruiter@domain`).
 */
export async function convertJobLead(leadId: string): Promise<{ ok: true; result: JobConversionResult } | { ok: false; error: string; status: number }> {
  const lead = await withSourcedLeadTable(() => db.sourcedLead.findUnique({ where: { id: leadId } }))
  if (!lead) return { ok: false, error: 'Lead not found', status: 404 }
  if (lead.kind !== 'job') return { ok: false, error: 'This lead is not a job lead', status: 400 }
  if (lead.status !== 'pending') return { ok: false, error: `This lead is already ${lead.status}`, status: 409 }

  const companyName = clean(lead.companyName)
  const contactEmail = clean(lead.contactEmail).toLowerCase()
  const jobRoles = clean(lead.jobRoles)
  if (!companyName) return { ok: false, error: 'The company name is missing — fill it in before converting', status: 400 }
  if (!isValidEmail(contactEmail)) return { ok: false, error: 'A valid contact e-mail is required to create the accounts', status: 400 }
  if (!jobRoles) return { ok: false, error: 'The role/designation is missing — fill it in before converting', status: 400 }

  // Corporate account — reuse an existing corporate user when the address is taken.
  let corporateUser: { id: string; name: string; email: string; corporateProfileId: string | null }
  let corporateAccount: ConvertedAccount
  const existing = await dbAdapter.getUserByEmail(contactEmail, true)
  const corporatePassword = generateTempPassword()
  if (existing && !existing.error) {
    if (existing.role !== 'CORPORATE') {
      return { ok: false, error: `${contactEmail} is already registered as ${existing.role} — use a different contact e-mail`, status: 409 }
    }
    corporateUser = {
      id: existing.id,
      name: existing.name,
      email: existing.email,
      corporateProfileId: existing.corporateProfile?.id ?? null,
    }
    corporateAccount = { userId: existing.id, email: existing.email, name: existing.name, role: 'CORPORATE', tempPassword: corporatePassword, existing: true }
  } else {
    const contactPerson = clean(lead.contactPerson)
    const created = await dbAdapter.createUser({
      email: contactEmail,
      password: corporatePassword,
      name: contactPerson || companyName,
      role: 'CORPORATE',
      phone: clean(lead.contactPhone, 40) || undefined,
      location: clean(lead.location, 200) || undefined,
      companyName,
      mustChangePassword: true,
    })
    if (created.error) return { ok: false, error: created.error, status: created.status || 500 }
    let corporateProfileId: string | null = created.user.corporateProfile?.id ?? null
    // Keep the scraped contact details on the company profile as well.
    if (corporateProfileId) {
      await db.corporateProfile.update({
        where: { id: corporateProfileId },
        data: { contactEmail, contactPhone: clean(lead.contactPhone, 40) || null },
      }).catch(() => { /* profile fields are best effort */ })
    }
    if (!corporateProfileId) {
      const refreshed = await db.user.findUnique({ where: { id: created.user.id }, include: { corporateProfile: true } })
      corporateProfileId = refreshed?.corporateProfile?.id ?? null
    }
    corporateUser = { id: created.user.id, name: created.user.name, email: created.user.email, corporateProfileId }
    corporateAccount = { userId: created.user.id, email: created.user.email, name: created.user.name, role: 'CORPORATE', tempPassword: corporatePassword }
  }

  // Recruiter account for the same contact person.
  let recruiterAccount: ConvertedAccount | null = null
  let recruiterEmailNote: string | undefined
  const recruiterEmail = deriveRecruiterEmail(contactEmail)
  const recruiterExisting = await dbAdapter.getUserByEmail(recruiterEmail, true)
  const recruiterPassword = generateTempPassword()
  if (recruiterExisting && !recruiterExisting.error && recruiterExisting.role === 'RECRUITER') {
    recruiterAccount = { userId: recruiterExisting.id, email: recruiterExisting.email, name: recruiterExisting.name, role: 'RECRUITER', tempPassword: recruiterPassword, existing: true }
  } else {
    const contactPerson = clean(lead.contactPerson)
    const createdRecruiter = await dbAdapter.createUser({
      email: recruiterEmail,
      password: recruiterPassword,
      name: contactPerson ? `${contactPerson} (Recruiter)` : `${companyName} Recruiter`,
      role: 'RECRUITER',
      specialization: jobRoles.split(',')[0]?.trim().slice(0, 200) || undefined,
      mustChangePassword: true,
    })
    if (createdRecruiter.error) {
      recruiterEmailNote = `Recruiter account could not be created (${createdRecruiter.error}) — the corporate account works on its own`
    } else {
      recruiterEmailNote = `Recruiter login created with the derived address ${recruiterEmail}`
      if (corporateUser.corporateProfileId) {
        await db.recruiterProfile.update({
          where: { userId: createdRecruiter.user.id },
          data: { corporateId: corporateUser.corporateProfileId },
        }).catch(() => { /* linking is best effort */ })
      }
      recruiterAccount = { userId: createdRecruiter.user.id, email: createdRecruiter.user.email, name: createdRecruiter.user.name, role: 'RECRUITER', tempPassword: recruiterPassword }
    }
  }

  // The job itself — live immediately: the super admin converts the lead, so it
  // bypasses the approval queue that employer-posted jobs go through.
  const jobTitle = jobRoles.split(',')[0]?.trim() || 'Sourced Requirement'
  const jobResult = corporateUser.corporateProfileId
    ? await dbAdapter.createJob({
        corporateId: corporateUser.corporateProfileId,
        // The recruiter account created for the contact is the poster, so it
        // shows up under their "My Jobs" and on the company's "Company Jobs".
        postedById: recruiterAccount?.userId,
        title: jobTitle.slice(0, 200),
        description: clean(lead.jobDescription, 8000) || clean(lead.rawText, 8000) || `Requirement sourced for ${companyName}.`,
        experienceMin: lead.experienceMin ?? undefined,
        experienceMax: lead.experienceMax ?? undefined,
        location: clean(lead.location, 200) || undefined,
        autoApprove: true,
      })
    : null
  const jobId = jobResult?.job?.id ?? ''
  if (jobId) {
    // The adapter does not take contact details — set them directly on the job.
    await db.job.update({
      where: { id: jobId },
      data: { contactEmail, contactPhone: clean(lead.contactPhone, 40) || null },
    }).catch(() => { /* contact details are best effort */ })
  }
  if (!jobId) recruiterEmailNote = recruiterEmailNote ? `${recruiterEmailNote}; the job could not be created (no corporate profile)` : 'The job could not be created — create it manually from the corporate account'

  await withSourcedLeadTable(() => db.sourcedLead.update({
    where: { id: leadId },
    data: {
      status: 'converted',
      statusNote: recruiterEmailNote ?? null,
      corporateUserId: corporateUser.id,
      recruiterUserId: recruiterAccount?.userId ?? null,
      jobId: jobId || null,
    },
  }))

  return {
    ok: true,
    result: {
      corporate: corporateAccount,
      recruiter: recruiterAccount,
      jobId,
      jobTitle,
      recruiterEmailNote,
    },
  }
}

/** `john@acme.com` → `john.recruiter@acme.com`. */
function deriveRecruiterEmail(email: string): string {
  const [local, domain] = email.split('@')
  return `${local}.recruiter@${domain}`
}

// ─── Resume-lead conversion ───────────────────────────────────────

export interface ResumeConversionResult {
  candidate: ConvertedAccount
  resumeStored: boolean
}

/** Turns a pending resume lead into a job-seeker account (+ stored resume). */
export async function convertResumeLead(leadId: string): Promise<{ ok: true; result: ResumeConversionResult } | { ok: false; error: string; status: number }> {
  const lead = await withSourcedLeadTable(() => db.sourcedLead.findUnique({ where: { id: leadId } }))
  if (!lead) return { ok: false, error: 'Lead not found', status: 404 }
  if (lead.kind !== 'resume') return { ok: false, error: 'This lead is not a resume lead', status: 400 }
  if (lead.status !== 'pending') return { ok: false, error: `This lead is already ${lead.status}`, status: 409 }

  const email = clean(lead.contactEmail).toLowerCase()
  if (!isValidEmail(email)) return { ok: false, error: 'A valid candidate e-mail is required to create the account', status: 400 }
  const parsed = safeParseJson(lead.scrapeData) as Record<string, unknown> | null
  const candidateName = clean(lead.candidateName) || clean(parsed?.name) || email.split('@')[0]

  const tempPassword = generateTempPassword()
  const existing = await dbAdapter.getUserByEmail(email)
  if (existing && !existing.error) {
    return { ok: false, error: `${email} already has a portal account (${existing.role}) — no duplicate was created`, status: 409 }
  }

  const created = await dbAdapter.createUser({
    email,
    password: tempPassword,
    name: candidateName,
    role: 'JOB_SEEKER',
    phone: clean(lead.contactPhone, 40) || undefined,
    location: clean(lead.location, 200) || undefined,
    bio: clean(parsed?.summary, 1000) || undefined,
    mustChangePassword: true,
    jobSeekerProfile: {
      headline: clean(parsed?.title, 200) || undefined,
      currentRole: clean(parsed?.title, 200) || undefined,
      currentCompany: clean(parsed?.company, 200) || undefined,
      education: clean(parsed?.education, 500) || undefined,
      skills: clean(parsed?.skills, 2000) || undefined,
      linkedInUrl: clean(parsed?.linkedIn, 500) || undefined,
      experienceYears: Number.isFinite(Number(parsed?.experienceYears)) ? Math.min(Math.max(Number(parsed?.experienceYears), 0), 60) : 0,
    },
  })
  if (created.error) return { ok: false, error: created.error, status: created.status || 500 }

  // Keep the resume itself on the candidate's profile when the text survived.
  let resumeStored = false
  if (lead.rawText && lead.rawText.length > 40) {
    try {
      await db.resume.create({
        data: {
          userId: created.user.id,
          title: clean(parsed?.source, 200) || 'Uploaded resume',
          summary: clean(parsed?.summary, 1000) || null,
          skills: JSON.stringify({ raw: clean(parsed?.skills, 2000) || '' }),
          experience: JSON.stringify({ years: Number(parsed?.experienceYears) || 0 }),
          education: JSON.stringify({ text: clean(parsed?.education, 500) || '' }),
          fileName: clean(parsed?.source, 300) || null,
          fileType: lead.sourcePlatform === 'resume' ? 'resume' : null,
          rawText: lead.rawText.slice(0, 100_000),
          parsedData: lead.scrapeData,
          uploadSource: true,
        },
      })
      resumeStored = true
    } catch (err: unknown) {
      console.error('[sourcing] Could not store the resume file record:', err)
    }
  }

  await withSourcedLeadTable(() => db.sourcedLead.update({
    where: { id: leadId },
    data: {
      status: 'converted',
      candidateUserId: created.user.id,
    },
  }))

  return {
    ok: true,
    result: {
      candidate: { userId: created.user.id, email, name: created.user.name, role: 'JOB_SEEKER', tempPassword },
      resumeStored,
    },
  }
}

// ─── Invite e-mails ───────────────────────────────────────────────

export interface EmailOutcome {
  success: boolean
  notConfigured?: boolean
  error?: string
  provider?: string
  /** True when the mail went out through the Resend fallback because SMTP was unreachable. */
  viaFallback?: boolean
  /** Fresh credentials — set only when the e-mail went out (passwords rotate on every send). */
  credentials?: Array<{ label: string; email: string; tempPassword: string }>
}

/**
 * Sends the company/recruiter invite for a converted job lead. Every send
 * rotates the temporary passwords so exactly one active credential set exists.
 */
export async function sendCompanyInviteEmail(leadId: string, customMessage?: string): Promise<EmailOutcome> {
  const lead = await withSourcedLeadTable(() => db.sourcedLead.findUnique({ where: { id: leadId } }))
  if (!lead) return { success: false, error: 'Lead not found' }
  if (!lead.corporateUserId) return { success: false, error: 'Convert the lead into accounts before sending the invite' }
  if (!(await isEmailConfigured())) {
    return { success: false, notConfigured: true, error: 'E-mail delivery is not configured — set up SMTP or a Resend key first (see Email & SMTP settings)' }
  }

  const corporate = await db.user.findUnique({ where: { id: lead.corporateUserId }, include: { corporateProfile: true } })
  if (!corporate) return { success: false, error: 'The corporate account no longer exists' }

  const recruiter = lead.recruiterUserId ? await db.user.findUnique({ where: { id: lead.recruiterUserId } }) : null
  const corporatePassword = generateTempPassword()
  const recruiterPassword = recruiter ? generateTempPassword() : null

  let jobLink: string | undefined
  let jobTitle: string | undefined
  if (lead.jobId) {
    const job = await db.job.findUnique({ where: { id: lead.jobId }, select: { title: true } }).catch(() => null)
    if (job) {
      jobTitle = job.title
      jobLink = `https://3boxesjobs.com/jobs/${lead.jobId}`
    }
  }

  const result = await sendSourcingEmail(corporate.email, 'sourcingCompanyInvite', {
    contactName: clean(lead.contactPerson) || corporate.name,
    companyName: corporate.corporateProfile?.companyName || clean(lead.companyName) || corporate.name,
    corporateEmail: corporate.email,
    corporatePassword,
    recruiterEmail: recruiter?.email,
    recruiterPassword: recruiterPassword ?? undefined,
    jobTitle,
    jobLink,
    customMessage: customMessage,
  } satisfies SourcingCompanyInviteData)

  if (!result.success) return { success: false, error: result.error, provider: result.provider, viaFallback: result.viaFallback }

  const credentials = [{ label: 'Corporate', email: corporate.email, tempPassword: corporatePassword }]
  await db.user.update({
    where: { id: corporate.id },
    data: { password: await hashPassword(corporatePassword), mustChangePassword: true, invitationSent: true, invitedAt: new Date() },
  })
  if (recruiter && recruiterPassword) {
    await db.user.update({
      where: { id: recruiter.id },
      data: { password: await hashPassword(recruiterPassword), mustChangePassword: true, invitationSent: true, invitedAt: new Date() },
    })
    credentials.push({ label: 'Recruiter', email: recruiter.email, tempPassword: recruiterPassword })
  }
  await withSourcedLeadTable(() => db.sourcedLead.update({
    where: { id: leadId },
    data: { emailSent: true, emailSentAt: new Date() },
  }))
  return { success: true, provider: result.provider, viaFallback: result.viaFallback, credentials }
}

/** Sends the welcome e-mail for a converted resume lead (rotates the password). */
export async function sendCandidateWelcomeEmail(leadId: string, customMessage?: string): Promise<EmailOutcome> {
  const lead = await withSourcedLeadTable(() => db.sourcedLead.findUnique({ where: { id: leadId } }))
  if (!lead) return { success: false, error: 'Lead not found' }
  if (!lead.candidateUserId) return { success: false, error: 'Create the candidate account before sending the welcome e-mail' }
  if (!(await isEmailConfigured())) {
    return { success: false, notConfigured: true, error: 'E-mail delivery is not configured — set up SMTP or a Resend key first (see Email & SMTP settings)' }
  }

  const candidate = await db.user.findUnique({ where: { id: lead.candidateUserId } })
  if (!candidate) return { success: false, error: 'The candidate account no longer exists' }

  const tempPassword = generateTempPassword()
  const result = await sendSourcingEmail(candidate.email, 'sourcingCandidateWelcome', {
    name: candidate.name,
    email: candidate.email,
    tempPassword,
    loginUrl: LOGIN_URL,
    customMessage,
  } satisfies SourcingCandidateWelcomeData)

  if (!result.success) return { success: false, error: result.error, provider: result.provider, viaFallback: result.viaFallback }

  await db.user.update({
    where: { id: candidate.id },
    data: { password: await hashPassword(tempPassword), mustChangePassword: true, invitationSent: true, invitedAt: new Date() },
  })
  await withSourcedLeadTable(() => db.sourcedLead.update({
    where: { id: leadId },
    data: { emailSent: true, emailSentAt: new Date() },
  }))
  return { success: true, provider: result.provider, credentials: [{ label: 'Job Seeker', email: candidate.email, tempPassword }] }
}

function safeParseJson(value: string | null | undefined): unknown {
  if (!value) return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}
