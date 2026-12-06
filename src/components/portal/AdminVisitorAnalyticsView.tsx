'use client'

/**
 * Admin → "Google Analytics" (sidemenu) — the visitor dashboard:
 * daily visits, per-page views, searches, registered users and where they
 * come from (country/city). Data is first-party (PageView table) always, and
 * merged with the GA4 Data API when a property + service account are saved in
 * Settings → Email & Google.
 */

import { useCallback, useEffect, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Loader2, MapPin, MousePointerClick, Search, Users } from 'lucide-react'
import { apiFetch } from '@/lib/api-client'

type Bucket = { label: string; count: number }

interface VisitorsPayload {
  range: { days: number; from: string; to: string }
  firstParty: {
    todaySessions: number
    totalSessions: number
    totalViews: number
    daily: Array<{ date: string; sessions: number }>
    topPages: Bucket[]
    searches: Bucket[]
    countries: Bucket[]
    cities: Bucket[]
  }
  users: { total: number; newLast7Days: number; byCountry: Bucket[] }
  google: {
    status: 'ok' | 'not_configured'
    totals?: { screenPageViews: number; sessions: number; activeUsers: number }
    pages?: Bucket[]
    countries?: Bucket[]
    cities?: Bucket[]
    searches?: Bucket[]
  }
}

const RANGES = [7, 30, 90]

function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {icon}
        {label}
      </div>
      <p className="mt-2 text-2xl font-black text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}

function BucketTable({ title, rows, unit }: { title: string; rows: Bucket[]; unit: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <p className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-700">{title}</p>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-xs text-slate-400">No data in this period yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((row) => (
            <li key={row.label} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="truncate pr-3 text-slate-600">{row.label}</span>
              <span className="shrink-0 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-700">
                {row.count.toLocaleString()} {unit}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function AdminVisitorAnalyticsView() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState<VisitorsPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async (range: number) => {
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch(`/api/admin/analytics/visitors?days=${range}`)
      if (!res.ok) throw new Error('Could not load analytics — try again')
      setData(await res.json())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load analytics')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load(days) }, [days, load])

  const fp = data?.firstParty

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900">Google Analytics</h1>
          <p className="text-sm text-slate-500">Daily visits, pages, searches and where your visitors are — live data tracked directly on 3boxesjobs.com.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden /> Live — tracked on this site
          </span>
          {data?.google.status === 'ok' && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-700">
              GA4 connected
            </span>
          )}
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => setDays(r)}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${days === r ? 'bg-blue-700 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
            >
              {r}d
            </button>
          ))}
          <button onClick={() => load(days)} className="ml-1 rounded-md px-2 py-1.5 text-slate-400 hover:bg-slate-100" title="Refresh">
            <Loader2 className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          </div>
        </div>
      </div>

      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
      {loading && !data && (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading analytics…
        </div>
      )}

      {fp && data && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={<MousePointerClick className="h-3.5 w-3.5" />} label="Visits today" value={fp.todaySessions.toLocaleString()} hint={`${fp.totalViews.toLocaleString()} page views in range`} />
            <Stat icon={<Users className="h-3.5 w-3.5" />} label={`Sessions (${days}d)`} value={fp.totalSessions.toLocaleString()} hint="Unique visitor sessions" />
            <Stat icon={<Users className="h-3.5 w-3.5" />} label="Registered users" value={data.users.total.toLocaleString()} hint={`+${data.users.newLast7Days.toLocaleString()} in the last 7 days`} />
            <Stat
              icon={<MapPin className="h-3.5 w-3.5" />}
              label="Top country"
              value={fp.countries[0]?.label ?? '—'}
              hint={fp.countries[0] ? `${fp.countries[0].count} sessions` : 'No geo data yet'}
            />
          </div>

          {/* Daily visits */}
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="mb-3 text-sm font-bold text-slate-700">Daily visits — sessions per day ({data.range.from} → {data.range.to})</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fp.daily}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickFormatter={(v: string) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip formatter={(value) => [`${value} sessions`, 'Visits']} />
                  <Bar dataKey="sessions" fill="#002BFF" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* GA4 overlay — rendered only when a property is actually connected */}
          {data.google.status === 'ok' && data.google.totals && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat icon={<MousePointerClick className="h-3.5 w-3.5" />} label="GA4 page views" value={data.google.totals.screenPageViews.toLocaleString()} hint="Google Analytics 4, live" />
              <Stat icon={<Users className="h-3.5 w-3.5" />} label="GA4 sessions" value={data.google.totals.sessions.toLocaleString()} hint="Google Analytics 4, live" />
              <Stat icon={<Users className="h-3.5 w-3.5" />} label="GA4 active users" value={data.google.totals.activeUsers.toLocaleString()} hint="Google Analytics 4, live" />
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <BucketTable title="Most visited pages" rows={fp.topPages} unit="views" />
            <BucketTable title="What visitors searched" rows={fp.searches} unit="searches" />
            <BucketTable title="Visitors by country" rows={fp.countries} unit="sessions" />
            <BucketTable title="Visitors by city" rows={fp.cities} unit="sessions" />
            <BucketTable title="Registered users by sign-in country" rows={data.users.byCountry} unit="users" />
            {data.google.status === 'ok' && <BucketTable title="GA4 — top pages" rows={data.google.pages ?? []} unit="views" />}
          </div>

          {data.google.status !== 'ok' && (
            <p className="text-xs text-slate-400">
              Optional GA4 overlay not connected (Settings → Email &amp; Google). Every figure on this page is live first-party
              tracking recorded on 3boxesjobs.com — no sample or placeholder data.
            </p>
          )}
        </>
      )}
    </div>
  )
}
