import { requireAuth, ADMIN_ROLES } from '@/lib/auth-helpers'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { format, subMonths, startOfMonth, endOfMonth } from 'date-fns'

// GET /api/admin/reports?type=revenue|growth|user-activity|company-activity|recruiter-performance|ai-accuracy
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type') || 'revenue'
    const monthsStr = searchParams.get('months') || '6'
    const months = Math.min(parseInt(monthsStr, 10) || 6, 24)

    switch (type) {
      case 'revenue':
        return NextResponse.json(await getRevenueReport(months))
      case 'growth':
        return NextResponse.json(await getGrowthReport(months))
      case 'user-activity':
        return NextResponse.json(await getUserActivityReport(months))
      case 'company-activity':
        return NextResponse.json(await getCompanyActivityReport(months))
      case 'recruiter-performance':
        return NextResponse.json(await getRecruiterPerformanceReport())
      case 'ai-accuracy':
        return NextResponse.json(await getAiAccuracyReport())
      default:
        return NextResponse.json({ error: 'Invalid report type' }, { status: 400 })
    }
  } catch (error: any) {
    console.error('[admin/reports] GET error:', error)
    return NextResponse.json({ error: error.message || 'Failed to generate report' }, { status: 500 })
  }
}

/**
 * Revenue comes from real Subscription rows only (plan price for every subscription whose
 * billing period overlapped the month). Nothing is estimated — if no one has paid, revenue is 0.
 */
async function getRevenueReport(months: number) {
  const now = new Date()
  const data: { label: string; applications: number; offers: number; subscriptionRevenue: number }[] = []

  const subscriptions = await db.subscription.findMany({
    include: { plan: { select: { price: true } } },
  })

  for (let i = months - 1; i >= 0; i--) {
    const monthStart = startOfMonth(subMonths(now, i))
    const monthEnd = endOfMonth(subMonths(now, i))
    const label = format(monthStart, 'MMM yyyy')

    const applications = await db.application.count({
      where: { appliedDate: { gte: monthStart, lte: monthEnd } },
    })

    const offers = await db.offer.count({
      where: { createdAt: { gte: monthStart, lte: monthEnd } },
    })

    const subscriptionRevenue = subscriptions
      .filter(s => s.currentPeriodStart <= monthEnd && s.currentPeriodEnd >= monthStart && s.status !== 'canceled')
      .reduce((sum, s) => sum + (s.plan?.price || 0), 0)

    data.push({ label, applications, offers, subscriptionRevenue })
  }

  const totalSubscriptionRevenue = data.reduce((sum, d) => sum + d.subscriptionRevenue, 0)
  const totalApplications = data.reduce((sum, d) => sum + d.applications, 0)
  const totalOffers = data.reduce((sum, d) => sum + d.offers, 0)

  return {
    type: 'revenue',
    title: 'Revenue Report',
    data,
    summary: {
      totalSubscriptionRevenue,
      totalApplications,
      totalOffers,
      avgMonthlySubscriptionRevenue: Math.round(totalSubscriptionRevenue / months),
    },
  }
}

async function getGrowthReport(months: number) {
  const now = new Date()
  const data: { label: string; users: number; jobs: number; applications: number }[] = []

  for (let i = months - 1; i >= 0; i--) {
    const monthStart = startOfMonth(subMonths(now, i))
    const monthEnd = endOfMonth(subMonths(now, i))
    const label = format(monthStart, 'MMM yyyy')

    const users = await db.user.count({ where: { createdAt: { gte: monthStart, lte: monthEnd } } })
    const jobs = await db.job.count({ where: { postedDate: { gte: monthStart, lte: monthEnd } } })
    const applications = await db.application.count({ where: { appliedDate: { gte: monthStart, lte: monthEnd } } })

    data.push({ label, users, jobs, applications })
  }

  return {
    type: 'growth',
    title: 'Platform Growth',
    data,
    summary: {
      totalUsers: await db.user.count(),
      totalJobs: await db.job.count(),
      totalApplications: await db.application.count(),
    },
  }
}

