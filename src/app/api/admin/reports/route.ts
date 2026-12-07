/**
 * Admin reports API — every figure comes from the live database, nothing is sampled.
 *
 *   GET /api/admin/reports?type=live|revenue|growth|user-activity|company-activity|recruiter-performance|ai-accuracy&months=3|6|12|24
 *
 * `type=live` returns today's counters (registrations, applications, jobs, logins,
 * interviews, offers) for the auto-refreshing strip on the Reports page.
 *
 * The monthly reports bucket rows in the application (one query per metric, up to three
 * per report) instead of running per-month counts — a 24-month report is now a handful
 * of queries instead of ~100, so it answers in well under a second even on a remote
 * database. Every response is no-store: figures are never cached, always as of now.
 */

import { requireAuth, ADMIN_ROLES } from '@/lib/auth-helpers'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { format, subMonths, startOfMonth, endOfMonth } from 'date-fns'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

const REPORT_TYPES = ['live', 'revenue', 'growth', 'user-activity', 'company-activity', 'recruiter-performance', 'ai-accuracy'] as const

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(req.url)
  const type = searchParams.get('type') || 'revenue'
  const monthsStr = searchParams.get('months') || '6'
  const months = Math.min(parseInt(monthsStr, 10) || 6, 24)

  if (!(REPORT_TYPES as readonly string[]).includes(type)) {
    return NextResponse.json({ error: 'Invalid report type' }, { status: 400, headers: NO_STORE })
  }

  try {
    switch (type) {
      case 'live': return NextResponse.json(await getLiveCounters(), { headers: NO_STORE })
      case 'revenue': return NextResponse.json(await safeReport('revenue', 'Revenue Report', () => getRevenueReport(months)), { headers: NO_STORE })
      case 'growth': return NextResponse.json(await safeReport('growth', 'Platform Growth', () => getGrowthReport(months)), { headers: NO_STORE })
      case 'user-activity': return NextResponse.json(await safeReport('user-activity', 'User Activity', () => getUserActivityReport(months)), { headers: NO_STORE })
      case 'company-activity': return NextResponse.json(await safeReport('company-activity', 'Company Hiring Activity', () => getCompanyActivityReport(months)), { headers: NO_STORE })
      case 'recruiter-performance': return NextResponse.json(await safeReport('recruiter-performance', 'Top Recruiter Performance', getRecruiterPerformanceReport), { headers: NO_STORE })
      case 'ai-accuracy': return NextResponse.json(await safeReport('ai-accuracy', 'AI Matching & Evaluation Accuracy', getAiAccuracyReport), { headers: NO_STORE })
      default: return NextResponse.json({ error: 'Invalid report type' }, { status: 400, headers: NO_STORE })
    }
  } catch (error: unknown) {
    console.error('[admin/reports] GET error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to generate report' },
      { status: 500, headers: NO_STORE }
    )
  }
}

/**
 * One broken table (missing migration, database hiccup) must not blank the whole page:
 * the report degrades to an empty payload with a visible `error` the UI shows.
 */
async function safeReport(type: string, title: string, build: () => Promise<Omit<ReportPayload, 'type' | 'title'>>): Promise<ReportPayload> {
  try {
    return { type, title, ...(await build()) }
  } catch (error) {
    console.error(`[admin/reports] ${type} failed:`, error)
    return {
      type,
      title,
      data: [],
      summary: {},
      error: 'This report could not be read from the database just now (missing table or database error) — check the server logs and refresh in a minute.',
    }
  }
}

interface ReportPayload {
  type: string
  title: string
  data: unknown[]
  summary: Record<string, string | number>
  error?: string
}

// ─── Month bucketing ──────────────────────────────────────────────

interface MonthWindow { start: Date; end: Date; key: string }

function monthWindows(months: number): MonthWindow[] {
  const now = new Date()
  const windows: MonthWindow[] = []
  for (let i = months - 1; i >= 0; i--) {
    const start = startOfMonth(subMonths(now, i))
    windows.push({ start, end: endOfMonth(subMonths(now, i)), key: format(start, 'MMM yyyy') })
  }
  return windows
}

function emptyBuckets(windows: MonthWindow[]) {
  return windows.map((w) => ({ key: w.key, start: w.start, end: w.end, count: 0 }))
}

