import { NextRequest, NextResponse } from 'next/server'

/**
 * Onboarding Email API
 *
 * POST /api/onboarding/send
 * Sends official onboarding emails to all candidates and companies in the portal.
 *
 * Modes:
 *   - "candidates": Send to all JOB_SEEKER users
 *   - "companies": Send to all CORPORATE users
 *   - "all": Send to both
 *   - "test": Send a test email to a single address
 *
 * Requires: RESEND_API_KEY env var (get from https://resend.com)
 * Auth: SUPER_ADMIN/ADMIN JWT or VERCEL_TOKEN
 *
 * Updated to use the centralized email template system.
 */

export const dynamic = 'force-dynamic'

import { sendBatchTemplateEmails, sendTemplateEmail, isResendConfigured } from '@/lib/email/sender'
import { welcomeCandidate, welcomeCompany } from '@/lib/email/templates'

async function verifyAuth(request: NextRequest) {
  const authHeader = request.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) return { authorized: false, error: 'Missing Authorization header' }
  const token = authHeader.slice(7)

  const vercelToken = process.env.VERCEL_TOKEN
  if (vercelToken && token === vercelToken) return { authorized: true, method: 'vercel-token' }

  try {
    const { verifyToken } = await import('@/lib/auth')
    const payload = await verifyToken(token)
    if (payload && (payload.role === 'SUPER_ADMIN' || payload.role === 'ADMIN')) {
      return { authorized: true, method: 'admin-jwt' }
    }
    return { authorized: false, error: 'Insufficient permissions' }
  } catch {
    return { authorized: false, error: 'Invalid token' }
  }
}

interface EmailResult {
  email: string
  name: string
  status: 'sent' | 'failed' | 'skipped'
  error?: string
}

export async function POST(request: NextRequest) {
  const isProduction = process.env.DATABASE_URL?.startsWith('postgresql://')
  if (!isProduction) {
    return NextResponse.json({ error: 'Onboarding emails only available in production.' }, { status: 403 })
  }

  const auth = await verifyAuth(request)
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: 401 })
  }

  if (!isResendConfigured()) {
    return NextResponse.json({
      error: 'RESEND_API_KEY not configured. Set it in Vercel environment variables.',
      setupUrl: 'https://resend.com/api-keys',
    }, { status: 400 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const mode = body.mode || 'all'
    const testEmail = body.testEmail

    const { db } = await import('@/lib/db')
    const results: EmailResult[] = []
    const startTime = Date.now()

    // ─── Test Mode ────────────────────────────────────────────────
    if (mode === 'test') {
      if (!testEmail) {
        return NextResponse.json({ error: 'testEmail required for test mode' }, { status: 400 })
      }
      const { subject, html } = welcomeCandidate({ name: 'Test User' })
      const result = await sendTemplateEmail({
        to: testEmail,
        templateName: 'welcomeCandidate',
        data: { name: 'Test User' },
      })
      return NextResponse.json({ mode: 'test', email: testEmail, success: result.success, error: result.error })
    }

    // ─── Fetch Users ──────────────────────────────────────────────
    const whereConditions: any[] = []
    if (mode === 'candidates' || mode === 'all') whereConditions.push({ role: 'JOB_SEEKER', emailVerified: true })
    if (mode === 'companies' || mode === 'all') whereConditions.push({ role: 'CORPORATE', emailVerified: true })

    if (whereConditions.length === 0) {
      return NextResponse.json({ error: 'Invalid mode. Use: candidates, companies, all, or test' }, { status: 400 })
    }

    const users = await db.user.findMany({
      where: { OR: whereConditions },
      include: { corporateProfile: true },
      take: body.limit || 200,
    })

    const systemEmails = ['@3boxes.com', '@3boxesjobs.com', '@example.com', 'superadmin', 'admin@']
    const realUsers = users.filter(uC => !systemEmails.some(s => uC.email.includes(s)))

    // ─── Send Emails Using Template System ────────────────────────
    for (const user of realUsers) {
      const isCandidate = user.role === 'JOB_SEEKER'

      try {
        if (isCandidate) {
          const result = await sendTemplateEmail({
            to: user.email,
            templateName: 'welcomeCandidate',
            data: { name: user.name },
          })
          results.push({
            email: user.email,
            name: user.name,
            status: result.success ? 'sent' : 'failed',
            error: result.error,
          })
        } else {
          const companyName = user.corporateProfile?.companyName || user.name
          const result = await sendTemplateEmail({
            to: user.email,
            templateName: 'welcomeCompany',
            data: { name: user.name, companyName },
          })
          results.push({
            email: user.email,
            name: user.name,
            status: result.success ? 'sent' : 'failed',
            error: result.error,
          })
        }
      } catch (err: any) {
        results.push({
          email: user.email,
          name: user.name,
          status: 'failed',
          error: err?.message || String(err),
        })
      }
    }

    const skippedCount = users.length - realUsers.length
    const duration = Date.now() - startTime
    const sentCount = results.filter(r => r.status === 'sent').length
    const failedCount = results.filter(r => r.status === 'failed').length

    return NextResponse.json({
      success: true,
      mode,
      duration: `${(duration / 1000).toFixed(1)}s`,
      summary: {
        totalUsers: users.length,
        realUsers: realUsers.length,
        skippedSystemEmails: skippedCount,
        sent: sentCount,
        failed: failedCount,
      },
      results: results.slice(0, 50),
      completedAt: new Date().toISOString(),
    })
  } catch (error) {
    console.error('Onboarding email error:', error)
    return NextResponse.json({ error: 'Failed to send onboarding emails', details: String(error) }, { status: 500 })
  }
}

export async function GET() {
  const isProduction = process.env.DATABASE_URL?.startsWith('postgresql://')
  if (!isProduction) return NextResponse.json({ environment: 'demo', canSendEmails: false })

  try {
    const { db } = await import('@/lib/db')
    const [candidates, companies] = await Promise.all([
      db.user.count({ where: { role: 'JOB_SEEKER', emailVerified: true } }),
      db.user.count({ where: { role: 'CORPORATE', emailVerified: true } }),
    ])
    const resendConfigured = isResendConfigured()
    return NextResponse.json({
      environment: 'production',
      canSendEmails: resendConfigured,
      resendSetupUrl: resendConfigured ? null : 'https://resend.com/api-keys',
      stats: { verifiedCandidates: candidates, verifiedCompanies: companies, totalRecipients: candidates + companies },
    })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to check stats' }, { status: 500 })
  }
}
