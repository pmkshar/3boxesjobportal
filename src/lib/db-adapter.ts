/**
 * Database Adapter
 *
 * Every portal feature reads and writes through this module, and this module only
 * talks to Prisma (see ./db). There is no in-memory or sample fallback: when the
 * database cannot be reached the methods answer with a 503-style error so that the
 * API never presents made-up records as real ones.
 *
 * Conventions
 *   - Methods that return an object use `{ error, status }` for failures.
 *   - Methods that return an array throw a `DatabaseUnavailableError`; the route's
 *     catch turns that into an HTTP 500.
 *   - Password hashes and 2FA secrets never leave this module unless a caller asks
 *     for them explicitly (`includePrivate`).
 */

import { db } from './db'
import { recordAudit } from './audit'
import { sanitizeJobDescription, looksLikeRawHtml } from './text-clean'
import { hashPassword, verifyPasswordSmart } from './auth'
import { COUNTRY_KEYWORDS, DEFAULT_COUNTRY, OTHER_COUNTRY_KEYWORDS } from './geo'
import {
  notifyApplicationStatusChanged,
  notifyApplicationSubmitted,
  notifyJobPosted,
  notifyUserRegistered,
} from './notify'

export class DatabaseUnavailableError extends Error {
  status = 503
  constructor(operation: string, cause?: unknown) {
    super(`Database unavailable during ${operation}`)
    this.name = 'DatabaseUnavailableError'
    if (cause) console.error(`[db-adapter] ${operation} failed:`, String(cause))
  }
}

const UNAVAILABLE = 'Service temporarily unavailable. Please try again in a moment.'

/** Upper bound for unfiltered list queries so one request cannot pull the whole table. */
const MAX_LIST_ROWS = 500

function fail(operation: string, cause: unknown): { error: string; status: 503 } {
  console.error(`[db-adapter] ${operation} failed:`, String(cause))
  return { error: UNAVAILABLE, status: 503 }
}

// ─── Types ──────────────────────────────────────────────────

export interface JobFilters {
  search?: string
  jobType?: string
  categories?: string[]
  location?: string
  /** Country scope: 'IN' | 'KE' scope by country keywords; 'ALL'/absent applies no filter. */
  country?: string
  experienceMin?: string
  isRemote?: string
  skills?: string
  page?: number
  limit?: number
  /** Limit to one company profile (employers managing their own listings). */
  corporateId?: string
  /** Limit to the company owned by this user (token-derived, never from the query). */
  employerUserId?: string
  /** Limit to the listings published by this user (recruiter "My Jobs"). */
  posterUserId?: string
  /** A JobStatus, or `all` to include drafts and closed jobs. Defaults to ACTIVE. */
  status?: string
}

export interface CandidateFilters {
  search?: string
  skills?: string
  location?: string
  experienceMin?: number
  experienceMax?: number
}

export interface NewUserData {
  email: string
  password: string
  name: string
  role: string
  companyName?: string
  industry?: string
  companySize?: string
  specialization?: string
  phone?: string
  location?: string
  bio?: string
  /** The user must choose a new password at the next login (admin-created accounts). */
  mustChangePassword?: boolean
  /** Known profile facts for a new job seeker; anything left out stays empty. */
  jobSeekerProfile?: {
    headline?: string
    currentRole?: string
    currentCompany?: string
    education?: string
    skills?: string
    linkedInUrl?: string
    experienceYears?: number
  }
}


/** Fixes postings stored as raw page HTML (scraped LinkedIn shells): swaps in
 *  readable text and repairs the row once, in the background. */
