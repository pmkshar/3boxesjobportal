'use client'

import { useCallback, useEffect, useState } from 'react'
import { useAuthStore } from '@/lib/store'
import { apiErrorMessage, apiJson } from '@/lib/api-client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { CalendarClock, ExternalLink, Inbox, Video } from 'lucide-react'
import { OfferManager } from './OfferManager'

type Tab = 'interviews' | 'offers'

interface ScheduledInterview {
  id: string
  type: string
  status: string
  scheduledAt: string
  duration: number
  meetingLink: string | null
  meetingType: string | null
  notes: string | null
  application: {
    job: { id: string; title: string; corporate: { companyName: string; companyLogo: string | null } }
  } | null
}

const STATUS_LABELS: Record<string, string> = {
  scheduled: 'Scheduled',
  rescheduled: 'Rescheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const STATUS_STYLES: Record<string, string> = {
  scheduled: 'bg-blue-50 text-blue-700 border-blue-200',
  rescheduled: 'bg-amber-50 text-amber-700 border-amber-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
}

function formatWhen(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/** Tab requested by the URL (?tab=offers), so alert links can open the right list. */
function tabFromUrl(): Tab {
  if (typeof window === 'undefined') return 'interviews'
  return new URLSearchParams(window.location.search).get('tab') === 'offers' ? 'offers' : 'interviews'
}

export function CandidateScheduleView() {
  const user = useAuthStore((state) => state.user)
  const [tab, setTab] = useState<Tab>(tabFromUrl)
  const [interviews, setInterviews] = useState<ScheduledInterview[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    setTab(tabFromUrl())
  }, [])

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    setError('')
    try {
      const data = await apiJson<{ interviews?: ScheduledInterview[] }>('/api/interviews')
      setInterviews(Array.isArray(data.interviews) ? data.interviews : [])
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load your interviews'))
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    load()
  }, [load])

  const selectTab = (next: Tab) => {
    setTab(next)
    // The tab is part of the URL, so the page can be bookmarked and reached from an alert.
    const url = next === 'offers' ? '/candidate/schedule?tab=offers' : '/candidate/schedule'
    window.history.replaceState(window.history.state, '', url)
  }

  const now = Date.now()
  const isActive = (interview: ScheduledInterview) =>
    interview.status !== 'cancelled' && interview.status !== 'completed' && new Date(interview.scheduledAt).getTime() >= now
  const upcoming = interviews.filter(isActive)
  const past = interviews.filter((interview) => !isActive(interview))

  const tabClass = (value: Tab) =>
    `rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
      tab === value
        ? 'bg-[var(--theme-primary)] text-white'
        : 'bg-white text-[#66789C] hover:text-[#0f172a] border border-[#E4E8EC]'
    }`

  const renderInterview = (interview: ScheduledInterview) => {
    const joinable = interview.meetingLink && /^https?:\/\//i.test(interview.meetingLink)
    return (
      <Card key={interview.id} className="border-[#E4E8EC]">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-[#0f172a]">{interview.application?.job.title || 'Interview'}</p>
              <p className="text-sm text-[#66789C]">{interview.application?.job.corporate.companyName}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#0f172a]">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="h-4 w-4 text-[var(--theme-primary)]" />
                  {formatWhen(interview.scheduledAt)}
                </span>
                <span className="text-[#66789C]">{interview.duration} min</span>
                <span className="text-[#66789C]">{interview.type.replace(/_/g, ' ')}</span>
              </div>
              {interview.notes && (
                <p className="mt-2 text-sm text-[#66789C] whitespace-pre-line">{interview.notes}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge variant="outline" className={STATUS_STYLES[interview.status] || 'bg-gray-50 text-gray-700 border-gray-200'}>
                {STATUS_LABELS[interview.status] || interview.status}
              </Badge>
              {joinable && interview.status !== 'cancelled' && (
                <a
                  href={interview.meetingLink || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-primary)] px-3 py-1.5 text-sm font-medium text-white hover:bg-[var(--theme-primary-hover)]"
                >
                  <Video className="h-4 w-4" /> Join
                </a>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0f172a]">Interviews &amp; Offers</h2>
          <p className="text-sm text-[#66789C]">Interview invitations from companies and the offers you have received.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={tabClass('interviews')} onClick={() => selectTab('interviews')}>
            Interviews
          </button>
          <button type="button" className={tabClass('offers')} onClick={() => selectTab('offers')}>
            Offers
          </button>
        </div>
      </div>

      {tab === 'offers' ? (
        <OfferManager candidateView />
      ) : (
        <div className="space-y-6">
          {loading ? (
            <div className="space-y-3">
              {[0, 1, 2].map((index) => (
                <Skeleton key={index} className="h-24 w-full rounded-xl" />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
          ) : interviews.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E4E8EC] bg-white p-10 text-center">
              <Inbox className="mx-auto mb-3 h-10 w-10 text-gray-300" />
              <p className="font-medium text-[#0f172a]">No interviews yet</p>
              <p className="mt-1 text-sm text-[#66789C]">
                When a company schedules an interview with you, the date, time and meeting link appear here.
              </p>
            </div>
          ) : (
            <>
              <section className="space-y-3">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[#66789C]">Upcoming</h3>
                {upcoming.length === 0 ? (
                  <p className="text-sm text-[#66789C]">No upcoming interviews.</p>
                ) : (
                  upcoming.map(renderInterview)
                )}
              </section>
              {past.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-[#66789C]">Past</h3>
                  {past.map(renderInterview)}
                </section>
              )}
            </>
          )}
          {!loading && !error && (
            <div>
              <Button variant="outline" size="sm" className="text-[#66789C]" onClick={load}>
                <ExternalLink className="mr-2 h-4 w-4 rotate-90" /> Refresh
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
