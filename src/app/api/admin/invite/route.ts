import { requireAuth, ADMIN_ROLES } from '@/lib/auth-helpers'
import { NextRequest, NextResponse } from 'next/server'

/**
 * Admin Invite & Onboard API
 *
 * POST /api/admin/invite
 *   - invite-companies: Generate passwords & send onboarding emails to all CORPORATE users
 *   - invite-candidates: Generate passwords & send onboarding emails to all JOB_SEEKER users
 *   - invite-all: Both companies and candidates
 *   - invite-selected: Only selected user IDs
 *
 * GET /api/admin/invite
 *   - Returns invitation stats
 *
 * Auth: SUPER_ADMIN JWT
 */

export const dynamic = 'force-dynamic'

import { hashPassword } from '@/lib/auth'
import { sendTemplateEmail, isResendConfigured } from '@/lib/email/sender'

// ─── Helpers ──────────────────────────────────────────────────────

function generateTempPassword(length = 12): string {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const lower = 'abcdefghijklmnopqrstuvwxyz'
  const digits = '0123456789'
  const special = '!@#$%&*'
  const all = upper + lower + digits + special

  // Ensure at least one of each type
  const parts = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)],
    special[Math.floor(Math.random() * special.length)],
  ]

  // Fill the rest randomly
  for (let i = parts.length; i < length; i++) {
    parts.push(all[Math.floor(Math.random() * all.length)])
  }

  // Shuffle
  for (let i = parts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [parts[i], parts[j]] = [parts[j], parts[i]]
  }

  return parts.join('')
}

async function verifyAdminAuth(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return { authorized: false, error: 'Missing Authorization header' }
  }
  const token = authHeader.slice(7)

  // Check if token matches VERCEL_TOKEN (allows API-level admin access)
  if (token === process.env.VERCEL_TOKEN) {
    return { authorized: true, userId: 'vercel-admin' }
  }

  try {
    const { verifyToken } = await import('@/lib/auth')
    const payload = await verifyToken(token)
    if (payload && (payload.role === 'SUPER_ADMIN' || payload.role === 'ADMIN')) {
      return { authorized: true, userId: payload.userId }
    }
    return { authorized: false, error: 'Insufficient permissions' }
  } catch {
    return { authorized: false, error: 'Invalid token' }
  }
}

// ─── POST: Invite users ───────────────────────────────────────────

interface InviteResult {
  email: string
  name: string
  role: string
  tempPassword: string
  status: 'invited' | 'failed' | 'skipped'
  error?: string
}

