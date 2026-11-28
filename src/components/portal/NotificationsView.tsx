'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { format, isValid } from 'date-fns'
import { toast } from 'sonner'
import { apiErrorMessage, apiJson } from '@/lib/api-client'
import { useAuthStore } from '@/lib/store'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { AlertTriangle, Bell, Check, CheckCheck, ChevronRight, Inbox, Loader2, Mail, Megaphone, Trash2 } from 'lucide-react'
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  PREFERENCE_LABELS,
  type NotificationPreferences,
} from '@/lib/notification-preferences'
import { useNotifications, type NotificationItem } from '@/lib/notification-store'

type Tab = 'alerts' | 'preferences' | 'announce'

const AUDIENCES = [
  { value: 'all', label: 'All users' },
  { value: 'candidates', label: 'Job seekers' },
  { value: 'employers', label: 'Employers' },
  { value: 'recruiters', label: 'Recruiters' },
]

const TYPES = [
  { value: 'info', label: 'Information' },
  { value: 'success', label: 'Good news' },
  { value: 'warning', label: 'Warning' },
  { value: 'error', label: 'Urgent' },
]

const TYPE_DOT: Record<string, string> = {
  info: 'bg-[#014217]',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  error: 'bg-rose-500',
}

const tabClass = (active: boolean) =>
  `rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
    active ? 'bg-[#014217] text-white' : 'bg-white text-[#66789C] hover:text-[#0f172a] border border-[#E4E8EC]'
  }`

/** Only pages of this site may be opened from an alert. */
function safeLink(link: string | null | undefined): string | null {
  if (!link || !link.startsWith('/') || link.startsWith('//') || link.startsWith('/\\')) return null
  return link
}

function formatWhen(value: string): string {
  const date = new Date(value)
  return isValid(date) ? format(date, 'd MMM yyyy, h:mm a') : ''
}

function tabFromUrl(allowAnnounce: boolean): Tab {
  if (typeof window === 'undefined') return 'alerts'
  const tab = new URLSearchParams(window.location.search).get('tab')
  if (tab === 'preferences') return 'preferences'
  if (tab === 'announce' && allowAnnounce) return 'announce'
  return 'alerts'
}

