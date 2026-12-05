/**
 * Visitor analytics for the admin "Google Analytics" page.
 *
 *   GET /api/admin/analytics/visitors?days=30
 *
 * Two sources, merged into one dashboard payload:
 *  1. First-party PageView table (always on): daily sessions, top pages,
 *     searches, visitors by country/city — via Vercel geo headers.
 *  2. Google Analytics 4 Data API (when the property + service account are
 *     configured in Settings): the same reports straight from Google.
 * Plus account stats: total registered users and where they sign in from.
 * Auth: SUPER_ADMIN or ADMIN (bearer access token).
 */

import { NextRequest, NextResponse } from 'next/server'
import { SignJWT, importPKCS8 } from 'jose'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { getSettings, type SiteSettings } from '@/lib/settings'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const GA_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
const GA_ENDPOINT = 'https://analyticsdata.googleapis.com/v1beta'
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token'

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10)
}

async function postJson(url: string, body: string, contentType: string, bearer?: string, timeoutMs = 15000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': contentType, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body,
      signal: controller.signal,
    })
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function gaToken(settings: SiteSettings): Promise<string | null> {
  if (!settings.gaPropertyId?.trim() || !settings.gaServiceAccountJson?.trim()) return null
  try {
    const key = JSON.parse(settings.gaServiceAccountJson)
    if (!key?.client_email || !key?.private_key) return null
    const now = Math.floor(Date.now() / 1000)
    const assertion = await new SignJWT({ scope: GA_SCOPE, iss: key.client_email, aud: key.token_uri || TOKEN_ENDPOINT, iat: now, exp: now + 3600 })
      .setProtectedHeader({ alg: 'PS256', typ: 'JWT' })
      .sign(await importPKCS8(key.private_key.replace(/\\n/g, '\n'), 'PS256'))
    const token = await postJson(
      key.token_uri || TOKEN_ENDPOINT,
      new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
      'application/x-www-form-urlencoded',
    )
    return token.access_token ? String(token.access_token) : null
  } catch {
    return null
  }
}

