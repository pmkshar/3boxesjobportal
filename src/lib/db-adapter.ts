/**
 * Database Adapter — Smart router between Prisma (production) and memoryStore (demo)
 *
 * If DATABASE_URL contains "postgresql" or "neon" → use Prisma (production Neon PostgreSQL)
 * Otherwise → use memoryStore (in-memory demo data)
 *
 * This ensures API routes always hit the real database in production,
 * while keeping the demo mode working for local dev and Vercel without a DB.
 */

import { memoryStore } from './memory-store'
import { hashPassword, verifyPasswordSmart } from './auth'
import {
  notifyApplicationStatusChanged,
  notifyApplicationSubmitted,
  notifyJobPosted,
  notifyUserRegistered,
} from './notify'

// ─── Mode Detection ──────────────────────────────────────────

function isPrismaMode(): boolean {
  const url = process.env.DATABASE_URL || ''
  return url.includes('postgresql') || url.includes('neon')
}

// Lazy Prisma import (only when needed)
async function getDb() {
  const { db, ensureSeedData } = await import('./db')
  await ensureSeedData()
  return db
}

// Cache db availability check
let _prismaAvailable: boolean | null = null

/** Upper bound for unfiltered list queries so one request cannot pull the whole table. */
const MAX_LIST_ROWS = 500

async function isPrismaAvailable(): Promise<boolean> {
  if (_prismaAvailable === true) return true
  if (!isPrismaMode()) return false

  try {
    const db = await getDb()
    await db.user.count()
    _prismaAvailable = true
    return true
  } catch (error) {
    console.error('[db-adapter] Prisma connection failed:', error)
    _prismaAvailable = false
    return false
  }
}

// ─── Types ──────────────────────────────────────────────────

export interface JobFilters {
  search?: string
  jobType?: string
  location?: string
  experienceMin?: string
  isRemote?: string
  skills?: string
  page?: number
  limit?: number
}

export interface CandidateFilters {
  search?: string
  skills?: string
  location?: string
  experienceMin?: number
  experienceMax?: number
}

// ─── Database Adapter ──────────────────────────────────────────

