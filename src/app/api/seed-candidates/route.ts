/**
 * Seed Candidates to Production DB
 *
 * POST /api/seed-candidates
 * Seeds candidate data from candidate-dataset.json to the Neon PostgreSQL database.
 * Creates User (JOB_SEEKER) + JobSeekerProfile for each candidate.
 * Default password: 'Welcome@123' (hashed with bcrypt)
 * Sets mustChangePassword: true
 *
 * Requires admin auth (VERCEL_TOKEN or admin JWT)
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { hashPassword, verifyToken } from '@/lib/auth'

// Candidate dataset type
interface CandidateData {
  id: string
  name: string
  email: string
  phone?: string
  skills?: string[]
  primaryDomain?: string
  experience?: number
  currentCompany?: string
  currentRole?: string
  location?: string
  education?: { degree: string; institution: string; year: number }
  expectedSalary?: number
  noticePeriod?: string
  openToRemote?: boolean
  summary?: string
}

const DEFAULT_PASSWORD = 'Welcome@123'

export async function POST(request: NextRequest) {
  try {
    // ─── Auth Check ──────────────────────────────────────────
    const authHeader = request.headers.get('authorization')
    const vercelToken = request.headers.get('x-vercel-token')

    // Accept VERCEL_TOKEN from header or query
    const queryToken = request.nextUrl.searchParams.get('token')

    if (!authHeader && !vercelToken && !queryToken) {
      return NextResponse.json({ error: 'Authentication required. Provide Bearer token, x-vercel-token, or ?token=' }, { status: 401 })
    }

    // Verify admin access
    let isAdmin = false

    // Check Vercel token
    if (vercelToken || queryToken) {
      const token = vercelToken || queryToken
      if (token === process.env.VERCEL_TOKEN || token === process.env.ADMIN_SECRET) {
        isAdmin = true
      }
    }

    // Check JWT Bearer token
    if (!isAdmin && authHeader) {
      const token = authHeader.replace('Bearer ', '')
      const payload = await verifyToken(token)
      if (payload && (payload.role === 'ADMIN' || payload.role === 'SUPER_ADMIN')) {
        isAdmin = true
      }
    }

    if (!isAdmin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 })
    }

    // ─── Check Prisma availability ──────────────────────────
    if (!(await dbAdapter.isDbAvailable())) {
      return NextResponse.json({ error: 'Production database not available. Ensure DATABASE_URL points to PostgreSQL.' }, { status: 503 })
    }

    // ─── Load candidate dataset ─────────────────────────────
    let candidates: CandidateData[]
    try {
      // Try to import from the dataset file
      const dataset = await import('@/../../scripts/candidate-dataset.json')
      candidates = dataset.candidates || dataset.default?.candidates || []
    } catch {
      // Fallback: allow candidates in request body
      try {
        const body = await request.json()
        candidates = body.candidates || []
      } catch {
        return NextResponse.json({ error: 'Could not load candidate dataset. Provide candidates in request body.' }, { status: 400 })
      }
    }

    if (candidates.length === 0) {
      return NextResponse.json({ error: 'No candidates to seed' }, { status: 400 })
    }

    // ─── Seed candidates ────────────────────────────────────
    const { db } = await import('@/lib/db')
    const hashedPassword = await hashPassword(DEFAULT_PASSWORD)

    const results = {
      total: candidates.length,
      created: 0,
      skipped: 0,
      errors: 0,
      details: [] as any[],
    }

    for (const candidate of candidates) {
      try {
        // Check if user already exists
        const existing = await db.user.findUnique({ where: { email: candidate.email } })
        if (existing) {
          results.skipped++
          results.details.push({ email: candidate.email, status: 'skipped', reason: 'already exists' })
          continue
        }

        // Create User + JobSeekerProfile
        const user = await db.user.create({
          data: {
            email: candidate.email,
            name: candidate.name,
            password: hashedPassword,
            role: 'JOB_SEEKER',
            phone: candidate.phone || null,
            location: candidate.location || null,
            bio: candidate.summary || null,
            mustChangePassword: true,
            emailVerified: false,
            jobSeekerProfile: {
              create: {
                headline: candidate.currentRole ? `${candidate.currentRole} | ${candidate.primaryDomain || ''}`.trim() : 'Looking for opportunities',
                experienceYears: candidate.experience || 0,
                currentRole: candidate.currentRole || null,
                currentCompany: candidate.currentCompany || null,
                education: candidate.education
                  ? `${candidate.education.degree} - ${candidate.education.institution} (${candidate.education.year})`
                  : null,
                expectedSalary: candidate.expectedSalary ? `${Math.round(candidate.expectedSalary / 100000)} LPA` : null,
                skills: candidate.skills ? candidate.skills.join(', ') : null,
                jobType: candidate.openToRemote ? 'remote' : 'full-time',
                availability: candidate.noticePeriod || null,
                aiSkillScore: 0,
                profileComplete: 60,
              },
            },
          },
          include: {
            jobSeekerProfile: true,
          },
        })

        results.created++
        results.details.push({
          email: candidate.email,
          name: candidate.name,
          status: 'created',
          userId: user.id,
        })
      } catch (error: any) {
        results.errors++
        results.details.push({
          email: candidate.email,
          status: 'error',
          error: error.message || 'Unknown error',
        })
      }
    }

    return NextResponse.json({
      message: `Seeded ${results.created} candidates (${results.skipped} skipped, ${results.errors} errors)`,
      defaultPassword: DEFAULT_PASSWORD,
      mustChangePassword: true,
      ...results,
    }, { status: 200 })
  } catch (error) {
    console.error('Seed candidates error:', error)
    return NextResponse.json({ error: 'Failed to seed candidates' }, { status: 500 })
  }
}

// GET - Show seeding status
export async function GET(request: NextRequest) {
  try {
    const isPrisma = await dbAdapter.isDbAvailable()
    const mode = dbAdapter.getMode()

    return NextResponse.json({
      mode,
      prismaAvailable: isPrisma,
      message: isPrisma
        ? 'Production database connected. POST to seed candidates.'
        : 'No production database. Set DATABASE_URL to PostgreSQL to enable seeding.',
    })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to check seeding status' }, { status: 500 })
  }
}
