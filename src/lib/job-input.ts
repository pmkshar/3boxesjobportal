/**
 * Job write rules shared by /api/jobs and /api/jobs/[id].
 *
 * Clients may only set the fields below — never the owner (`corporateId`), the id or AI fields.
 * Server-side only.
 */

import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { forbidden, type AuthUser } from '@/lib/auth-helpers'

/** Values of the JobStatus enum (prisma/schema.prisma). */
export const JOB_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED'] as const

const JOB_TYPES = ['full-time', 'part-time', 'contract', 'remote', 'hybrid', 'internship']
const TEXT_LIMITS = {
  title: 200,
  description: 50000,
  requirements: 20000,
  responsibilities: 20000,
  location: 200,
  skills: 2000,
  benefits: 5000,
  salaryCurrency: 10,
  contactEmail: 254,
  contactPhone: 40,
  applyUrl: 2000,
} as const

function text(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined
}

function integer(value: unknown, min: number, max: number): number | undefined | null {
  if (value === undefined || value === null || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, Math.round(number))) : undefined
}

/**
 * The job fields a client may send, or a ready-made 400 response when one of them is invalid.
 * `undefined` means "leave unchanged" (used by PUT), `null` means "clear".
 */
export function readJobFields(body: Record<string, unknown>): { data: Record<string, unknown> } | { response: NextResponse } {
  const data: Record<string, unknown> = {}

  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    if (body[field] !== undefined) {
      if (body[field] !== null && typeof body[field] !== 'string') {
        return { response: NextResponse.json({ error: `${field} must be text` }, { status: 400 }) }
      }
      data[field] = body[field] === null ? null : text(body[field], max)
    }
  }

  for (const [field, min, max] of [['salaryMin', 0, 100000000], ['salaryMax', 0, 100000000], ['experienceMin', 0, 60], ['experienceMax', 0, 60], ['openings', 1, 10000]] as const) {
    if (body[field] !== undefined) {
      const value = integer(body[field], min, max)
      if (value === undefined) return { response: NextResponse.json({ error: `${field} must be a number` }, { status: 400 }) }
      data[field] = value
    }
  }

  if (body.jobType !== undefined) {
    const jobType = String(body.jobType).trim().toLowerCase()
    if (!JOB_TYPES.includes(jobType)) {
      return { response: NextResponse.json({ error: `jobType must be one of: ${JOB_TYPES.join(', ')}` }, { status: 400 }) }
    }
    data.jobType = jobType
  }
  if (body.isRemote !== undefined) {
    if (typeof body.isRemote !== 'boolean') return { response: NextResponse.json({ error: 'isRemote must be true or false' }, { status: 400 }) }
    data.isRemote = body.isRemote
  }
  if (body.status !== undefined) {
    const status = String(body.status).trim().toUpperCase()
    if (!(JOB_STATUSES as readonly string[]).includes(status)) {
      return { response: NextResponse.json({ error: `status must be one of: ${JOB_STATUSES.join(', ')}` }, { status: 400 }) }
    }
    data.status = status
  }
  if (body.closingDate !== undefined) {
    if (body.closingDate === null || body.closingDate === '') {
      data.closingDate = null
    } else {
      const date = new Date(String(body.closingDate))
      if (Number.isNaN(date.getTime())) return { response: NextResponse.json({ error: 'closingDate must be a valid date' }, { status: 400 }) }
      data.closingDate = date
    }
  }

  return { data }
}

/**
 * The company profile a new job belongs to: an employer's own profile (the body value is
 * only double-checked), or the profile named in the body for other hiring roles.
 */
export async function resolveCompanyForNewJob(
  auth: AuthUser,
  requestedCorporateId: unknown
): Promise<{ corporateId: string } | { response: NextResponse }> {
  if (auth.role === 'CORPORATE') {
    const profile = await db.corporateProfile.findUnique({ where: { userId: auth.userId }, select: { id: true } })
    if (!profile) {
      return { response: NextResponse.json({ error: 'Complete your company profile before posting a job' }, { status: 400 }) }
    }
    const requested = typeof requestedCorporateId === 'string' ? requestedCorporateId.trim() : ''
    if (requested && requested !== profile.id) {
      return { response: forbidden('You can only post jobs for your own company') }
    }
    return { corporateId: profile.id }
  }

  const corporateId = typeof requestedCorporateId === 'string' ? requestedCorporateId.trim() : ''
  if (!corporateId) return { response: NextResponse.json({ error: 'corporateId is required' }, { status: 400 }) }
  const company = await db.corporateProfile.findUnique({ where: { id: corporateId }, select: { id: true } })
  if (!company) return { response: NextResponse.json({ error: 'Company not found' }, { status: 404 }) }
  return { corporateId }
}

/** Employers may only change or delete jobs of their own company. */
export async function canManageJob(auth: AuthUser, jobId: string): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  if (auth.role !== 'CORPORATE') return { ok: true }
  const job = await db.job.findUnique({ where: { id: jobId }, select: { id: true, corporate: { select: { userId: true } } } })
  if (!job) return { ok: false, response: NextResponse.json({ error: 'Job not found' }, { status: 404 }) }
  if (job.corporate.userId !== auth.userId) return { ok: false, response: forbidden('You can only manage your own company jobs') }
  return { ok: true }
}