async function gaRun(bearer: string, propertyId: string, from: Date, dimension: string, metric = 'screenPageViews', limit = 10) {
  try {
    const data = await postJson(
      `${GA_ENDPOINT}/properties/${propertyId}:runReport`,
      JSON.stringify({
        dateRanges: [{ startDate: dayKey(from), endDate: dayKey(new Date()) }],
        metrics: [{ name: metric }],
        dimensions: [{ name: dimension }],
        orderBys: [{ metric: { metricName: metric }, desc: true }],
        limit,
      }),
      'application/json',
      bearer,
    )
    return (data.rows || []).map((row: { dimensionValues?: Array<{ value?: string }>; metricValues?: Array<{ value?: string }> }) => ({
      label: String(row.dimensionValues?.[0]?.value || '—'),
      count: Number(row.metricValues?.[0]?.value) || 0,
    }))
  } catch {
    return []
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const days = Math.min(90, Math.max(7, Number(request.nextUrl.searchParams.get('days')) || 30))
  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  // ── First-party ──────────────────────────────────────────────
  let views: Array<{ path: string; sessionId: string; searchQuery: string | null; country: string | null; city: string | null; createdAt: Date }> = []
  try {
    views = await db.pageView.findMany({
      where: { createdAt: { gte: from } },
      select: { path: true, sessionId: true, searchQuery: true, country: true, city: true, createdAt: true },
    })
  } catch (error) {
    console.error('[analytics/visitors] pageView fetch failed:', error instanceof Error ? error.message : error)
  }

  const dayMap = new Map<string, Set<string>>()
  const pageMap = new Map<string, number>()
  const searchMap = new Map<string, number>()
  const countryMap = new Map<string, Set<string>>()
  const cityMap = new Map<string, Set<string>>()
  const sessions = new Set<string>()

  for (const v of views) {
    const day = dayKey(new Date(v.createdAt))
    if (!dayMap.has(day)) dayMap.set(day, new Set())
    dayMap.get(day)!.add(v.sessionId)
    sessions.add(v.sessionId)
    pageMap.set(v.path, (pageMap.get(v.path) ?? 0) + 1)
    if (v.searchQuery?.trim()) searchMap.set(v.searchQuery.trim(), (searchMap.get(v.searchQuery.trim()) ?? 0) + 1)
    const country = v.country || 'Unknown'
    if (!countryMap.has(country)) countryMap.set(country, new Set())
    countryMap.get(country)!.add(v.sessionId)
    if (v.city) {
      const key = `${v.city}, ${country}`
      if (!cityMap.has(key)) cityMap.set(key, new Set())
      cityMap.get(key)!.add(v.sessionId)
    }
  }

  // Fill the daily series so the chart has no gaps
  const daily: Array<{ date: string; sessions: number }> = []
  for (let i = days - 1; i >= 0; i--) {
    const date = dayKey(new Date(Date.now() - i * 24 * 60 * 60 * 1000))
    daily.push({ date, sessions: dayMap.get(date)?.size ?? 0 })
  }

  const top = (map: Map<string, number>, n: number) =>
    [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([label, count]) => ({ label, count }))
  const bySessions = (map: Map<string, Set<string>>, n: number) =>
    [...map.entries()].map(([label, set]) => ({ label, count: set.size })).sort((a, b) => b.count - a.count).slice(0, n)

  // ── Registered users ─────────────────────────────────────────
  let totalUsers = 0
  let newUsers7d = 0
  let usersByCountry: Array<{ label: string; count: number }> = []
  try {
    totalUsers = await db.user.count()
    newUsers7d = await db.user.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } } })
    const grouped = await db.user.groupBy({ by: ['lastLoginCountry'], _count: { _all: true } })
    usersByCountry = grouped
      .map((g) => ({ label: g.lastLoginCountry || 'Unknown', count: g._count._all }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
  } catch (error) {
    console.error('[analytics/visitors] user stats failed:', error instanceof Error ? error.message : error)
  }

  // ── GA4 (bonus layer, may be not_configured) ─────────────────
  let ga: {
    status: 'ok' | 'not_configured'
    totals?: { screenPageViews: number; sessions: number; activeUsers: number }
    pages?: Array<{ label: string; count: number }>
    countries?: Array<{ label: string; count: number }>
    cities?: Array<{ label: string; count: number }>
    searches?: Array<{ label: string; count: number }>
  } = { status: 'not_configured' }
  try {
    const settings = await getSettings()
    const bearer = await gaToken(settings)
    const propertyId = settings.gaPropertyId?.trim()
    if (bearer && propertyId) {
      const dateRanges = [{ startDate: dayKey(from), endDate: dayKey(new Date()) }]
      const totalsRaw = await postJson(
        `${GA_ENDPOINT}/properties/${propertyId}:runReport`,
        JSON.stringify({ dateRanges, metrics: [{ name: 'screenPageViews' }, { name: 'sessions' }, { name: 'activeUsers' }] }),
        'application/json',
        bearer,
      )
      const tv = totalsRaw.rows?.[0]?.metricValues || []
      const [pages, countries, cities, searches] = await Promise.all([
        gaRun(bearer, propertyId, from, 'pagePath'),
        gaRun(bearer, propertyId, from, 'country'),
        gaRun(bearer, propertyId, from, 'city'),
        gaRun(bearer, propertyId, from, 'searchTerm', 'searchTermSessions', 10).catch(() => gaRun(bearer, propertyId, from, 'pagePath')),
      ])
      ga = {
        status: 'ok',
        totals: { screenPageViews: Number(tv[0]?.value) || 0, sessions: Number(tv[1]?.value) || 0, activeUsers: Number(tv[2]?.value) || 0 },
        pages, countries, cities, searches,
      }
    }
  } catch (error) {
    console.error('[analytics/visitors] GA4 layer failed:', error instanceof Error ? error.message : error)
  }

  const today = dayMap.get(dayKey(new Date()))?.size ?? 0

  return NextResponse.json({
    range: { days, from: dayKey(from), to: dayKey(new Date()) },
    firstParty: {
      todaySessions: today,
      totalSessions: sessions.size,
      totalViews: views.length,
      daily,
      topPages: top(pageMap, 12),
      searches: top(searchMap, 15),
      countries: bySessions(countryMap, 10),
      cities: bySessions(cityMap, 10),
    },
    users: { total: totalUsers, newLast7Days: newUsers7d, byCountry: usersByCountry },
    google: ga,
  }, { headers: NO_STORE })
}