function healJobDescription(job: any): void {
  const updates: Record<string, string | null> = {}
  const desc: string | undefined = job?.description
  if (desc && looksLikeRawHtml(desc)) {
    const clean = sanitizeJobDescription(desc)
    job.description = clean
      || 'The full description for this role is on the original posting — open it to read the details and apply. (The saved copy was not readable text and has been cleaned up.)'
    updates.description = job.description
  }
  const loc: string | undefined = job?.location
  if (loc && /(?:invisible|pointer-events-none|z-\d|absolute|relative|flex|grid|px-\d|py-\d|opacity-\d|overflow-\w)/i.test(loc)) {
    const cleaned = loc
      .replace(/(?:^|\s)(?:invisible|pointer-events-none|absolute|relative|fixed|hidden|flex|grid|block|inline|z-\d+|[a-z]+-\d+)(?=\s|$)/gi, ' ')
      .replace(/\s+/g, ' ').trim()
    job.location = cleaned || null
    updates.location = cleaned || null
  }
  if (job.id && Object.keys(updates).length > 0) {
    void db.job.update({ where: { id: job.id }, data: updates }).catch(() => { /* next view retries */ })
  }
}

export const PUBLIC_USER_FIELDS = {
  id: true, email: true, name: true, role: true, avatar: true, phone: true, location: true,
} as const

function stripPrivate<T extends Record<string, unknown>>(user: T): T {
  const { password, twoFactorSecret, ...rest } = user as Record<string, unknown>
  return rest as T
}

const USER_WITH_PROFILES = {
  jobSeekerProfile: true,
  corporateProfile: true,
  recruiterProfile: true,
} as const

// ─── Database Adapter ──────────────────────────────────────────