async function getUserActivityReport(months: number) {
  const now = new Date()
  const data: { label: string; newUsers: number; activeUsers: number; loginEvents: number }[] = []

  for (let i = months - 1; i >= 0; i--) {
    const monthStart = startOfMonth(subMonths(now, i))
    const monthEnd = endOfMonth(subMonths(now, i))
    const label = format(monthStart, 'MMM yyyy')

    const newUsers = await db.user.count({ where: { createdAt: { gte: monthStart, lte: monthEnd } } })
    const activeUsers = await db.user.count({ where: { lastLoginAt: { gte: monthStart, lte: monthEnd } } })
    const loginEvents = await db.analyticsEvent.count({
      where: { eventType: 'login', timestamp: { gte: monthStart, lte: monthEnd } },
    })

    data.push({ label, newUsers, activeUsers, loginEvents })
  }

  return {
    type: 'user-activity',
    title: 'User Activity',
    data,
    summary: {
      totalUsers: await db.user.count(),
      activeThisMonth: data.length > 0 ? data[data.length - 1].activeUsers : 0,
      newThisMonth: data.length > 0 ? data[data.length - 1].newUsers : 0,
    },
  }
}

async function getCompanyActivityReport(months: number) {
  const now = new Date()
  const data: { label: string; newCompanies: number; jobsPosted: number; applicationsReceived: number }[] = []

  for (let i = months - 1; i >= 0; i--) {
    const monthStart = startOfMonth(subMonths(now, i))
    const monthEnd = endOfMonth(subMonths(now, i))
    const label = format(monthStart, 'MMM yyyy')

    const newCompanies = await db.corporateProfile.count({ where: { createdAt: { gte: monthStart, lte: monthEnd } } })
    const jobsPosted = await db.job.count({ where: { postedDate: { gte: monthStart, lte: monthEnd } } })
    const applicationsReceived = await db.application.count({ where: { appliedDate: { gte: monthStart, lte: monthEnd } } })

    data.push({ label, newCompanies, jobsPosted, applicationsReceived })
  }

  return {
    type: 'company-activity',
    title: 'Company Hiring Activity',
    data,
    summary: {
      totalCompanies: await db.corporateProfile.count(),
      verifiedCompanies: await db.corporateProfile.count({ where: { isVerified: true } }),
      activeJobs: await db.job.count({ where: { status: 'ACTIVE' } }),
    },
  }
}

async function getRecruiterPerformanceReport() {
  const recruiters = await db.recruiterProfile.findMany({
    include: { user: { select: { name: true, email: true, avatar: true } } },
    orderBy: { placementCount: 'desc' },
    take: 20,
  })

  const data = recruiters.map((r) => ({
    name: r.user.name,
    email: r.user.email,
    specialization: r.specialization || 'General',
    yearsExperience: r.yearsExperience,
    placementCount: r.placementCount,
    rating: r.rating,
  }))

  return {
    type: 'recruiter-performance',
    title: 'Top Recruiter Performance',
    data,
    summary: {
      totalRecruiters: await db.recruiterProfile.count(),
      avgPlacement: recruiters.length > 0
        ? Math.round(recruiters.reduce((sum, r) => sum + r.placementCount, 0) / recruiters.length)
        : 0,
      avgRating: recruiters.length > 0
        ? (recruiters.reduce((sum, r) => sum + r.rating, 0) / recruiters.length).toFixed(1)
        : '0',
    },
  }
}

async function getAiAccuracyReport() {
  const sessions = await db.aiInterviewSession.findMany({ where: { status: 'completed' } })

  const avgOverall = sessions.length > 0
    ? sessions.reduce((sum, s) => sum + (s.overallScore || 0), 0) / sessions.length : 0
  const avgCommunication = sessions.length > 0
    ? sessions.reduce((sum, s) => sum + (s.communicationScore || 0), 0) / sessions.length : 0
  const avgTechnical = sessions.length > 0
    ? sessions.reduce((sum, s) => sum + (s.technicalScore || 0), 0) / sessions.length : 0

  const applications = await db.application.findMany({
    where: { aiMatchScore: { not: null } },
    select: { aiMatchScore: true },
  })

  const avgMatchScore = applications.length > 0
    ? applications.reduce((sum, a) => sum + (a.aiMatchScore || 0), 0) / applications.length : 0

  return {
    type: 'ai-accuracy',
    title: 'AI Matching & Evaluation Accuracy',
    data: [
      { metric: 'Overall Interview Score', value: avgOverall.toFixed(1), max: 100 },
      { metric: 'Communication Score', value: avgCommunication.toFixed(1), max: 100 },
      { metric: 'Technical Score', value: avgTechnical.toFixed(1), max: 100 },
      { metric: 'Job Match Accuracy', value: avgMatchScore.toFixed(1), max: 100 },
      { metric: 'Sessions Completed', value: sessions.length.toString(), max: null as number | null },
    ],
    summary: {
      totalSessions: sessions.length,
      avgOverallScore: avgOverall.toFixed(1),
      avgMatchScore: avgMatchScore.toFixed(1),
    },
  }
}