function countDates(buckets: Array<{ start: Date; end: Date; count: number }>, dates: Array<Date | null>) {
  for (const date of dates) {
    if (!date) continue
    const bucket = buckets.find((b) => date >= b.start && date <= b.end)
    if (bucket) bucket.count += 1
  }
}

/** Loads only the date column of a table for the whole window — one query, bucketed in JS. */
async function loadDates(table: 'user' | 'job' | 'application' | 'corporateProfile' | 'analyticsEvent', field: string, from: Date) {
  if (table === 'user') return (await db.user.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true } })).map((r) => r.createdAt)
  if (table === 'job') return (await db.job.findMany({ where: { postedDate: { gte: from } }, select: { postedDate: true } })).map((r) => r.postedDate)
  if (table === 'application') return (await db.application.findMany({ where: { appliedDate: { gte: from } }, select: { appliedDate: true } })).map((r) => r.appliedDate)
  if (table === 'corporateProfile') return (await db.corporateProfile.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true } })).map((r) => r.createdAt)
  return (await db.analyticsEvent.findMany({ where: { eventType: 'login', timestamp: { gte: from } }, select: { timestamp: true } })).map((r) => r.timestamp)
}

// ─── Reports ──────────────────────────────────────────────────────

/** Revenue comes from real Subscription rows only (plan price for every subscription whose billing period overlapped the month). Nothing is estimated. */
async function getRevenueReport(months: number) {
  const windows = monthWindows(months)
  const from = windows[0].start
  const buckets = emptyBuckets(windows)

  const [applicationDates, offerDates, subscriptions] = await Promise.all([
    loadDates('application', 'appliedDate', from),
    db.offer.findMany({ where: { createdAt: { gte: from } }, select: { createdAt: true } }).then((rows) => rows.map((r) => r.createdAt)),
    db.subscription.findMany({ include: { plan: { select: { price: true } } } }),
  ])
  countDates(buckets, applicationDates)
  const offerBuckets = emptyBuckets(windows)
  countDates(offerBuckets, offerDates)

  const data = buckets.map((bucket, i) => ({
    label: bucket.key,
    applications: bucket.count,
    offers: offerBuckets[i].count,
    subscriptionRevenue: subscriptions
      .filter((s) => s.currentPeriodStart <= bucket.end && s.currentPeriodEnd >= bucket.start && s.status !== 'canceled')
      .reduce((sum, s) => sum + (s.plan?.price || 0), 0),
  }))

  const totalSubscriptionRevenue = data.reduce((sum, d) => sum + d.subscriptionRevenue, 0)
  const totalApplications = data.reduce((sum, d) => sum + d.applications, 0)
  const totalOffers = data.reduce((sum, d) => sum + d.offers, 0)

  return {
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
  const windows = monthWindows(months)
  const from = windows[0].start
  const userBuckets = emptyBuckets(windows)
  const jobBuckets = emptyBuckets(windows)
  const applicationBuckets = emptyBuckets(windows)

  const [userDates, jobDates, applicationDates] = await Promise.all([
    loadDates('user', 'createdAt', from),
    loadDates('job', 'postedDate', from),
    loadDates('application', 'appliedDate', from),
  ])
  countDates(userBuckets, userDates)
  countDates(jobBuckets, jobDates)
  countDates(applicationBuckets, applicationDates)

  const data = windows.map((w, i) => ({
    label: w.key,
    users: userBuckets[i].count,
    jobs: jobBuckets[i].count,
    applications: applicationBuckets[i].count,
  }))

  const [totalUsers, totalJobs, totalApplications] = await Promise.all([
    db.user.count(), db.job.count(), db.application.count(),
  ])

  return { data, summary: { totalUsers, totalJobs, totalApplications } }
}

async function getUserActivityReport(months: number) {
  const windows = monthWindows(months)
  const from = windows[0].start
  const newBuckets = emptyBuckets(windows)
  const activeBuckets = emptyBuckets(windows)
  const loginBuckets = emptyBuckets(windows)

  const [createdAtDates, lastLoginDates, loginEventDates] = await Promise.all([
    loadDates('user', 'createdAt', from),
    db.user.findMany({ where: { lastLoginAt: { gte: from } }, select: { lastLoginAt: true } }).then((rows) => rows.map((r) => r.lastLoginAt)),
    loadDates('analyticsEvent', 'timestamp', from),
  ])
  countDates(newBuckets, createdAtDates)
  countDates(activeBuckets, lastLoginDates)
  countDates(loginBuckets, loginEventDates)

  const data = windows.map((w, i) => ({
    label: w.key,
    newUsers: newBuckets[i].count,
    activeUsers: activeBuckets[i].count,
    loginEvents: loginBuckets[i].count,
  }))

  const totalUsers = await db.user.count()
  return {
    data,
    summary: {
      totalUsers,
      activeThisMonth: data.length > 0 ? data[data.length - 1].activeUsers : 0,
      newThisMonth: data.length > 0 ? data[data.length - 1].newUsers : 0,
    },
  }
}

async function getCompanyActivityReport(months: number) {
  const windows = monthWindows(months)
  const from = windows[0].start
  const companyBuckets = emptyBuckets(windows)
  const jobBuckets = emptyBuckets(windows)
  const applicationBuckets = emptyBuckets(windows)

  const [companyDates, jobDates, applicationDates] = await Promise.all([
    loadDates('corporateProfile', 'createdAt', from),
    loadDates('job', 'postedDate', from),
    loadDates('application', 'appliedDate', from),
  ])
  countDates(companyBuckets, companyDates)
  countDates(jobBuckets, jobDates)
  countDates(applicationBuckets, applicationDates)

  const data = windows.map((w, i) => ({
    label: w.key,
    newCompanies: companyBuckets[i].count,
    jobsPosted: jobBuckets[i].count,
    applicationsReceived: applicationBuckets[i].count,
  }))

  const [totalCompanies, verifiedCompanies, activeJobs] = await Promise.all([
    db.corporateProfile.count(),
    db.corporateProfile.count({ where: { isVerified: true } }),
    db.job.count({ where: { status: 'ACTIVE' } }),
  ])

  return { data, summary: { totalCompanies, verifiedCompanies, activeJobs } }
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
  const [sessionAverages, totalSessions, matchAverages] = await Promise.all([
    db.aiInterviewSession.aggregate({
      where: { status: 'completed' },
      _avg: { overallScore: true, communicationScore: true, technicalScore: true },
    }),
    db.aiInterviewSession.count({ where: { status: 'completed' } }),
    db.application.aggregate({ where: { aiMatchScore: { not: null } }, _avg: { aiMatchScore: true } }),
  ])

  const avgOverall = sessionAverages._avg.overallScore ?? 0
  const avgCommunication = sessionAverages._avg.communicationScore ?? 0
  const avgTechnical = sessionAverages._avg.technicalScore ?? 0
  const avgMatchScore = matchAverages._avg.aiMatchScore ?? 0

  return {
    data: [
      { metric: 'Overall Interview Score', value: avgOverall.toFixed(1), max: 100 },
      { metric: 'Communication Score', value: avgCommunication.toFixed(1), max: 100 },
      { metric: 'Technical Score', value: avgTechnical.toFixed(1), max: 100 },
      { metric: 'Job Match Accuracy', value: avgMatchScore.toFixed(1), max: 100 },
      { metric: 'Sessions Completed', value: String(totalSessions), max: null as number | null },
    ],
    summary: {
      totalSessions,
      avgOverallScore: avgOverall.toFixed(1),
      avgMatchScore: avgMatchScore.toFixed(1),
    },
  }
}

/** Today's counters — the Reports page polls this every minute. */
async function getLiveCounters() {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)
  const endOfDay = new Date(startOfDay)
  endOfDay.setDate(endOfDay.getDate() + 1)

  const [newUsers, newJobs, applications, loginEvents, interviewsToday, offers] = await Promise.all([
    db.user.count({ where: { createdAt: { gte: startOfDay } } }),
    db.job.count({ where: { postedDate: { gte: startOfDay } } }),
    db.application.count({ where: { appliedDate: { gte: startOfDay } } }),
    db.analyticsEvent.count({ where: { eventType: 'login', timestamp: { gte: startOfDay } } }),
    db.interview.count({ where: { scheduledAt: { gte: startOfDay, lt: endOfDay } } }).catch(() => -1),
    db.offer.count({ where: { createdAt: { gte: startOfDay } } }),
  ])

  return {
    type: 'live',
    title: 'Today, live',
    date: format(new Date(), 'EEE d MMM yyyy'),
    data: [],
    summary: { newUsers, newJobs, applications, loginEvents, interviewsToday, offers },
  }
}