export const dbAdapter = {
  /** True when the database answers a trivial query — used by health checks. */
  async isDbAvailable(): Promise<boolean> {
    try {
      await db.user.count()
      return true
    } catch {
      return false
    }
  },

  // ─── Users ──────────────────────────────────────────

  async getUsers(role?: string, search?: string): Promise<any[]> {
    try {
      const where: any = {}
      if (role) where.role = role
      if (search) {
        where.OR = [
          { name: { contains: search } },
          { email: { contains: search } },
          { phone: { contains: search } },
          { location: { contains: search } },
          { jobSeekerProfile: { skills: { contains: search } } },
          { jobSeekerProfile: { headline: { contains: search } } },
          { jobSeekerProfile: { currentRole: { contains: search } } },
          { jobSeekerProfile: { currentCompany: { contains: search } } },
        ]
      }
      const users = await db.user.findMany({
        where,
        include: { ...USER_WITH_PROFILES },
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_ROWS,
      })
      return users.map((user: any) => stripPrivate(user))
    } catch (error) {
      throw new DatabaseUnavailableError('getUsers', error)
    }
  },

  async getUserByEmail(email: string, includePrivate = false): Promise<any | null> {
    try {
      const user = await db.user.findUnique({
        where: { email },
        include: { ...USER_WITH_PROFILES },
      })
      if (!user) return null
      return includePrivate ? user : stripPrivate(user)
    } catch (error) {
      throw new DatabaseUnavailableError('getUserByEmail', error)
    }
  },

  async getUserProfile(userId: string, options: { includePrivate?: boolean } = {}): Promise<any> {
    try {
      const user = await db.user.findUnique({
        where: { id: userId },
        include: { ...USER_WITH_PROFILES },
      })
      if (!user) return { error: 'User not found', status: 404 }
      return { user: options.includePrivate ? user : stripPrivate(user) }
    } catch (error) {
      return fail('getUserProfile', error)
    }
  },

  async createUser(data: NewUserData): Promise<any> {
    try {
      const existing = await db.user.findUnique({ where: { email: data.email } })
      if (existing) return { error: 'Email already registered', status: 409 }

      const hashedPassword = await hashPassword(data.password)
      const user = await db.user.create({
        data: {
          email: data.email,
          name: data.name,
          password: hashedPassword,
          role: data.role as any,
          phone: data.phone || null,
          location: data.location || null,
          bio: data.bio || null,
          mustChangePassword: data.mustChangePassword === true,
          ...(data.role === 'JOB_SEEKER' && {
            jobSeekerProfile: {
              create: {
                headline: data.jobSeekerProfile?.headline || null,
                currentRole: data.jobSeekerProfile?.currentRole || null,
                currentCompany: data.jobSeekerProfile?.currentCompany || null,
                education: data.jobSeekerProfile?.education || null,
                skills: data.jobSeekerProfile?.skills || null,
                linkedInUrl: data.jobSeekerProfile?.linkedInUrl || null,
                // Only a number of years read from the source is stored; nothing is estimated.
                experienceYears: Number.isFinite(data.jobSeekerProfile?.experienceYears) ? Number(data.jobSeekerProfile?.experienceYears) : 0,
              },
            },
          }),
          ...(data.role === 'CORPORATE' && {
            corporateProfile: {
              create: {
                companyName: data.companyName || `${data.name}'s Company`,
                industry: data.industry || null,
                companySize: data.companySize || null,
              },
            },
          }),
          ...(data.role === 'RECRUITER' && {
            recruiterProfile: { create: { specialization: data.specialization || null } },
          }),
        },
        include: { ...USER_WITH_PROFILES },
      })

      // Welcome alert for the user + heads-up for administrators (best effort)
      try {
        await notifyUserRegistered({ userId: user.id, name: user.name, email: user.email, role: user.role })
      } catch { /* non-critical */ }

      void recordAudit({
        actorEmail: user.email, actorName: user.name, actorRole: user.role,
        action: 'CREATE', entityType: 'user', entityId: user.id,
        entityLabel: `${user.role} account created for ${user.email}`,
      })

      return {
        user: {
          id: user.id, email: user.email, name: user.name, role: user.role,
          avatar: user.avatar, phone: user.phone, location: user.location,
        },
        message: 'Registration successful',
        status: 201,
      }
    } catch (error) {
      return fail('createUser', error)
    }
  },

  async updateUser(userId: string, data: Record<string, any>): Promise<void> {
    try {
      const prismaData: Record<string, any> = {}
      for (const [key, value] of Object.entries(data)) {
        if (key === 'lockedUntil' || key === 'lastLoginAt' || key === 'passwordChangedAt' || key === 'invitedAt') {
          prismaData[key] = value ? new Date(value) : null
        } else {
          prismaData[key] = value
        }
      }
      await db.user.update({ where: { id: userId }, data: prismaData })
      const changedKeys = Object.keys(prismaData).filter(k => !['lastLoginAt', 'failedLoginAttempts', 'lockedUntil', 'lastLoginIp', 'lastLoginCity', 'lastLoginCountry'].includes(k))
      if (changedKeys.length > 0) {
        void recordAudit({
          actorEmail: (prismaData.email as string) || null,
          action: 'UPDATE', entityType: 'user', entityId: userId,
          entityLabel: `User ${userId} updated (${changedKeys.join(', ')})`,
        })
      }
    } catch (error) {
      throw new DatabaseUnavailableError('updateUser', error)
    }
  },

  /** Sets a new bcrypt password hash; the caller validates the password policy. */
  async setUserPassword(userId: string, password: string, mustChange = false): Promise<void> {
    await this.updateUser(userId, {
      password: await hashPassword(password),
      passwordChangedAt: new Date().toISOString(),
      mustChangePassword: mustChange,
      failedLoginAttempts: 0,
      lockedUntil: null,
    })
  },

  async deleteUser(userId: string): Promise<{ ok: true } | { error: string; status: number }> {
    try {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, corporateProfile: { select: { id: true } } },
      })
      if (!user) return { error: 'User not found', status: 404 }
      // Deleting the owner removes the company profile and, by cascade, its jobs and applications.
      await db.user.delete({ where: { id: userId } })
      void recordAudit({
        action: 'DELETE', entityType: 'user', entityId: userId,
        entityLabel: `User ${userId} deleted`,
      })
      return { ok: true }
    } catch (error) {
      return fail('deleteUser', error)
    }
  },

  // ─── Authentication ──────────────────────────────────────────

  async authenticateUser(email: string, password: string): Promise<any> {
    try {
      const user = await db.user.findUnique({
        where: { email },
        include: { ...USER_WITH_PROFILES },
      })
      if (!user) return { error: 'Invalid email or password', status: 401 }
      if (!user.password || !(await verifyPasswordSmart(password, user.password))) {
        return { error: 'Invalid email or password', status: 401 }
      }
      if (!user.isActive) return { error: 'Account is deactivated', status: 403 }

      let profile: any = null
      switch (user.role) {
        case 'JOB_SEEKER': profile = user.jobSeekerProfile; break
        case 'CORPORATE': profile = user.corporateProfile; break
        case 'RECRUITER': profile = user.recruiterProfile; break
      }

      return {
        user: {
          id: user.id, email: user.email, name: user.name, role: user.role,
          avatar: user.avatar, phone: user.phone, location: user.location,
          twoFactorEnabled: user.twoFactorEnabled,
          twoFactorSecret: user.twoFactorSecret,
          twoFactorVerified: user.twoFactorVerified,
          mustChangePassword: Boolean(user.mustChangePassword),
          failedLoginAttempts: user.failedLoginAttempts,
          lockedUntil: user.lockedUntil?.toISOString() || null,
          lastLoginAt: user.lastLoginAt?.toISOString() || null,
          profile,
        },
      }
    } catch (error) {
      return fail('authenticateUser', error)
    }
  },

  // ─── Jobs ──────────────────────────────────────────

  async getJobs(filters: JobFilters): Promise<any> {
    const { search = '', jobType, location, country, experienceMin, isRemote, skills, categories, page = 1, limit = 10, corporateId, employerUserId, posterUserId, status = 'ACTIVE' } = filters
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 100)
    const safePage = Math.max(Number(page) || 1, 1)

    try {
      const where: any = {}
      if (status && status !== 'all') where.status = status
      if (corporateId) where.corporateId = corporateId
      if (employerUserId) where.corporate = { userId: employerUserId }
      if (posterUserId) where.postedById = posterUserId
      const andBlocks: any[] = []
      if (search) {
        andBlocks.push({
          OR: [
            { title: { contains: search } },
            { description: { contains: search } },
            { skills: { contains: search } },
            { location: { contains: search } },
          ],
        })
      }
      if (categories && categories.length > 0) {
        andBlocks.push({
          OR: categories.flatMap((k) => [
            { title: { contains: k } },
            { description: { contains: k } },
            { skills: { contains: k } },
          ]),
        })
      }
      // Country scope (IN/KE). The home board (India) includes every job that
      // is not explicitly located in another country — jobs with unlisted,
      // empty or remote location text stay visible to visitors. Other country
      // tabs match their own keywords only (explicit locations).
      if (country === 'IN' || country === 'KE') {
        if (country === DEFAULT_COUNTRY) {
          const foreign = OTHER_COUNTRY_KEYWORDS[country] ?? []
          if (foreign.length > 0) {
            // Null-safe inverse: "no foreign keyword in the location text".
            // NOT alone would drop NULL rows (SQL NOT NULL = NULL), so jobs
            // without location text are matched explicitly first.
            andBlocks.push({
              OR: [
                { location: null },
                { location: '' },
                { NOT: { OR: foreign.map((k) => ({ location: { contains: k, mode: 'insensitive' as const } })) } },
              ],
            })
          }
        } else {
          andBlocks.push({
            OR: COUNTRY_KEYWORDS[country].map((k) => ({ location: { contains: k, mode: 'insensitive' as const } })),
          })
        }
      }
      // Location accepts a single keyword or a comma-separated group
      // (the find-jobs dropdown sends state keyword groups).
      const locKeywords = (location || '').split(',').map((s) => s.trim()).filter(Boolean)
      if (locKeywords.length === 1) where.location = { contains: locKeywords[0], mode: 'insensitive' }
      else if (locKeywords.length > 1) {
        andBlocks.push({ OR: locKeywords.map((k) => ({ location: { contains: k, mode: 'insensitive' as const } })) })
      }
      if (andBlocks.length > 0) where.AND = andBlocks
      if (jobType && jobType !== 'all') where.jobType = jobType
      if (isRemote === 'true') where.isRemote = true
      if (experienceMin) where.experienceMin = { lte: parseInt(experienceMin, 10) }
      if (skills) where.skills = { contains: skills }

      const total = await db.job.count({ where })
      const jobs = await db.job.findMany({
        where,
        include: {
          corporate: {
            select: {
              id: true, companyName: true, companyLogo: true, industry: true,
              location: true, isVerified: true, website: true, description: true,
              companySize: true, foundedYear: true, contactEmail: true, contactPhone: true,
            },
          },
          postedBy: { select: { id: true, name: true, email: true, role: true } },
          _count: { select: { applications: true } },
        },
        orderBy: [{ postedDate: 'desc' }, { createdAt: 'desc' }],
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      })

      return {
        jobs: jobs.map(({ _count, ...job }: any) => {
          healJobDescription(job)
          return { ...job, applicationCount: _count?.applications ?? 0 }
        }),
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.ceil(total / safeLimit),
      }
    } catch (error) {
      return fail('getJobs', error)
    }
  },

  async getJobById(id: string): Promise<any> {
    try {
      const job = await db.job.findUnique({
        where: { id },
        include: {
          corporate: {
            select: {
              id: true, companyName: true, companyLogo: true, industry: true,
              location: true, website: true, description: true, companySize: true, isVerified: true,
            },
          },
          _count: { select: { applications: true } },
        },
      })
      if (!job) return { error: 'Job not found', status: 404 }
      const { _count, ...rest } = job
      healJobDescription(rest)
      return { job: { ...rest, applicationCount: _count.applications } }
    } catch (error) {
      return fail('getJobById', error)
    }
  },

  async createJob(data: {
    corporateId: string
    title: string
    description: string
    requirements?: string
    responsibilities?: string
    salaryMin?: number
    salaryMax?: number
    jobType?: string
    experienceMin?: number
    experienceMax?: number
    location?: string
    isRemote?: boolean
    skills?: string
    benefits?: string
    openings?: number
    closingDate?: string
    /** Publishing user (recruiter or corporate) — kept on the job for "Posted by". */
    postedById?: string
    /**
     * true → publish straight away (admin lead conversions bypass moderation).
     * false (default) → the job lands in DRAFT = pending super-admin approval.
     */
    autoApprove?: boolean
  }): Promise<any> {
    try {
      const safeDescription = sanitizeJobDescription(data.description)
        || 'The full description is on the original posting. Open it to read the details and apply.'
      const job = await db.job.create({
        data: {
          description: safeDescription,
          corporateId: data.corporateId,
          title: data.title,
          requirements: data.requirements || null,
          responsibilities: data.responsibilities || null,
          salaryMin: data.salaryMin || null,
          salaryMax: data.salaryMax || null,
          jobType: data.jobType || 'full-time',
          experienceMin: data.experienceMin || null,
          experienceMax: data.experienceMax || null,
          location: data.location || null,
          isRemote: data.isRemote || false,
          skills: data.skills || null,
          benefits: data.benefits || null,
          openings: data.openings || 1,
          // DRAFT = "pending super-admin approval" — the public listing only
          // surfaces ACTIVE jobs, so nothing goes live without sign-off.
          status: data.autoApprove ? 'ACTIVE' : 'DRAFT',
          postedById: data.postedById || null,
          closingDate: data.closingDate ? new Date(data.closingDate) : null,
        },
        include: { corporate: { select: { id: true, companyName: true, userId: true } } },
      })

      // Confirmation for the company + heads-up for administrators (best effort)
      try {
        const poster = await db.user.findUnique({ where: { id: job.corporate.userId }, select: { name: true } })
        await notifyJobPosted({
          jobId: job.id,
          jobTitle: job.title,
          corporateId: job.corporate.id,
          companyName: job.corporate.companyName,
          postedBy: poster?.name || job.corporate.companyName,
        })
      } catch { /* non-critical */ }

      void recordAudit({
        actorEmail: (data as unknown as { contactEmail?: string }).contactEmail || null,
        action: 'CREATE', entityType: 'job', entityId: job?.id ?? null,
        entityLabel: `Job posted: ${job?.title ?? 'untitled'}`,
      })
      return { job, message: 'Job posted successfully' }
    } catch (error) {
      return fail('createJob', error)
    }
  },

  async updateJob(id: string, data: any): Promise<any> {
    try {
      const job = await db.job.update({ where: { id }, data })
      void recordAudit({
        action: 'UPDATE', entityType: 'job', entityId: id,
        entityLabel: `Job updated: ${job?.title ?? id}`,
      })
      return { job, message: 'Job updated successfully' }
    } catch (error) {
      return fail('updateJob', error)
    }
  },

  async deleteJob(id: string): Promise<any> {
    try {
      await db.job.delete({ where: { id } })
      void recordAudit({
        action: 'DELETE', entityType: 'job', entityId: id,
        entityLabel: `Job deleted: ${id}`,
      })
      return { message: 'Job deleted successfully' }
    } catch (error) {
      return fail('deleteJob', error)
    }
  },

  // ─── Saved jobs ──────────────────────────────────────────

  async getSavedJobs(userId: string): Promise<any[]> {
    try {
      const saved = await db.savedJob.findMany({
        where: { userId },
        include: {
          job: {
            include: {
              corporate: { select: { id: true, companyName: true, companyLogo: true, industry: true, location: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      })
      return saved.map((entry: any) => ({ savedId: entry.id, savedAt: entry.createdAt, ...entry.job }))
    } catch (error) {
      throw new DatabaseUnavailableError('getSavedJobs', error)
    }
  },

  async saveJob(userId: string, jobId: string): Promise<any> {
    try {
      const job = await db.job.findUnique({ where: { id: jobId }, select: { id: true, status: true } })
      if (!job) return { error: 'Job not found', status: 404 }
      const existing = await db.savedJob.findFirst({ where: { userId, jobId } })
      if (existing) return { saved: true, alreadySaved: true }
      await db.savedJob.create({ data: { userId, jobId } })
      return { saved: true }
    } catch (error) {
      return fail('saveJob', error)
    }
  },

  async unsaveJob(userId: string, jobId: string): Promise<any> {
    try {
      await db.savedJob.deleteMany({ where: { userId, jobId } })
      return { saved: false }
    } catch (error) {
      return fail('unsaveJob', error)
    }
  },

  // ─── Candidates ──────────────────────────────────────────

  async getCandidates(search?: string, skills?: string, location?: string, experienceMin?: number, experienceMax?: number): Promise<any[]> {
    try {
      const where: any = {
        role: 'JOB_SEEKER',
        isActive: true,
      }
      if (search) {
        where.OR = [
          { name: { contains: search } },
          { email: { contains: search } },
          { jobSeekerProfile: { headline: { contains: search } } },
          { jobSeekerProfile: { currentRole: { contains: search } } },
          { jobSeekerProfile: { currentCompany: { contains: search } } },
        ]
      }
      if (skills) {
        const skillList = skills.split(',').map(s => s.trim()).filter(Boolean)
        if (skillList.length > 0) {
          where.jobSeekerProfile = { ...where.jobSeekerProfile, skills: { contains: skillList[0] } }
        }
      }
      if (location) where.location = { contains: location }

      const users = await db.user.findMany({
        where,
        include: { jobSeekerProfile: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_LIST_ROWS,
      })

      let candidates = users.map((u: any) => {
        const safe = stripPrivate(u)
        return {
          ...safe,
          headline: u.jobSeekerProfile?.headline || '',
          currentRole: u.jobSeekerProfile?.currentRole || '',
          currentCompany: u.jobSeekerProfile?.currentCompany || '',
          skills: u.jobSeekerProfile?.skills || '',
          experienceYears: u.jobSeekerProfile?.experienceYears || 0,
          education: u.jobSeekerProfile?.education || '',
          expectedSalary: u.jobSeekerProfile?.expectedSalary || '',
          jobType: u.jobSeekerProfile?.jobType || 'full-time',
          availability: u.jobSeekerProfile?.availability || 'immediate',
          linkedInUrl: u.jobSeekerProfile?.linkedInUrl || '',
          aiSkillScore: u.jobSeekerProfile?.aiSkillScore || 0,
          profileComplete: u.jobSeekerProfile?.profileComplete || 0,
        }
      })

      if (experienceMin !== undefined && experienceMin > 0) {
        candidates = candidates.filter((c: any) => (c.experienceYears || 0) >= experienceMin)
      }
      if (experienceMax !== undefined && experienceMax > 0) {
        candidates = candidates.filter((c: any) => (c.experienceYears || 0) <= experienceMax)
      }
      if (skills) {
        const skillList = skills.toLowerCase().split(',').map(s => s.trim()).filter(Boolean)
        candidates = candidates.filter((c: any) => skillList.some(s => c.skills?.toLowerCase().includes(s)))
      }

      return candidates
    } catch (error) {
      throw new DatabaseUnavailableError('getCandidates', error)
    }
  },

  // ─── Applications ──────────────────────────────────────────

  /**
   * Applications of one user, one job, or — when neither is given — every application.
   * `corporateUserId` limits the result to the jobs of that employer's company.
   */
  async getApplications(userId?: string, jobId?: string, corporateUserId?: string): Promise<any> {
    try {
      const ownCompanyJobs = corporateUserId ? { corporate: { userId: corporateUserId } } : undefined
      if (userId && jobId) {
        const application = await db.application.findFirst({ where: { userId, jobId, ...(ownCompanyJobs ? { job: ownCompanyJobs } : {}) } })
        return { application }
      }

      const where: any = {}
      if (userId) where.userId = userId
      if (jobId) where.jobId = jobId
      if (ownCompanyJobs) where.job = ownCompanyJobs

      const applications = await db.application.findMany({
        where,
        include: {
          job: { include: { corporate: { select: { companyName: true, companyLogo: true } } } },
          user: { select: { id: true, name: true, email: true, avatar: true } },
          resume: true,
        },
        orderBy: { appliedDate: 'desc' },
        take: MAX_LIST_ROWS,
      })

      return { applications }
    } catch (error) {
      return fail('getApplications', error)
    }
  },

  async createApplication(data: {
    jobId: string
    userId: string
    resumeId?: string
    coverLetter?: string
  }): Promise<any> {
    try {
      const existing = await db.application.findFirst({ where: { jobId: data.jobId, userId: data.userId } })
      if (existing) return { error: 'Already applied to this job', status: 409 }

      const job = await db.job.findUnique({
        where: { id: data.jobId },
        include: { corporate: { select: { id: true, companyName: true } } },
      })
      if (!job) return { error: 'Job not found', status: 404 }
      if (job.status !== 'ACTIVE') return { error: 'This job is not open for applications', status: 409 }

      // Keyword overlap between the job's skills and the candidate's skills (no AI involved).
      const profile = await db.jobSeekerProfile.findUnique({ where: { userId: data.userId } })
      let aiMatchScore: number | null = null
      if (job.skills && profile?.skills) {
        const jobSkills = job.skills.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
        const userSkills = profile.skills.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
        const matchCount = jobSkills.filter(js => userSkills.some(us => us.includes(js) || js.includes(us))).length
        if (jobSkills.length > 0) aiMatchScore = Math.round((matchCount / jobSkills.length) * 100)
      }

      const application = await db.application.create({
        data: {
          jobId: data.jobId, userId: data.userId,
          resumeId: data.resumeId || null,
          coverLetter: data.coverLetter || null,
          aiMatchScore,
          aiFeedback: aiMatchScore === null
            ? 'Add your skills to your profile so employers can see how well you match this role.'
            : `Your profile lists ${aiMatchScore}% of the skills required for this job.`,
        },
      })

      // Track analytics + alerts (best effort — a failed alert must not fail the application)
      try {
        await db.analyticsEvent.create({ data: { userId: data.userId, eventType: 'job_applied', category: 'application', metadata: JSON.stringify({ jobId: data.jobId, aiMatchScore }) } })
      } catch { /* non-critical */ }
      if (job.corporate) {
        const candidate = await db.user.findUnique({ where: { id: data.userId }, select: { name: true } })
        try {
          await notifyApplicationSubmitted({
            applicationId: application.id,
            candidateId: data.userId,
            candidateName: candidate?.name || 'A candidate',
            jobTitle: job.title,
            corporateId: job.corporate.id,
            companyName: job.corporate.companyName,
            matchScore: aiMatchScore,
          })
        } catch { /* non-critical */ }
      }

      void recordAudit({
        actorEmail: (data as unknown as { candidateEmail?: string }).candidateEmail || null,
        action: 'CREATE', entityType: 'application', entityId: application?.id ?? null,
        entityLabel: `Application submitted for job ${data.jobId}`,
        details: aiMatchScore != null ? `AI match score: ${aiMatchScore}` : null,
      })
      return { application, aiMatchScore, message: 'Application submitted successfully' }
    } catch (error) {
      return fail('createApplication', error)
    }
  },

  async updateApplication(id: string, data: any): Promise<any> {
    try {
      const before = await db.application.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, name: true } },
          job: { include: { corporate: { select: { companyName: true } } } },
        },
      })
      if (!before) return { error: 'Application not found', status: 404 }

      const application = await db.application.update({ where: { id }, data })

      // Alert the candidate about the new status (best effort)
      if (data.status && data.status !== before.status) {
        try {
          await notifyApplicationStatusChanged({
            candidateId: before.userId,
            candidateName: before.user.name,
            jobTitle: before.job.title,
            companyName: before.job.corporate.companyName,
            previousStatus: before.status,
            status: data.status,
          })
        } catch { /* non-critical */ }
      }
      void recordAudit({
        action: 'UPDATE', entityType: 'application', entityId: id,
        entityLabel: `Application ${id} updated`,
        details: data && (data as { status?: string }).status ? `New status: ${(data as { status?: string }).status}` : null,
      })
      return { application, message: 'Application updated successfully' }
    } catch (error) {
      return fail('updateApplication', error)
    }
  },

  // ─── Resumes ──────────────────────────────────────────

  async getResumes(userId: string): Promise<any> {
    try {
      const resumes = await db.resume.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' } })
      return { resumes }
    } catch (error) {
      return fail('getResumes', error)
    }
  },

  async createResume(data: any): Promise<any> {
    try {
      if (data.isDefault) {
        await db.resume.updateMany({ where: { userId: data.userId, isDefault: true }, data: { isDefault: false } })
      }
      const jsonFields = ['experience', 'education', 'skills', 'certifications', 'projects', 'languages', 'achievements']
      for (const field of jsonFields) {
        if (data[field] && typeof data[field] === 'object') data[field] = JSON.stringify(data[field])
      }
      const resume = await db.resume.create({
        data: {
          userId: data.userId, title: data.title,
          summary: data.summary || null,
          experience: data.experience || null,
          education: data.education || null,
          skills: data.skills || null,
          certifications: data.certifications || null,
          projects: data.projects || null,
          languages: data.languages || null,
          achievements: data.achievements || null,
          template: data.template || 'professional',
          isDefault: data.isDefault || false,
          aiGenerated: false,
        },
      })
      void recordAudit({
        action: 'CREATE', entityType: 'resume', entityId: resume?.id ?? null,
        entityLabel: `Resume created for user ${data.userId}`,
      })
      return { resume, message: 'Resume created successfully' }
    } catch (error) {
      return fail('createResume', error)
    }
  },

  async updateResume(id: string, data: any): Promise<any> {
    try {
      const { id: resumeId, ...updateData } = data
      const jsonFields = ['experience', 'education', 'skills', 'certifications', 'projects', 'languages', 'achievements']
      for (const field of jsonFields) {
        if (updateData[field] && typeof updateData[field] === 'object') updateData[field] = JSON.stringify(updateData[field])
      }
      if (updateData.isDefault) {
        const resume = await db.resume.findUnique({ where: { id } })
        if (resume) await db.resume.updateMany({ where: { userId: resume.userId, isDefault: true }, data: { isDefault: false } })
      }
      const resume = await db.resume.update({ where: { id }, data: updateData })
      void recordAudit({
        action: 'UPDATE', entityType: 'resume', entityId: id,
        entityLabel: `Resume ${id} updated`,
      })
      return { resume, message: 'Resume updated successfully' }
    } catch (error) {
      return fail('updateResume', error)
    }
  },
}