export const dbAdapter = {
  /**
   * Check which backend is active
   */
  getMode(): 'prisma' | 'memory' {
    return isPrismaMode() ? 'prisma' : 'memory'
  },

  /**
   * Check if Prisma DB is available (with health check)
   */
  async isDbAvailable(): Promise<boolean> {
    return isPrismaAvailable()
  },

  // ─── Users ──────────────────────────────────────────

  async getUsers(role?: string, search?: string): Promise<any[]> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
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
          include: {
            jobSeekerProfile: true,
            corporateProfile: true,
            recruiterProfile: true,
          },
        })
        // Strip password from results
        return users.map(({ password, ...rest }: any) => rest)
      } catch (error) {
        console.error('[db-adapter] Prisma getUsers failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    return memoryStore.getUsers(role, search)
  },

  async getUserByEmail(email: string): Promise<any | null> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const user = await db.user.findUnique({
          where: { email },
          include: {
            jobSeekerProfile: true,
            corporateProfile: true,
            recruiterProfile: true,
          },
        })
        if (!user) return null
        const { password, ...rest } = user
        return rest
      } catch (error) {
        console.error('[db-adapter] Prisma getUserByEmail failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    // Fallback: search memory store users
    const users = await memoryStore.getUsers()
    return users.find((u: any) => u.email === email) || null
  },

  async getUserProfile(userId: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const user = await db.user.findUnique({
          where: { id: userId },
          include: {
            jobSeekerProfile: true,
            corporateProfile: true,
            recruiterProfile: true,
          },
        })
        if (user) return { user }
      } catch (error) {
        console.error('[db-adapter] Prisma getUserProfile failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    return memoryStore.getUserProfile(userId)
  },

  async createUser(data: {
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
  }): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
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
            ...(data.role === 'JOB_SEEKER' && {
              jobSeekerProfile: { create: { headline: 'Looking for new opportunities' } },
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
          include: {
            jobSeekerProfile: true,
            corporateProfile: true,
            recruiterProfile: true,
          },
        })

        // Welcome alert for the user + heads-up for administrators (best effort)
        try {
          await notifyUserRegistered({ userId: user.id, name: user.name, email: user.email, role: user.role })
        } catch { /* non-critical */ }

        return {
          user: {
            id: user.id, email: user.email, name: user.name, role: user.role,
            avatar: user.avatar, phone: user.phone, location: user.location,
          },
          message: 'Registration successful',
          status: 201,
        }
      } catch (error) {
        console.error('[db-adapter] Prisma createUser failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    return memoryStore.register(data)
  },

  async updateUser(userId: string, data: Record<string, any>): Promise<void> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const prismaData: Record<string, any> = {}
        for (const [key, value] of Object.entries(data)) {
          if (key === 'lockedUntil' || key === 'lastLoginAt' || key === 'passwordChangedAt') {
            prismaData[key] = value ? new Date(value) : null
          } else if (key === 'twoFactorSecret' && value === null) {
            prismaData[key] = null
          } else {
            prismaData[key] = value
          }
        }
        await db.user.update({ where: { id: userId }, data: prismaData })
      } catch (error) {
        console.error('[db-adapter] Prisma updateUser failed:', error)
        _prismaAvailable = false
      }
    }
    // Always update memory store too (for fallback)
    await memoryStore.updateUser(userId, data)
  },

  // ─── Authentication ──────────────────────────────────────────

  async authenticateUser(email: string, password: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const user = await db.user.findUnique({
          where: { email },
          include: {
            jobSeekerProfile: true,
            corporateProfile: true,
            recruiterProfile: true,
          },
        })
        if (!user) return { error: 'Invalid email or password', status: 401 }
        if (!(await verifyPasswordSmart(password, user.password))) return { error: 'Invalid email or password', status: 401 }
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
            failedLoginAttempts: user.failedLoginAttempts,
            lockedUntil: user.lockedUntil?.toISOString() || null,
            lastLoginAt: user.lastLoginAt?.toISOString() || null,
            profile,
          },
        }
      } catch (error) {
        console.error('[db-adapter] Prisma authenticateUser failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    return memoryStore.login(email, password)
  },

  // ─── Jobs ──────────────────────────────────────────

  async getJobs(filters: JobFilters): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const { search = '', jobType, location, experienceMin, isRemote, skills, page = 1, limit = 10 } = filters

        const where: any = { status: 'ACTIVE' }
        if (search) {
          where.OR = [
            { title: { contains: search } },
            { description: { contains: search } },
            { skills: { contains: search } },
            { location: { contains: search } },
          ]
        }
        if (jobType && jobType !== 'all') where.jobType = jobType
        if (location) where.location = { contains: location }
        if (isRemote === 'true') where.isRemote = true
        if (experienceMin) where.experienceMin = { lte: parseInt(experienceMin) }
        if (skills) where.skills = { contains: skills }

        const total = await db.job.count({ where })
        const jobs = await db.job.findMany({
          where,
          include: {
            corporate: {
              select: { id: true, companyName: true, companyLogo: true, industry: true, location: true },
            },
          },
          orderBy: { postedDate: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        })

        return { jobs, total, page, limit, totalPages: Math.ceil(total / limit) }
      } catch (error) {
        console.error('[db-adapter] Prisma getJobs failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    return memoryStore.getJobs(filters)
  },

  async getJobById(id: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const job = await db.job.findUnique({
          where: { id },
          include: {
            corporate: {
              select: {
                id: true, companyName: true, companyLogo: true, industry: true,
                location: true, website: true, description: true, companySize: true, isVerified: true,
              },
            },
          },
        })
        if (job) return { job }
      } catch (error) {
        console.error('[db-adapter] Prisma getJobById failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    return memoryStore.getJobById(id)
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
  }): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const job = await db.job.create({
          data: {
            corporateId: data.corporateId,
            title: data.title,
            description: data.description,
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
            status: 'ACTIVE',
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

        return { job, message: 'Job posted successfully' }
      } catch (error) {
        console.error('[db-adapter] Prisma createJob failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    // Memory store doesn't have a createJob method, return error
    return { error: 'Job posting requires an active database connection', status: 503 }
  },

  async updateJob(id: string, data: any): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const job = await db.job.update({ where: { id }, data })
        return { job, message: 'Job updated successfully' }
      } catch (error) {
        console.error('[db-adapter] Prisma updateJob failed:', error)
        _prismaAvailable = false
      }
    }
    return { error: 'Job update requires an active database connection', status: 503 }
  },

  async deleteJob(id: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        await db.job.delete({ where: { id } })
        return { message: 'Job deleted successfully' }
      } catch (error) {
        console.error('[db-adapter] Prisma deleteJob failed:', error)
        _prismaAvailable = false
      }
    }
    return { error: 'Job deletion requires an active database connection', status: 503 }
  },

  // ─── Candidates ──────────────────────────────────────────

  async getCandidates(search?: string, skills?: string, location?: string, experienceMin?: number, experienceMax?: number): Promise<any[]> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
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
            // Use first skill for DB query, filter rest in memory
            where.jobSeekerProfile = {
              ...where.jobSeekerProfile,
              skills: { contains: skillList[0] },
            }
          }
        }
        if (location) {
          where.location = { contains: location }
        }

        const users = await db.user.findMany({
          where,
          include: { jobSeekerProfile: true },
        })

        let candidates = users.map((u: any) => {
          const { password, ...safe } = u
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

        // Post-filter for experience and multi-skill
        if (experienceMin !== undefined && experienceMin > 0) {
          candidates = candidates.filter((c: any) => (c.experienceYears || 0) >= experienceMin)
        }
        if (experienceMax !== undefined && experienceMax > 0) {
          candidates = candidates.filter((c: any) => (c.experienceYears || 0) <= experienceMax)
        }
        if (skills) {
          const skillList = skills.toLowerCase().split(',').map(s => s.trim()).filter(Boolean)
          candidates = candidates.filter((c: any) =>
            skillList.some(s => c.skills?.toLowerCase().includes(s))
          )
        }

        return candidates
      } catch (error) {
        console.error('[db-adapter] Prisma getCandidates failed, falling back to memory:', error)
        _prismaAvailable = false
      }
    }
    return memoryStore.getCandidates(search, skills, location, experienceMin, experienceMax)
  },

  // ─── Applications ──────────────────────────────────────────

  /**
   * Applications of one user, one job, or — when neither is given — every application.
   * `corporateUserId` limits the result to the jobs of that employer's company.
   */
  async getApplications(userId?: string, jobId?: string, corporateUserId?: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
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
        console.error('[db-adapter] Prisma getApplications failed:', error)
        _prismaAvailable = false
      }
    }
    // Memory store fallback: return empty for non-auth routes
    return { applications: [] }
  },

  async createApplication(data: {
    jobId: string
    userId: string
    resumeId?: string
    coverLetter?: string
  }): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const existing = await db.application.findFirst({ where: { jobId: data.jobId, userId: data.userId } })
        if (existing) return { error: 'Already applied to this job', status: 409 }

        // Calculate AI match score
        const job = await db.job.findUnique({
          where: { id: data.jobId },
          include: { corporate: { select: { id: true, companyName: true } } },
        })
        if (!job) return { error: 'Job not found', status: 404 }
        if (job.status !== 'ACTIVE') return { error: 'This job is not open for applications', status: 409 }
        const profile = await db.jobSeekerProfile.findUnique({ where: { userId: data.userId } })
        let aiMatchScore = 50
        if (job?.skills && profile?.skills) {
          const jobSkills = job.skills.split(',').map(s => s.trim().toLowerCase())
          const userSkills = profile.skills.split(',').map(s => s.trim().toLowerCase())
          const matchCount = jobSkills.filter(js => userSkills.some(us => us.includes(js) || js.includes(us))).length
          aiMatchScore = jobSkills.length > 0 ? Math.round((matchCount / jobSkills.length) * 100) : 50
        }

        const application = await db.application.create({
          data: {
            jobId: data.jobId, userId: data.userId,
            resumeId: data.resumeId || null,
            coverLetter: data.coverLetter || null,
            aiMatchScore,
            aiFeedback: `Your profile matches ${aiMatchScore}% of the job requirements. ${aiMatchScore > 70 ? 'Great match!' : 'Consider adding more relevant skills to your profile.'}`,
          },
        })

        // Track analytics + alerts (best effort — a failed alert must not fail the application)
        try {
          await db.analyticsEvent.create({ data: { userId: data.userId, eventType: 'job_applied', category: 'application', metadata: JSON.stringify({ jobId: data.jobId, aiMatchScore }) } })
        } catch { /* non-critical */ }
        if (job?.corporate) {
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

        return { application, aiMatchScore, message: 'Application submitted successfully' }
      } catch (error) {
        console.error('[db-adapter] Prisma createApplication failed:', error)
        _prismaAvailable = false
      }
    }
    return {
      application: { id: 'demo-app-001', jobId: data.jobId, userId: data.userId, status: 'APPLIED', aiMatchScore: 72, appliedDate: new Date().toISOString() },
      aiMatchScore: 72,
      message: 'Application submitted successfully (demo mode)',
    }
  },

  async updateApplication(id: string, data: any): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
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
        return { application, message: 'Application updated successfully' }
      } catch (error) {
        console.error('[db-adapter] Prisma updateApplication failed:', error)
        _prismaAvailable = false
      }
    }
    return { message: 'Application updated (demo mode)' }
  },

  // ─── Notifications ──────────────────────────────────────────

  async getNotifications(userId: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const notifications = await db.notification.findMany({
          where: { userId },
          orderBy: { createdAt: 'desc' },
          take: 20,
        })
        const unreadCount = await db.notification.count({
          where: { userId, isRead: false },
        })
        return { notifications, unreadCount }
      } catch (error) {
        console.error('[db-adapter] Prisma getNotifications failed:', error)
        _prismaAvailable = false
      }
    }
    // Demo notifications for memory fallback
    const demoNotifications = [
      { id: 'notif-1', userId, title: 'Welcome to 3 Boxes Jobs!', message: 'Complete your profile to increase your visibility to recruiters by up to 80%.', type: 'info', isRead: false, createdAt: new Date().toISOString(), link: null },
      { id: 'notif-2', userId, title: 'New Job Match Found', message: 'We found 5 new jobs matching your skills. Check them out in your dashboard!', type: 'success', isRead: false, createdAt: new Date(Date.now() - 3600000).toISOString(), link: '/dashboard/jobs' },
      { id: 'notif-3', userId, title: 'AI Skill Assessment Available', message: 'Take an AI-powered skill assessment to validate your expertise and boost your profile score.', type: 'info', isRead: false, createdAt: new Date(Date.now() - 7200000).toISOString(), link: null },
    ]
    return { notifications: demoNotifications, unreadCount: 3 }
  },

  async markNotificationRead(notificationId?: string, markAllRead?: boolean, userId?: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        if (markAllRead && userId) {
          await db.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true } })
          return { message: 'All notifications marked as read' }
        }
        if (notificationId) {
          await db.notification.update({ where: { id: notificationId }, data: { isRead: true } })
          return { message: 'Notification marked as read' }
        }
      } catch (error) {
        console.error('[db-adapter] Prisma markNotificationRead failed:', error)
        _prismaAvailable = false
      }
    }
    return { message: 'Notifications marked as read (demo mode)' }
  },

  async createNotification(data: { userId: string; title: string; message: string; type?: string; link?: string }): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const notification = await db.notification.create({
          data: {
            userId: data.userId,
            title: data.title,
            message: data.message,
            type: data.type || 'info',
            link: data.link || null,
          },
        })
        return notification
      } catch (error) {
        console.error('[db-adapter] Prisma createNotification failed:', error)
        _prismaAvailable = false
      }
    }
    return { id: 'demo-notif', ...data, isRead: false, createdAt: new Date().toISOString() }
  },

  // ─── Resumes ──────────────────────────────────────────

  async getResumes(userId: string): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        const resumes = await db.resume.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' } })
        return { resumes }
      } catch (error) {
        console.error('[db-adapter] Prisma getResumes failed:', error)
        _prismaAvailable = false
      }
    }
    return { resumes: [] }
  },

  async createResume(data: any): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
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
        return { resume, message: 'Resume created successfully' }
      } catch (error) {
        console.error('[db-adapter] Prisma createResume failed:', error)
        _prismaAvailable = false
      }
    }
    return { resume: { id: 'demo-resume-001', ...data }, message: 'Resume created (demo mode)' }
  },

  async updateResume(id: string, data: any): Promise<any> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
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
        return { resume, message: 'Resume updated successfully' }
      } catch (error) {
        console.error('[db-adapter] Prisma updateResume failed:', error)
        _prismaAvailable = false
      }
    }
    return { message: 'Resume updated (demo mode)' }
  },

  // ─── Corporate Profiles ──────────────────────────────────────────

  async getCorporateProfiles(): Promise<any[]> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        return db.corporateProfile.findMany({
          include: {
            user: { select: { id: true, name: true, email: true, phone: true, location: true, avatar: true } },
          },
        })
      } catch (error) {
        console.error('[db-adapter] Prisma getCorporateProfiles failed:', error)
        _prismaAvailable = false
      }
    }
    // Memory fallback
    const users = await memoryStore.getUsers('CORPORATE')
    return users.map((u: any) => ({
      ...(u.corporateProfile || {}),
      user: u,
    }))
  },

  // ─── Job Seeker Profiles ──────────────────────────────────────────

  async getJobSeekerProfiles(): Promise<any[]> {
    if (await isPrismaAvailable()) {
      try {
        const db = await getDb()
        return db.jobSeekerProfile.findMany({
          include: {
            user: { select: { id: true, name: true, email: true, phone: true, location: true, avatar: true } },
          },
        })
      } catch (error) {
        console.error('[db-adapter] Prisma getJobSeekerProfiles failed:', error)
        _prismaAvailable = false
      }
    }
    // Memory fallback
    const users = await memoryStore.getUsers('JOB_SEEKER')
    return users.map((u: any) => ({
      ...(u.jobSeekerProfile || {}),
      user: u,
    }))
  },

  // ─── Login / Register (delegate to memoryStore which already has Prisma fallback) ──────────

  async login(email: string, password: string): Promise<any> {
    return memoryStore.login(email, password)
  },

  async register(data: {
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
  }): Promise<any> {
    return memoryStore.register(data)
  },
}
