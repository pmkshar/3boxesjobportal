/**
 * Analytics API (administrators) — figures for the Analytics page (/admin/analytics).
 *
 *   GET /api/admin/analytics?range=7|30|90          portal figures from the database
 *   GET /api/admin/analytics?range=30&google=1      the same, plus visitors from Google Analytics
 *
 * Periods are whole UTC days ending today. Google Analytics figures come from the GA4 Data API
 * with the service account saved under /admin/email; they are only requested when `google=1`,
 * so the portal figures never wait on Google.
 *
 * Auth: SUPER_ADMIN or ADMIN (bearer access token).
 */

import { NextRequest, NextResponse } from 'next/server'
import { SignJWT, importPKCS8 } from 'jose'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { ANALYTICS_EVENT_DDL, ANALYTICS_EVENT_INDEXES, withTable } from '@/lib/db-selfheal'
import { getSettings, type SiteSettings } from '@/lib/settings'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const RANGES = [7, 30, 90]
const DAY_MS = 24 * 60 * 60 * 1000
const GA_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
const GA_ENDPOINT = 'https://analyticsdata.googleapis.com/v1beta'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'

interface DayRow {
  date: string
  applications: number
  newUsers: number
  newJobs: number
  interviews: number
}

interface GoogleResult {
  status: 'ok' | 'not_configured' | 'error'
  error?: string
  totals?: { activeUsers: number; sessions: number; screenPageViews: number }
  series?: Array<{ date: string; activeUsers: number; sessions: number; screenPageViews: number }>
  channels?: Array<{ channel: string; sessions: number }>
}

const dayKey = (date: Date) => date.toISOString().slice(0, 10)

/** A missing table or column must not take the whole page down — that figure is reported as empty. */
async function safe<T>(query: Promise<T>, fallback: T): Promise<T> {
  try {
    return await query
  } catch (error) {
    console.error('[api/admin/analytics] A query failed and is reported as empty:', error)
    return fallback
  }
}

function buildSeries(from: Date, days: number) {
  const series: DayRow[] = []
  const index = new Map<string, DayRow>()
  for (let offset = 0; offset < days; offset++) {
    const row: DayRow = { date: dayKey(new Date(from.getTime() + offset * DAY_MS)), applications: 0, newUsers: 0, newJobs: 0, interviews: 0 }
    series.push(row)
    index.set(row.date, row)
  }
  return { series, index }
}

function fill(index: Map<string, DayRow>, dates: Date[], column: 'applications' | 'newUsers' | 'newJobs' | 'interviews', from: Date) {
  for (const value of dates) {
    if (value < from) continue
    const row = index.get(dayKey(value))
    if (row) row[column] += 1
  }
}

async function postJson(url: string, body: string, contentType: string, bearer?: string): Promise<Record<string, any>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const response = await fetch(url, {
      method: 'POST',
      body,
      headers: { 'Content-Type': contentType, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      signal: controller.signal,
    })
    const data: Record<string, any> = await response.json().catch(() => ({}))
    if (!response.ok) {
      const message = data?.error?.message || data?.error_description || data?.error
      throw new Error(typeof message === 'string' ? message : `Google answered with status ${response.status}`)
    }
    return data
  } finally {
    clearTimeout(timer)
  }
}

