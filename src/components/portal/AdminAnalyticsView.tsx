'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { apiErrorMessage, apiJson } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { AlertTriangle, BarChart3, Briefcase, CalendarCheck, CheckCircle2, ExternalLink, FileText, Loader2, UserPlus } from 'lucide-react'

interface AnalyticsData {
  range: number
  period: { from: string; to: string; days: number }
  totals: {
    users: number
    jobs: number
    activeJobs: number
    applications: number
    interviews: number
    hired: number
    pendingOffers: number
    byRole: Array<{ role: string; count: number }>
  }
  previous: { applications: number; newUsers: number; newJobs: number; interviews: number }
  series: Array<{ date: string; applications: number; newUsers: number; newJobs: number; interviews: number }>
  applicationsByStatus: Array<{ status: string; count: number }>
  offersByStatus: Array<{ status: string; count: number }>
  topJobs: Array<{ id: string; title: string; company: string; applications: number }>
  events: Array<{ eventType: string; count: number }>
  tracking: { measurementId: boolean; configured: boolean }
}

interface GoogleData {
  status: 'ok' | 'not_configured' | 'error'
  error?: string
  totals?: { activeUsers: number; sessions: number; screenPageViews: number }
  series?: Array<{ date: string; activeUsers: number; sessions: number; screenPageViews: number }>
  channels?: Array<{ channel: string; sessions: number }>
}

const RANGES = [7, 30, 90]
const GREEN = '#0E0E23'
const ORANGE = '#4d7cff'

const humanise = (value: string) =>
  value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())