export async function POST(request: NextRequest) {
  const auth = await verifyAdminAuth(request)
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const action: string = body.action || 'invite-all'
    const selectedIds: string[] = body.selectedIds || []
    const customMessage: string = body.customMessage || ''
    const loginUrl = 'https://3boxesjobs.com'

    if (!['invite-companies', 'invite-candidates', 'invite-all', 'invite-selected'].includes(action)) {
      return NextResponse.json({ error: 'Invalid action. Use: invite-companies, invite-candidates, invite-all, invite-selected' }, { status: 400 })
    }

    const { db } = await import('@/lib/db')
    const results: InviteResult[] = []
    const startTime = Date.now()

    // ─── Build where conditions ──────────────────────────────────
    let whereConditions: any[] = []

    if (action === 'invite-companies') {
      whereConditions = [{ role: 'CORPORATE' }]
    } else if (action === 'invite-candidates') {
      whereConditions = [{ role: 'JOB_SEEKER' }]
    } else if (action === 'invite-all') {
      whereConditions = [{ role: 'CORPORATE' }, { role: 'JOB_SEEKER' }]
    } else if (action === 'invite-selected') {
      if (selectedIds.length === 0) {
        return NextResponse.json({ error: 'selectedIds required for invite-selected action' }, { status: 400 })
      }
      whereConditions = [{ id: { in: selectedIds } }]
    }

    const users = await db.user.findMany({
      where: { OR: whereConditions },
      include: {
        corporateProfile: true,
        jobSeekerProfile: true,
      },
      take: body.limit || 500,
    })

    // Filter out system/internal emails
    const systemEmails = ['@3boxes.com', '@3boxesjobs.com', '@example.com', 'superadmin', 'admin@']
    const realUsers = users.filter(u => !systemEmails.some(s => u.email.includes(s)))

    const resendConfigured = isResendConfigured()

    // ─── Process each user ───────────────────────────────────────
    for (const user of realUsers) {
      const isCandidate = user.role === 'JOB_SEEKER'
      const isCompany = user.role === 'CORPORATE'

      try {
        // Generate temp password
        const tempPassword = generateTempPassword()
        const hashedPassword = await hashPassword(tempPassword)

        // Update user: set password, flags
        await db.user.update({
          where: { id: user.id },
          data: {
            password: hashedPassword,
            mustChangePassword: true,
            invitedAt: new Date(),
            invitationSent: true,
          },
        })

        // Send onboarding email if Resend is configured
        let emailSent = false
        let emailError: string | undefined

        if (resendConfigured) {
          try {
            if (isCandidate) {
              const result = await sendTemplateEmail({
                to: user.email,
                templateName: 'onboardingInvite',
                data: {
                  name: user.name,
                  email: user.email,
                  tempPassword,
                  loginUrl,
                  role: 'candidate',
                  customMessage,
                },
              })
              emailSent = result.success
              emailError = result.error
            } else if (isCompany) {
              const companyName = user.corporateProfile?.companyName || user.name
              const result = await sendTemplateEmail({
                to: user.email,
                templateName: 'onboardingInvite',
                data: {
                  name: companyName,
                  email: user.email,
                  tempPassword,
                  loginUrl,
                  role: 'company',
                  customMessage,
                },
              })
              emailSent = result.success
              emailError = result.error
            }
          } catch (emailErr: any) {
            emailError = emailErr?.message || String(emailErr)
          }
        }

        results.push({
          email: user.email,
          name: user.name,
          role: user.role,
          tempPassword,
          status: resendConfigured ? (emailSent ? 'invited' : 'failed') : 'invited',
          error: emailError,
        })
      } catch (err: any) {
        results.push({
          email: user.email,
          name: user.name,
          role: user.role,
          tempPassword: '',
          status: 'failed',
          error: err?.message || String(err),
        })
      }
    }

    const duration = Date.now() - startTime
    const invitedCount = results.filter(r => r.status === 'invited').length
    const failedCount = results.filter(r => r.status === 'failed').length
    const skippedCount = users.length - realUsers.length

    return NextResponse.json({
      success: true,
      action,
      duration: `${(duration / 1000).toFixed(1)}s`,
      summary: {
        total: results.length,
        invited: invitedCount,
        failed: failedCount,
        skipped: skippedCount,
      },
      results: results.slice(0, 100),
      resendConfigured,
      completedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Admin invite error:', error)
    return NextResponse.json({ error: 'Failed to process invitations', details: String(error) }, { status: 500 })
  }
}

// ─── GET: Invitation stats & user lists ──────────────────────────────

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { db } = await import('@/lib/db')
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') || undefined
    const tab = searchParams.get('tab') || 'all' // companies, candidates, all

    // Build search filter
    const searchFilter = search ? {
      OR: [
        { name: { contains: search, mode: 'insensitive' as const } },
        { email: { contains: search, mode: 'insensitive' as const } },
        { corporateProfile: { companyName: { contains: search, mode: 'insensitive' as const } } },
      ]
    } : {}

    const [
      totalCompanies,
      totalCandidates,
      invitedCompanies,
      invitedCandidates,
      pendingCompanies,
      pendingCandidates,
      signedInCompanies,
      signedInCandidates,
    ] = await Promise.all([
      db.user.count({ where: { role: 'CORPORATE' } }),
      db.user.count({ where: { role: 'JOB_SEEKER' } }),
      db.user.count({ where: { role: 'CORPORATE', invitationSent: true } }),
      db.user.count({ where: { role: 'JOB_SEEKER', invitationSent: true } }),
      db.user.count({ where: { role: 'CORPORATE', invitationSent: false } }),
      db.user.count({ where: { role: 'JOB_SEEKER', invitationSent: false } }),
      // Invited accounts that have signed in at least once (first sign-in is reported by e-mail)
      db.user.count({ where: { role: 'CORPORATE', invitationSent: true, lastLoginAt: { not: null } } }),
      db.user.count({ where: { role: 'JOB_SEEKER', invitationSent: true, lastLoginAt: { not: null } } }),
    ])

    // Fetch ALL companies (for selection)
    const companyWhere = {
      role: 'CORPORATE' as const,
      ...searchFilter,
    }
    const allCompanies = await db.user.findMany({
      where: companyWhere,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        location: true,
        invitedAt: true,
        invitationSent: true,
        mustChangePassword: true,
        lastLoginAt: true,
        corporateProfile: { select: { companyName: true, industry: true, companySize: true, isVerified: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })

    // Fetch ALL candidates (for selection)
    const candidateWhere = {
      role: 'JOB_SEEKER' as const,
      ...searchFilter,
    }
    const allCandidates = await db.user.findMany({
      where: candidateWhere,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        location: true,
        invitedAt: true,
        invitationSent: true,
        mustChangePassword: true,
        lastLoginAt: true,
        jobSeekerProfile: { select: { currentRole: true, currentCompany: true, experienceYears: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    })

    // Recent invitation activity
    const recentInvited = await db.user.findMany({
      where: { invitedAt: { not: null } },
      select: {
        id: true, name: true, email: true, role: true,
        invitedAt: true, invitationSent: true, lastLoginAt: true,
        corporateProfile: { select: { companyName: true } },
      },
      orderBy: { invitedAt: 'desc' },
      take: 50,
    })

    const recentActivity = recentInvited.map(u => ({
      id: u.id, name: u.name, email: u.email, role: u.role,
      companyName: u.corporateProfile?.companyName || null,
      invitedAt: u.invitedAt, invitationSent: u.invitationSent,
      lastLoginAt: u.lastLoginAt,
    }))

    // System emails to filter out
    const systemEmails = ['@3boxes.com', '@3boxesjobs.com', '@example.com', 'superadmin', 'admin@']
    const filterSystem = (u: any) => !systemEmails.some(s => u.email.includes(s))

    return NextResponse.json({
      stats: {
        totalCompanies, totalCandidates,
        invitedCompanies, invitedCandidates,
        pendingCompanies, pendingCandidates,
        signedInCompanies, signedInCandidates,
      },
      companies: allCompanies.filter(filterSystem).map(u => ({
        id: u.id, name: u.name, email: u.email, role: u.role,
        phone: u.phone, location: u.location,
        companyName: u.corporateProfile?.companyName || null,
        industry: u.corporateProfile?.industry || null,
        companySize: u.corporateProfile?.companySize || null,
        isVerified: u.corporateProfile?.isVerified || false,
        invitationSent: u.invitationSent, invitedAt: u.invitedAt,
        mustChangePassword: u.mustChangePassword,
        lastLoginAt: u.lastLoginAt,
      })),
      candidates: allCandidates.filter(filterSystem).map(u => ({
        id: u.id, name: u.name, email: u.email, role: u.role,
        phone: u.phone, location: u.location,
        currentRole: u.jobSeekerProfile?.currentRole || null,
        currentCompany: u.jobSeekerProfile?.currentCompany || null,
        experienceYears: u.jobSeekerProfile?.experienceYears || null,
        invitationSent: u.invitationSent, invitedAt: u.invitedAt,
        mustChangePassword: u.mustChangePassword,
        lastLoginAt: u.lastLoginAt,
      })),
      recentActivity,
    })
  } catch (error: any) {
    console.error('Invite stats error:', error)
    return NextResponse.json({
      error: 'Failed to fetch invitation stats',
      details: error.message,
      code: error.code,
    }, { status: 500 })
  }
}