export function NotificationsView({ allowAnnounce = false }: { allowAnnounce?: boolean }) {
  const user = useAuthStore((state) => state.user)
  const router = useRouter()
  const {
    items, unreadCount, total, loading, refreshing, error, hasMore,
    refresh, loadMore, markRead, markAllRead, remove, clearRead,
  } = useNotifications()
  const [tab, setTab] = useState<Tab>(() => tabFromUrl(allowAnnounce))
  const [filter, setFilter] = useState<'all' | 'unread'>('all')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setTab(tabFromUrl(allowAnnounce))
  }, [allowAnnounce])

  const selectTab = (next: Tab) => {
    setTab(next)
    const url = next === 'alerts' ? '/notifications' : `/notifications?tab=${next}`
    const path = window.location.pathname.replace(/\/$/, '')
    window.history.replaceState(window.history.state, '', `${path.slice(0, path.lastIndexOf('/'))}${url}`)
  }

  const reportError = (err: unknown, fallback: string) => toast.error(apiErrorMessage(err, fallback))

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true)
    try {
      await action()
    } catch (err) {
      reportError(err, fallback)
    } finally {
      setBusy(false)
    }
  }

  const openItem = (item: NotificationItem) => {
    if (!item.isRead) void markRead(item.id).catch((err) => reportError(err, 'Could not mark the alert as read'))
    const link = safeLink(item.link)
    if (link && link !== `${window.location.pathname}${window.location.search}`) router.push(link)
  }

  const visible = filter === 'unread' ? items.filter((item) => !item.isRead) : items

  const renderAlerts = () => (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex gap-2">
          <button type="button" className={tabClass(filter === 'all')} onClick={() => setFilter('all')}>
            All {total > 0 && `(${total})`}
          </button>
          <button type="button" className={tabClass(filter === 'unread')} onClick={() => setFilter('unread')}>
            Unread {unreadCount > 0 && `(${unreadCount})`}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="text-[#66789C]" onClick={() => void refresh()} disabled={refreshing}>
            {refreshing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Refresh
          </Button>
          <Button variant="outline" size="sm" className="text-[#66789C]" disabled={unreadCount === 0 || busy}
            onClick={() => void run(() => markAllRead(), 'Could not mark alerts as read')}>
            <CheckCheck className="mr-2 h-4 w-4" /> Mark all as read
          </Button>
          <Button variant="outline" size="sm" className="text-[#66789C]" disabled={busy || items.every((item) => !item.isRead)}
            onClick={() => void run(() => clearRead(), 'Could not clear read alerts')}>
            <Trash2 className="mr-2 h-4 w-4" /> Clear read
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-24 w-full rounded-xl" />)}
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E4E8EC] bg-white p-10 text-center">
          <Inbox className="mx-auto mb-3 h-10 w-10 text-gray-300" />
          <p className="font-medium text-[#0f172a]">
            {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          </p>
          <p className="mt-1 text-sm text-[#66789C]">
            {filter === 'unread'
              ? 'Everything you have received has been read.'
              : user?.role === 'JOB_SEEKER'
                ? 'Application confirmations, status changes, interview invitations and offers will appear here.'
                : user?.role === 'CORPORATE' || user?.role === 'RECRUITER'
                  ? 'New applications, candidate replies to interviews and offer responses will appear here.'
                  : 'New registrations, posted jobs and platform activity will appear here.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((item) => {
            const link = safeLink(item.link)
            return (
              <li key={item.id}
                className={`rounded-xl border ${item.isRead ? 'border-[#E4E8EC] bg-white' : 'border-[#014217]/25 bg-[#014217]/[0.04]'}`}>
                <div className="flex items-start gap-3 p-4">
                  <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${item.isRead ? 'border border-[#E4E8EC]' : TYPE_DOT[item.type] || TYPE_DOT.info}`}
                    aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => openItem(item)}
                        className="text-left text-sm font-semibold text-[#0f172a] hover:underline">
                        {item.title}
                      </button>
                      {!item.isRead && <Badge className="bg-[#014217] text-white text-[10px] hover:bg-[#014217]">New</Badge>}
                    </div>
                    <p className="mt-0.5 text-sm text-[#0f172a] whitespace-pre-line break-words">{item.message}</p>
                    <p className="mt-1 text-xs text-[#66789C]">{formatWhen(item.createdAt)}</p>
                    {link && (
                      <button type="button" onClick={() => openItem(item)}
                        className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-[#014217] hover:underline">
                        Open related page <ChevronRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!item.isRead && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-[#66789C]" aria-label="Mark as read"
                        onClick={() => void markRead(item.id).catch((err) => reportError(err, 'Could not mark the alert as read'))}>
                        <Check className="h-4 w-4" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-[#66789C] hover:text-rose-600" aria-label="Delete notification"
                      onClick={() => void remove(item.id).catch((err) => reportError(err, 'Could not delete the alert'))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {hasMore && (
        <div className="text-center">
          <Button variant="outline" className="text-[#66789C]" disabled={busy}
            onClick={() => void run(() => loadMore(), 'Could not load older alerts')}>
            Load older notifications
          </Button>
        </div>
      )}
    </div>
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0f172a]">Notifications</h2>
          <p className="text-sm text-[#66789C]">Alerts about your applications, interviews and offers, and which emails you receive.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={tabClass(tab === 'alerts')} onClick={() => selectTab('alerts')}>
            Alerts
          </button>
          <button type="button" className={tabClass(tab === 'preferences')} onClick={() => selectTab('preferences')}>
            Email preferences
          </button>
          {allowAnnounce && (
            <button type="button" className={tabClass(tab === 'announce')} onClick={() => selectTab('announce')}>
              Send announcement
            </button>
          )}
        </div>
      </div>

      {tab === 'alerts' && renderAlerts()}
      {tab === 'preferences' && <PreferenceSettings />}
      {tab === 'announce' && allowAnnounce && <AnnouncementComposer />}
    </div>
  )
}

function PreferenceSettings() {
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savingKey, setSavingKey] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    apiJson<{ preferences?: Partial<NotificationPreferences> }>('/api/notifications/preferences')
      .then((data) => {
        if (!cancelled && data.preferences) setPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES, ...data.preferences })
      })
      .catch((err) => { if (!cancelled) setError(apiErrorMessage(err, 'Could not load your preferences')) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const save = async (key: keyof NotificationPreferences, value: boolean) => {
    const before = preferences
    setPreferences((current) => ({ ...current, [key]: value }))
    setSavingKey(key)
    try {
      const data = await apiJson<{ preferences: NotificationPreferences }>('/api/notifications/preferences', {
        method: 'PUT',
        body: JSON.stringify({ preferences: { [key]: value } }),
      })
      setPreferences({ ...DEFAULT_NOTIFICATION_PREFERENCES, ...data.preferences })
      toast.success(key === 'emailNotifications' && !value ? 'Email notifications switched off' : 'Preference saved')
    } catch (err) {
      setPreferences(before)
      toast.error(apiErrorMessage(err, 'Could not save the preference'))
    } finally {
      setSavingKey(null)
    }
  }

  const emailOn = preferences.emailNotifications

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="border-[#E4E8EC] lg:col-span-3">
        <CardContent className="p-5 space-y-1">
          {loading ? (
            [0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-14 w-full rounded-lg" />)
          ) : error ? (
            <p className="text-sm text-rose-600">{error}</p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-4 py-3 border-b border-[#E4E8EC]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-[#014217]" />
                    <p className="text-sm font-semibold text-[#0f172a]">Email notifications</p>
                  </div>
                  <p className="mt-1 text-xs text-[#66789C]">
                    Master switch for every email from 3 Boxes Jobs. Alerts still appear in the bell and on this page.
                  </p>
                </div>
                <Switch checked={emailOn} disabled={savingKey === 'emailNotifications'} aria-label="Email notifications"
                  onCheckedChange={(value) => void save('emailNotifications', value)} />
              </div>
              {PREFERENCE_LABELS.map(({ key, label, description }) => (
                <div key={key} className="flex items-start justify-between gap-4 py-3 border-b border-[#E4E8EC] last:border-b-0">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#0f172a]">{label}</p>
                    <p className="mt-0.5 text-xs text-[#66789C]">{description}</p>
                  </div>
                  <Switch checked={preferences[key]} disabled={!emailOn || savingKey === key} aria-label={label}
                    onCheckedChange={(value) => void save(key, value)} />
                </div>
              ))}
            </>
          )}
        </CardContent>
      </Card>
      <Card className="border-[#E4E8EC] bg-[#F9FAFB] lg:col-span-2">
        <CardContent className="p-5 text-sm text-[#0f172a] space-y-3 h-fit">
          <p className="flex items-center gap-2 font-semibold"><Bell className="h-4 w-4 text-[#014217]" /> How alerts reach you</p>
          <p>Every event (application received, status changed, interview scheduled, offer extended) creates an alert under the bell icon straight away.</p>
          <p>An email is sent on top when the master switch and the matching category are on, and the outgoing email server is configured by the administrator.</p>
          <p>Unsubscribing from one category here applies to future emails only; alerts you already received stay on this page.</p>
        </CardContent>
      </Card>
    </div>
  )
}

interface AnnouncementResult {
  audience: string
  recipients: number
  created: number
  emailsQueued: number
  emailConfigured: boolean
  emailCap: number
}

function AnnouncementComposer() {
  const user = useAuthStore((state) => state.user)
  const [audience, setAudience] = useState('all')
  const [type, setType] = useState('info')
  const [title, setTitle] = useState('')
  const [message, setMessage] = useState('')
  const [link, setLink] = useState('')
  const [sendEmail, setSendEmail] = useState(false)
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<AnnouncementResult | null>(null)

  const valid = title.trim().length >= 3 && message.trim().length >= 3

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!valid || sending) return
    setSending(true)
    setResult(null)
    try {
      const data = await apiJson<AnnouncementResult>('/api/notifications/announce', {
        method: 'POST',
        body: JSON.stringify({
          audience, type, title: title.trim(), message: message.trim(),
          link: link.trim() || undefined, sendEmail,
        }),
      })
      setResult(data)
      setTitle('')
      setMessage('')
      setLink('')
      toast.success(`Announcement sent to ${data.recipients} ${data.recipients === 1 ? 'user' : 'users'}`)
    } catch (err) {
      toast.error(apiErrorMessage(err, 'The announcement could not be sent'))
    } finally {
      setSending(false)
    }
  }

  const audienceLabel = AUDIENCES.find((option) => option.value === audience)?.label ?? audience

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-5">
      <Card className="border-[#E4E8EC] lg:col-span-3">
        <CardContent className="p-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="announce-audience">Send to</Label>
              <Select value={audience} onValueChange={setAudience}>
                <SelectTrigger id="announce-audience" className="bg-white border-[#E4E8EC]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {AUDIENCES.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="announce-type">Style</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger id="announce-type" className="bg-white border-[#E4E8EC]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TYPES.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="announce-title">Title</Label>
            <Input id="announce-title" value={title} maxLength={120} required placeholder="e.g. Scheduled maintenance on Sunday"
              onChange={(event) => setTitle(event.target.value)} className="bg-white border-[#E4E8EC]" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="announce-message">Message</Label>
            <Textarea id="announce-message" value={message} maxLength={2000} required rows={6}
              placeholder="What should users know? Keep it short and say what they need to do."
              onChange={(event) => setMessage(event.target.value)} className="bg-white border-[#E4E8EC]" />
            <p className="text-xs text-[#66789C]">{message.length}/2000 characters</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="announce-link">Page to open (optional)</Label>
            <Input id="announce-link" value={link} placeholder="/find-jobs" onChange={(event) => setLink(event.target.value)}
              className="bg-white border-[#E4E8EC]" />
            <p className="text-xs text-[#66789C]">A page of this site, for example /find-jobs or /candidate/schedule.</p>
          </div>
          <label className="flex items-start gap-3 rounded-xl border border-[#E4E8EC] bg-[#F9FAFB] p-3 cursor-pointer">
            <Checkbox checked={sendEmail} onCheckedChange={(value) => setSendEmail(value === true)} className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium text-[#0f172a]">Also send as email</span>
              <span className="block text-xs text-[#66789C]">Only to users who have not switched announcements off.</span>
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={!valid || sending} className="bg-[#014217] hover:bg-[#066722] text-white">
              {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Megaphone className="mr-2 h-4 w-4" />}
              Send announcement
            </Button>
            <span className="text-xs text-[#66789C]">Goes to every active user in the selected group immediately.</span>
          </div>
        </CardContent>
      </Card>

      <div className="lg:col-span-2 space-y-4">
        {result && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 space-y-1">
            <p className="font-semibold">Announcement delivered</p>
            <p>{result.created} of {result.recipients} active {result.recipients === 1 ? 'user' : 'users'} in “{audienceLabel}” received the alert.</p>
            {sendEmail && (
              <p>
                {result.emailConfigured
                  ? `${result.emailsQueued} email(s) queued${result.emailsQueued >= result.emailCap ? ` (cap ${result.emailCap} per announcement)` : ''}.`
                  : 'No email was sent: the outgoing email server is not configured yet. Add the SMTP details under Email & Settings.'}
              </p>
            )}
          </div>
        )}
        <Card className="border-[#E4E8EC] bg-[#F9FAFB]">
          <CardContent className="p-5 text-sm text-[#0f172a] space-y-3 h-fit">
            <p className="flex items-center gap-2 font-semibold"><Megaphone className="h-4 w-4 text-[#014217]" /> Before you send</p>
            <p>Announcements cannot be recalled. Check the title, the group and the page link on a test group of one role first.</p>
            <p>Emails go out after the alert, at most {result?.emailCap ?? 200} per announcement, and only to users whose email notifications are on.</p>
            <p>Signed in as {user?.email}.</p>
          </CardContent>
        </Card>
      </div>
    </form>
  )
}