function changeText(current: number, previous: number): string {
  if (previous === 0) return current > 0 ? 'First activity in this period' : 'No change'
  const percent = ((current - previous) / previous) * 100
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(0)}% vs previous period`
}

function Kpi({ label, value, change, icon: Icon, color }: { label: string; value: number; change: string; icon: LucideIcon; color: string }) {
  return (
    <Card className="border-[#E4E7F0]">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-[#7F839A] uppercase tracking-wide">{label}</p>
            <p className="text-2xl font-bold text-[#0E0E23] mt-1">{value.toLocaleString()}</p>
            <p className="text-xs text-[#7F839A] mt-1.5">{change}</p>
          </div>
          <div className="h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${color}14`, color }}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function Breakdown({ title, rows }: { title: string; rows: Array<{ label: string; count: number }> }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  return (
    <Card className="border-[#E4E7F0]">
      <CardHeader className="pb-3"><CardTitle className="text-base font-semibold text-[#0E0E23]">{title}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 ? (
          <p className="text-sm text-[#7F839A]">No data yet.</p>
        ) : rows.map((row) => {
          const percent = total > 0 ? Math.round((row.count / total) * 100) : 0
          return (
            <div key={row.label}>
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-[#0E0E23]">{row.label}</span>
                <span className="text-[#7F839A]">{row.count.toLocaleString()} · {percent}%</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-[#F3F4F6]">
                <div className="h-1.5 rounded-full" style={{ width: `${percent}%`, backgroundColor: GREEN }} />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

function GooglePanel({ range, data, loading, onRetry }: { range: number; data: GoogleData | null; loading: boolean; onRetry: () => void }) {
  if (loading) {
    return (
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-5 flex items-center gap-3 text-sm text-[#7F839A]">
          <Loader2 className="h-4 w-4 animate-spin" /> Asking Google Analytics for the last {range} days…
        </CardContent>
      </Card>
    )
  }
  if (!data) return null

  if (data.status === 'not_configured') {
    return (
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-5 text-sm text-[#0E0E23] space-y-2">
          <p className="font-semibold">Optional GA4 overlay not connected</p>
          <p>This widget adds Google Analytics 4 figures once connected. The portal&apos;s own live visitor tracking — sessions, pages, searches, countries — is on the <b>Google Analytics</b> page, and contains no sample or placeholder data.</p>
          <Link href="/email" className="inline-flex items-center gap-1 font-medium" style={{ color: GREEN }}>
            Open the Google settings <ExternalLink className="h-4 w-4" />
          </Link>
        </CardContent>
      </Card>
    )
  }

  if (data.status === 'error' || !data.totals) {
    return (
      <Card className="border-amber-200 bg-amber-50">
        <CardContent className="p-5 text-sm text-amber-900 space-y-3">
          <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Google Analytics could not be read</p>
          <p>{data.error}</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" className="border-amber-300 text-amber-900 hover:bg-amber-100" onClick={onRetry}>Try again</Button>
            <Link href="/email" className="inline-flex items-center font-medium underline">Check the Google settings</Link>
          </div>
        </CardContent>
      </Card>
    )
  }

  const channels = data.channels || []
  const chart = (data.series || []).map((point) => ({ date: point.date.slice(5), Sessions: point.sessions, 'Active users': point.activeUsers }))

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="border-[#E4E7F0] lg:col-span-3">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-blue-600" /> Google Analytics — last {range} days
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Active users', value: data.totals.activeUsers },
              { label: 'Sessions', value: data.totals.sessions },
              { label: 'Page views', value: data.totals.screenPageViews },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-[#E4E7F0] bg-[#F6F9FB] p-3 text-center">
                <p className="text-xl font-bold text-[#0E0E23]">{item.value.toLocaleString()}</p>
                <p className="text-xs text-[#7F839A]">{item.label}</p>
              </div>
            ))}
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E7F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7F839A' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#7F839A' }} allowDecimals={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Sessions" stackId="a" fill={GREEN} radius={[4, 4, 0, 0]} />
                <Bar dataKey="Active users" stackId="a" fill={ORANGE} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
      <div className="lg:col-span-2">
        <Breakdown title="Sessions by traffic source" rows={channels.map((row) => ({ label: row.channel, count: row.sessions }))} />
      </div>
    </div>
  )
}

/** Analytics page of the admin application (/admin/analytics): portal activity plus Google Analytics. */
export function AdminAnalyticsView() {
  const [range, setRange] = useState(30)
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [error, setError] = useState('')
  const [google, setGoogle] = useState<GoogleData | null>(null)
  const [googleLoading, setGoogleLoading] = useState(false)
  const requestId = useRef(0)

  const loadGoogle = useCallback(async (days: number, id: number) => {
    setGoogleLoading(true)
    try {
      const result = await apiJson<{ google?: GoogleData }>(`/api/admin/analytics?range=${days}&google=1`)
      if (id === requestId.current) setGoogle(result.google || { status: 'error', error: 'Google Analytics returned no data.' })
    } catch (err) {
      if (id === requestId.current) setGoogle({ status: 'error', error: apiErrorMessage(err, 'Could not read Google Analytics') })
    } finally {
      if (id === requestId.current) setGoogleLoading(false)
    }
  }, [])

  const load = useCallback(async (days: number, withGoogle: boolean) => {
    const id = ++requestId.current
    setData(null)
    setError('')
    setGoogle(null)
    try {
      const result = await apiJson<AnalyticsData>(`/api/admin/analytics?range=${days}`)
      if (id !== requestId.current) return
      setData(result)
      if (withGoogle) void loadGoogle(days, id)
    } catch (err) {
      if (id === requestId.current) setError(apiErrorMessage(err, 'Could not load the analytics'))
    }
  }, [loadGoogle])

  useEffect(() => {
    void load(range, true)
  }, [range, load])

  const sum = (key: 'applications' | 'newUsers' | 'newJobs' | 'interviews') =>
    (data?.series || []).reduce((total, row) => total + row[key], 0)

  const chart = (data?.series || []).map((row) => ({ date: row.date.slice(5), Applications: row.applications, 'New users': row.newUsers }))

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">Analytics</h2>
          <p className="text-sm text-[#7F839A]">
            {data ? `Portal activity from ${data.period.from} to ${data.period.to}, compared with the ${data.range} days before.` : 'Portal activity and Google Analytics.'}
          </p>
        </div>
        <div className="flex gap-2">
          {RANGES.map((days) => (
            <button key={days} type="button" onClick={() => setRange(days)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                range === days ? 'bg-[#0E0E23] text-white' : 'bg-white text-[#7F839A] hover:text-[#0E0E23] border border-[#E4E7F0]'
              }`}>
              {days} days
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-28 rounded-xl" />)}
          <Skeleton className="h-72 rounded-xl col-span-2 lg:col-span-4" />
        </div>
      ) : (
        <>
          {data.tracking.measurementId ? (
            <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
              <p>The Google Analytics tag is added to every page, so visits are being recorded in your Google Analytics property.</p>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-semibold">Google Analytics is not installed on the website yet</p>
                <p className="mt-0.5">
                  Add the Measurement ID (G-…) or Google tag ID (GTM-…) under{' '}
                  <Link href="/email" className="font-medium underline">Email &amp; Google</Link> and every page starts reporting visits.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi label="Applications" value={sum('applications')} change={changeText(sum('applications'), data.previous.applications)} icon={FileText} color={GREEN} />
            <Kpi label="New users" value={sum('newUsers')} change={changeText(sum('newUsers'), data.previous.newUsers)} icon={UserPlus} color="#0D9488" />
            <Kpi label="Jobs posted" value={sum('newJobs')} change={changeText(sum('newJobs'), data.previous.newJobs)} icon={Briefcase} color={ORANGE} />
            <Kpi label="Interviews scheduled" value={sum('interviews')} change={changeText(sum('interviews'), data.previous.interviews)} icon={CalendarCheck} color="#2563EB" />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total users', value: data.totals.users, note: data.totals.byRole.map((row) => `${humanise(row.role)}: ${row.count}`).join(' · ') },
              { label: 'Active jobs', value: data.totals.activeJobs, note: `of ${data.totals.jobs} jobs in total` },
              { label: 'Hired', value: data.totals.hired, note: `of ${data.totals.applications} applications` },
              { label: 'Offers awaiting an answer', value: data.totals.pendingOffers, note: `${data.totals.interviews} interviews in total` },
            ].map((item) => (
              <Card key={item.label} className="border-[#E4E7F0]">
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-[#7F839A] uppercase tracking-wide">{item.label}</p>
                  <p className="text-xl font-bold text-[#0E0E23] mt-1">{item.value.toLocaleString()}</p>
                  <p className="text-xs text-[#7F839A] mt-1">{item.note}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="border-[#E4E7F0]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#0E0E23]" /> Daily activity
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E7F0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7F839A' }} interval="preserveStartEnd" />
                    <YAxis tick={{ fontSize: 11, fill: '#7F839A' }} allowDecimals={false} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Applications" fill={GREEN} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="New users" fill={ORANGE} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Breakdown title="Applications by status" rows={data.applicationsByStatus.map((row) => ({ label: humanise(row.status), count: row.count }))} />
            <Breakdown title="Offers by status" rows={data.offersByStatus.map((row) => ({ label: humanise(row.status), count: row.count }))} />
            <Breakdown title="Recorded events" rows={data.events.map((row) => ({ label: humanise(row.eventType), count: row.count }))} />
          </div>

          <Card className="border-[#E4E7F0]">
            <CardHeader className="pb-3"><CardTitle className="text-base font-semibold text-[#0E0E23]">Most applied jobs</CardTitle></CardHeader>
            <CardContent>
              {data.topJobs.length === 0 ? (
                <p className="text-sm text-[#7F839A]">No applications yet.</p>
              ) : (
                <ul className="divide-y divide-[#E4E7F0]">
                  {data.topJobs.map((job) => (
                    <li key={job.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                      <span className="min-w-0">
                        <Link href={`/jobs/${job.id}`} className="font-medium text-[#0E0E23] hover:underline">{job.title}</Link>
                        {job.company && <span className="text-[#7F839A]"> · {job.company}</span>}
                      </span>
                      <span className="shrink-0 text-[#7F839A]">{job.applications} {job.applications === 1 ? 'application' : 'applications'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <GooglePanel
            range={range}
            data={google}
            loading={googleLoading}
            onRetry={() => void loadGoogle(range, ++requestId.current)}
          />
        </>
      )}
    </div>
  )
}