/** Visitors of the last `days` days from the GA4 property configured in the site settings. */
async function googleReport(settings: SiteSettings, from: Date): Promise<GoogleResult> {
  const propertyId = settings.gaPropertyId.trim()
  if (!propertyId || !settings.gaServiceAccountJson.trim()) return { status: 'not_configured' }

  let key: { client_email?: string; private_key?: string; token_uri?: string }
  try {
    key = JSON.parse(settings.gaServiceAccountJson)
  } catch {
    return { status: 'error', error: 'The saved service-account key is not valid JSON. Paste the file again under Email & Google.' }
  }
  if (!key?.client_email || !key?.private_key) {
    return { status: 'error', error: 'The saved service-account key has no client_email or private_key.' }
  }

  try {
    const now = Math.floor(Date.now() / 1000)
    const assertion = await new SignJWT({ scope: GA_SCOPE, iss: key.client_email, aud: key.token_uri || TOKEN_ENDPOINT, iat: now, exp: now + 3600 })
      .setProtectedHeader({ alg: 'PS256', typ: 'JWT' })
      .sign(await importPKCS8(key.private_key.replace(/\\n/g, '\n'), 'PS256'))
    const token = await postJson(
      key.token_uri || TOKEN_ENDPOINT,
      new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
      'application/x-www-form-urlencoded'
    )
    if (!token.access_token) throw new Error('Google did not return an access token for the service account.')

    const dateRanges = [{ startDate: dayKey(from), endDate: dayKey(new Date()) }]
    const endpoint = `${GA_ENDPOINT}/properties/${propertyId}:runReport`
    const bearer = String(token.access_token)
    const [daily, channels] = await Promise.all([
      postJson(endpoint, JSON.stringify({
        dateRanges,
        metrics: [{ name: 'activeUsers' }, { name: 'sessions' }, { name: 'screenPageViews' }],
        dimensions: [{ name: 'date' }],
        orderBys: [{ dimension: { dimensionName: 'date' } }],
      }), 'application/json', bearer),
      postJson(endpoint, JSON.stringify({
        dateRanges,
        metrics: [{ name: 'sessions' }],
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: 6,
      }), 'application/json', bearer),
    ])

    const totals = { activeUsers: 0, sessions: 0, screenPageViews: 0 }
    const series: NonNullable<GoogleResult['series']> = []
    for (const row of daily.rows || []) {
      const raw = String(row.dimensionValues?.[0]?.value || '')
      const [activeUsers, sessions, screenPageViews] = (row.metricValues || []).map((metric: { value?: string }) => Number(metric.value) || 0)
      const point = {
        date: raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : raw,
        activeUsers: activeUsers || 0,
        sessions: sessions || 0,
        screenPageViews: screenPageViews || 0,
      }
      totals.activeUsers += point.activeUsers
      totals.sessions += point.sessions
      totals.screenPageViews += point.screenPageViews
      series.push(point)
    }
    return {
      status: 'ok',
      totals,
      series,
      channels: (channels.rows || []).map((row: { dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }) => ({
        channel: String(row.dimensionValues?.[0]?.value || 'Other'),
        sessions: Number(row.metricValues?.[0]?.value) || 0,
      })),
    }
  } catch (error) {
    const message = error instanceof Error && error.name === 'AbortError'
      ? 'Google Analytics did not answer in time. Try again in a moment.'
      : error instanceof Error ? error.message : String(error)
    return { status: 'error', error: message }
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const requested = Number(request.nextUrl.searchParams.get('range'))
  const days = RANGES.includes(requested) ? requested : 30
  const withGoogle = request.nextUrl.searchParams.get('google') === '1'

  // Whole UTC days: [today - (days - 1) … today], compared with the equally long period before it.
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)
  const from = new Date(today.getTime() - (days - 1) * DAY_MS)
  const previousFrom = new Date(from.getTime() - days * DAY_MS)

  try {
    const settings = await getSettings()
    const inPeriod = { gte: from }
    const inPrevious = { gte: previousFrom, lt: from }
    const [
      byRole, newUserDates, previousUsers, newJobDates, previousJobs,
      applicationDates, previousApplications, interviewDates, previousInterviews,
      users, jobs, activeJobs, applications, interviews, hired, pendingOffers,
      applicationsByStatus, offersByStatus, topApplications, events,
    ] = await Promise.all([
      safe(db.user.groupBy({ by: ['role'], _count: { _all: true } }), []),
      safe(db.user.findMany({ where: { createdAt: inPeriod }, select: { createdAt: true } }), []),
      safe(db.user.count({ where: { createdAt: inPrevious } }), 0),
      safe(db.job.findMany({ where: { postedDate: inPeriod }, select: { postedDate: true } }), []),
      safe(db.job.count({ where: { postedDate: inPrevious } }), 0),
      safe(db.application.findMany({ where: { appliedDate: inPeriod }, select: { appliedDate: true } }), []),
      safe(db.application.count({ where: { appliedDate: inPrevious } }), 0),
      safe(db.interview.findMany({ where: { createdAt: inPeriod }, select: { createdAt: true } }), []),
      safe(db.interview.count({ where: { createdAt: inPrevious } }), 0),
      safe(db.user.count(), 0),
      safe(db.job.count(), 0),
      safe(db.job.count({ where: { status: 'ACTIVE' } }), 0),
      safe(db.application.count(), 0),
      safe(db.interview.count(), 0),
      safe(db.application.count({ where: { status: 'HIRED' } }), 0),
      safe(db.offer.count({ where: { status: 'pending' } }), 0),
      safe(db.application.groupBy({ by: ['status'], _count: { _all: true } }), []),
      safe(db.offer.groupBy({ by: ['status'], _count: { _all: true } }), []),
      safe(db.application.groupBy({ by: ['jobId'], _count: { _all: true }, orderBy: { _count: { jobId: 'desc' } }, take: 5 }), []),
      safe(withTable('AnalyticsEvent', ANALYTICS_EVENT_DDL, ANALYTICS_EVENT_INDEXES, () =>
        db.analyticsEvent.groupBy({
          by: ['eventType'],
          where: { timestamp: inPeriod },
          _count: { _all: true },
          orderBy: { _count: { eventType: 'desc' } },
          take: 8,
        })
      ), []),
    ] as const)

    const { series, index } = buildSeries(from, days)
    fill(index, newUserDates.map((row) => row.createdAt), 'newUsers', from)
    fill(index, newJobDates.map((row) => row.postedDate), 'newJobs', from)
    fill(index, applicationDates.map((row) => row.appliedDate), 'applications', from)
    fill(index, interviewDates.map((row) => row.createdAt), 'interviews', from)

    const jobIds = topApplications.map((row) => row.jobId)
    const jobRows = jobIds.length
      ? await safe(db.job.findMany({
          where: { id: { in: jobIds } },
          select: { id: true, title: true, corporate: { select: { companyName: true } } },
        }), [])
      : []

    const google = withGoogle ? await googleReport(settings, from) : undefined

    return NextResponse.json({
      range: days,
      period: { from: dayKey(from), to: dayKey(today), days },
      totals: {
        users,
        jobs,
        activeJobs,
        applications,
        interviews,
        hired,
        pendingOffers,
        byRole: byRole.map((row) => ({ role: String(row.role), count: row._count._all })),
      },
      previous: {
        applications: previousApplications,
        newUsers: previousUsers,
        newJobs: previousJobs,
        interviews: previousInterviews,
      },
      series,
      applicationsByStatus: applicationsByStatus.map((row) => ({ status: String(row.status), count: row._count._all })),
      offersByStatus: offersByStatus.map((row) => ({ status: String(row.status), count: row._count._all })),
      topJobs: topApplications.map((row) => {
        const job = jobRows.find((item) => item.id === row.jobId)
        return { id: row.jobId, title: job?.title || 'Deleted job', company: job?.corporate.companyName || '', applications: row._count._all }
      }),
      events: events.map((row) => ({ eventType: row.eventType, count: row._count._all })),
      tracking: {
        // The site tag is installed when either the Measurement ID or a Google tag (GTM-…) ID is saved.
        measurementId: Boolean(settings.gaMeasurementId.trim() || settings.gaGoogleTagId.trim()),
        configured: Boolean(settings.gaPropertyId.trim() && settings.gaServiceAccountJson.trim()),
      },
      google,
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/admin/analytics] Failed:', error)
    return NextResponse.json({ error: 'Analytics are temporarily unavailable. Please try again in a moment.' }, { status: 503, headers: NO_STORE })
  }
}
