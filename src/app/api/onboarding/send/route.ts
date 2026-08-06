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
 */

export const dynamic = 'force-dynamic'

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

async function sendEmailWithResend(
  resendApiKey: string,
  to: string,
  toName: string,
  subject: string,
  html: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { Resend } = await import('resend')
    const resend = new Resend(resendApiKey)
    const { error } = await resend.emails.send({
      from: '3 Boxes Jobs <onboarding@3boxesjobs.com>',
      to: [to],
      subject,
      html,
    })
    if (error) return { success: false, error: String(error) }
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) }
  }
}

function getCandidateEmailHtml(name: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f7fc;">
  <div style="background: linear-gradient(135deg, #014217, #066722); border-radius: 16px; padding: 32px; text-align: center; margin-bottom: 24px;">
    <h1 style="color: #ffffff; margin: 0; font-size: 28px;">3 Boxes Jobs</h1>
    <p style="color: rgba(255,255,255,0.7); margin: 8px 0 0;">AI-Powered Career Platform</p>
  </div>
  <div style="background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 2px 12px rgba(0,0,0,0.08);">
    <h2 style="color: #014217; margin-top: 0;">Welcome aboard, ${name}!</h2>
    <p style="color: #202124; line-height: 1.6;">Thank you for joining <strong>3 Boxes Jobs</strong> &mdash; India's first AI-powered job portal that matches you with the perfect opportunities using intelligent skill analysis.</p>
    <h3 style="color: #014217;">What you can do now:</h3>
    <ul style="color: #5f6368; line-height: 1.8;">
      <li><strong>AI Resume Builder</strong> &mdash; Create an ATS-optimized resume in minutes</li>
      <li><strong>Smart Job Matching</strong> &mdash; Get matched to jobs based on your skills and preferences</li>
      <li><strong>AI Mock Interviews</strong> &mdash; Practice with AI-powered interview simulations</li>
      <li><strong>Skill Auto-Updates</strong> &mdash; Keep your profile current with market trends</li>
      <li><strong>Job Alerts</strong> &mdash; Set reminders and never miss an opportunity</li>
    </ul>
    <div style="text-align: center; margin: 24px 0;">
      <a href="https://3boxesjobs.com/find-jobs" style="background: #f26405; color: #ffffff; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">Start Exploring Jobs</a>
    </div>
    <p style="color: #5f6368; font-size: 14px; border-top: 1px solid #ecedf2; padding-top: 16px;">If you have any questions, reply to this email or reach us at <a href="mailto:support@3boxesjobs.com" style="color: #014217;">support@3boxesjobs.com</a></p>
  </div>
  <div style="text-align: center; margin-top: 24px; color: #5f6368; font-size: 12px;">
    <p>&copy; 2024 3 Boxes Technologies Pvt Ltd &middot; <a href="https://3boxesjobs.com" style="color: #014217;">3boxesjobs.com</a></p>
    <p>India's First AI-Powered Job Portal</p>
  </div>
</body>
</html>`
}

function getCompanyEmailHtml(name: string, companyName: string): string {
  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f7fc;">
  <div style="background: linear-gradient(135deg, #014217, #066722); border-radius: 16px; padding: 32px; text-align: center; margin-bottom: 24px;">
    <h1 style="color: #ffffff; margin: 0; font-size: 28px;">3 Boxes Jobs</h1>
    <p style="color: rgba(255,255,255,0.7); margin: 8px 0 0;">AI-Powered Recruitment Platform</p>
  </div>
  <div style="background: #ffffff; border-radius: 12px; padding: 32px; box-shadow: 0 2px 12px rgba(0,0,0,0.08);">
    <h2 style="color: #014217; margin-top: 0;">Welcome, ${companyName}!</h2>
    <p style="color: #202124; line-height: 1.6;">Your company is now officially onboarded on <strong>3 Boxes Jobs</strong> &mdash; India's most innovative AI-powered recruitment platform. We're excited to help you find the best talent.</p>
    <h3 style="color: #014217;">Your recruitment toolkit:</h3>
    <ul style="color: #5f6368; line-height: 1.8;">
      <li><strong>AI Job Matching</strong> &mdash; Get matched candidates ranked by AI skill scores</li>
      <li><strong>Smart Candidate Screening</strong> &mdash; AI-powered resume analysis and ranking</li>
      <li><strong>Automated Outreach</strong> &mdash; Send personalized emails to top candidates</li>
      <li><strong>Interview Scheduling</strong> &mdash; Built-in scheduling and AI mock interview tools</li>
      <li><strong>Analytics Dashboard</strong> &mdash; Track hiring pipeline and performance metrics</li>
    </ul>
    <div style="text-align: center; margin: 24px 0;">
      <a href="https://3boxesjobs.com" style="background: #f26405; color: #ffffff; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">Go to Your Dashboard</a>
    </div>
    <p style="color: #5f6368; font-size: 14px; border-top: 1px solid #ecedf2; padding-top: 16px;">Need help? Reach us at <a href="mailto:support@3boxesjobs.com" style="color: #014217;">support@3boxesjobs.com</a> or call <strong>+91-8000-000-000</strong></p>
  </div>
  <div style="text-align: center; margin-top: 24px; color: #5f6368; font-size: 12px;">
    <p>&copy; 2024 3 Boxes Technologies Pvt Ltd &middot; <a href="https://3boxesjobs.com" style="color: #014217;">3boxesjobs.com</a></p>
    <p>India's First AI-Powered Job Portal</p>
  </div>
</body>
</html>`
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

  const resendApiKey = process.env.RESEND_API_KEY
  if (!resendApiKey) {
    return NextResponse.json({
      error: 'RESEND_API_KEY not configured. Set it in Vercel environment variables.',
      setupUrl: 'https://resend.com/api-keys'
    }, { status: 400 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const mode = body.mode || 'all'
    const testEmail = body.testEmail

    const { db } = await import('@/lib/db')
    const results: EmailResult[] = []
    const startTime = Date.now()

    if (mode === 'test') {
      if (!testEmail) {
        return NextResponse.json({ error: 'testEmail required for test mode' }, { status: 400 })
      }
      const result = await sendEmailWithResend(
        resendApiKey, testEmail, 'Test User',
        '3 Boxes Jobs — Onboarding Test Email',
        getCandidateEmailHtml('Test User')
      )
      return NextResponse.json({ mode: 'test', email: testEmail, success: result.success, error: result.error })
    }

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

    for (const user of realUsers) {
      const isCandidate = user.role === 'JOB_SEEKER'
      let subject: string
      let html: string

      if (isCandidate) {
        subject = 'Welcome to 3 Boxes Jobs — Your AI-Powered Career Journey Begins!'
        html = getCandidateEmailHtml(user.name)
      } else {
        const companyName = user.corporateProfile?.companyName || user.name
        subject = `${companyName} is Now Onboarded on 3 Boxes Jobs!`
        html = getCompanyEmailHtml(user.name, companyName)
      }

      const result = await sendEmailWithResend(resendApiKey, user.email, user.name, subject, html)
      results.push({ email: user.email, name: user.name, status: result.success ? 'sent' : 'failed', error: result.error })
    }

    const skippedCount = users.length - realUsers.length
    const duration = Date.now() - startTime
    const sentCount = results.filter(r => r.status === 'sent').length
    const failedCount = results.filter(r => r.status === 'failed').length

    return NextResponse.json({
      success: true, mode, duration: `${(duration / 1000).toFixed(1)}s`,
      summary: { totalUsers: users.length, realUsers: realUsers.length, skippedSystemEmails: skippedCount, sent: sentCount, failed: failedCount },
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
    const resendConfigured = !!process.env.RESEND_API_KEY
    return NextResponse.json({
      environment: 'production', canSendEmails: resendConfigured,
      resendSetupUrl: resendConfigured ? null : 'https://resend.com/api-keys',
      stats: { verifiedCandidates: candidates, verifiedCompanies: companies, totalRecipients: candidates + companies },
    })
  } catch (error) {
    return NextResponse.json({ error: 'Failed to check stats' }, { status: 500 })
  }
}
