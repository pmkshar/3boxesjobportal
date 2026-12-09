'use client'

/**
 * Admin — Support Tickets view.
 *
 * The team side of the portal ticketing system: every ticket raised by
 * candidates, employers and recruiters, with a conversation pane to reply,
 * and status / priority controls. Same transport as the portal view
 * (/api/support/tickets), which already restricts reads and writes to admins.
 */

import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api-client'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Card, CardContent } from '@/components/ui/card'
import {
  AlertTriangle, CheckCircle2, ChevronRight, Clock, Inbox, LifeBuoy, Loader2,
  Mail, Send, Ticket as TicketIcon, UserRound, X,
} from 'lucide-react'

type TicketRow = {
  id: string
  ref: string
  subject: string
  category: string
  priority: string
  status: string
  createdAt: string
  updatedAt: string
  user?: { name: string; email: string; role: string; avatar?: string | null }
  lastMessage?: { body: string; senderRole: string; createdAt: string } | null
}

type TicketDetail = Omit<TicketRow, 'lastMessage' | 'messageCount'> & {
  messages: { id: string; senderRole: string; senderName: string; body: string; createdAt: string }[]
}

type Stats = { open: number; progress: number; resolved: number; closed: number; total: number }

const STATUS_LABELS: Record<string, string> = { open: 'Open', progress: 'In Progress', resolved: 'Resolved', closed: 'Closed' }
const STATUS_STYLES: Record<string, string> = {
  open: 'bg-[#EEF2FF] text-[#4d7cff]',
  progress: 'bg-[#FFFBEB] text-[#B45309]',
  resolved: 'bg-[#E6F7F4] text-[#0D9488]',
  closed: 'bg-[#EAEDF7] text-[#7F839A]',
}
const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-[#EAEDF7] text-[#7F839A]',
  medium: 'bg-[#FFFBEB] text-[#B45309]',
  high: 'bg-[#FDECEF] text-[#B42318]',
}

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  if (h < 24) return `${h} hr ago`
  return `${Math.round(h / 24)}d ago`
}

function initials(name: string): string {
  return name.split(/\s+/).map((n) => n[0]).slice(0, 2).join('').toUpperCase() || '?'
}

export function AdminSupportTicketsView() {
  const [tab, setTab] = useState<'tickets' | 'chats'>('tickets')
  const [tickets, setTickets] = useState<TicketRow[]>([])
  const [stats, setStats] = useState<Stats>({ open: 0, progress: 0, resolved: 0, closed: 0, total: 0 })
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<TicketDetail | null>(null)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const [updating, setUpdating] = useState(false)

  const loadTickets = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await apiFetch('/api/support/tickets')
      if (res.ok) {
        const data = await res.json()
        setTickets(data.tickets || [])
        setStats(data.stats || { open: 0, progress: 0, resolved: 0, closed: 0, total: 0 })
      } else {
        toast.error('Could not load the tickets.')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => { loadTickets() }, [loadTickets])
  useEffect(() => {
    const t = setInterval(() => loadTickets(true), 15000)
    return () => clearInterval(t)
  }, [loadTickets])

  const openTicket = useCallback(async (id: string) => {
    setSelectedId(id)
    const res = await apiFetch(`/api/support/tickets/${id}`)
    if (res.ok) setDetail((await res.json()).ticket)
    else setSelectedId(null)
  }, [])

  useEffect(() => {
    if (!selectedId) return
    const t = setInterval(async () => {
      const res = await apiFetch(`/api/support/tickets/${selectedId}`)
      if (res.ok) setDetail((await res.json()).ticket)
    }, 6000)
    return () => clearInterval(t)
  }, [selectedId])

  const sendReply = async () => {
    if (!detail || !reply.trim()) return
    setSending(true)
    try {
      const res = await apiFetch(`/api/support/tickets/${detail.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: reply.trim() }),
      })
      if (res.ok) {
        setReply('')
        toast.success('Reply sent — the user has been notified.')
        await openTicket(detail.id)
        loadTickets(true)
      } else {
        toast.error('The reply could not be sent.')
      }
    } finally {
      setSending(false)
    }
  }

  const patchTicket = async (payload: { status?: string; priority?: string }) => {
    if (!detail) return
    setUpdating(true)
    try {
      const res = await apiFetch(`/api/support/tickets/${detail.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (res.ok) {
        await openTicket(detail.id)
        loadTickets(true)
      } else {
        const data = await res.json().catch(() => null)
        toast.error(data?.error || 'Update failed.')
      }
    } finally {
      setUpdating(false)
    }
  }

  const filtered = tab === 'chats'
    ? tickets.filter((t) => t.category === 'chat')
    : statusFilter === 'all' ? tickets : tickets.filter((t) => t.status === statusFilter)
  const statCards = [
    { label: 'Open', value: stats.open, color: '#4d7cff', bg: '#EEF2FF', icon: Inbox },
    { label: 'In Progress', value: stats.progress, color: '#B45309', bg: '#FFFBEB', icon: Clock },
    { label: 'Resolved', value: stats.resolved, color: '#0D9488', bg: '#E6F7F4', icon: CheckCircle2 },
    { label: 'Closed', value: stats.closed, color: '#7F839A', bg: '#EAEDF7', icon: LifeBuoy },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0E0E23]">Support Tickets</h2>
          <p className="text-sm text-[#7F839A] mt-0.5">Tickets and live chats raised by candidates, employers and recruiters.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex rounded-lg border border-[#E4E7F0] overflow-hidden">
            {([['tickets', 'All Tickets'], ['chats', 'Live Chats']] as const).map(([key, label]) => (
              <button key={key} onClick={() => setTab(key)}
                className={`px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  tab === key ? 'bg-[#0E0E23] text-white' : 'bg-white text-[#7F839A] hover:text-[#0E0E23]'
                }`}>
                {label}{key === 'chats' && ` (${tickets.filter((t) => t.category === 'chat').length})`}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {['all', 'open', 'progress', 'resolved', 'closed'].map((s) => (
            <button key={s} onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                statusFilter === s ? 'bg-[#0E0E23] text-white' : 'bg-white border border-[#E4E7F0] text-[#7F839A] hover:text-[#0E0E23]'
              }`}>
              {s === 'all' ? `All (${stats.total})` : STATUS_LABELS[s]}
            </button>
          ))}
        </div>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((s) => (
          <Card key={s.label} className="border-[#E4E7F0]">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: s.bg }}>
                <s.icon className="h-5 w-5" style={{ color: s.color }} />
              </div>
              <div>
                <p className="text-2xl font-bold text-[#0E0E23] leading-tight">{s.value}</p>
                <p className="text-[10px] uppercase tracking-wider text-[#7F839A] font-medium">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className={`grid ${selectedId && detail ? 'xl:grid-cols-5' : ''} gap-6`}>
        {/* Ticket list */}
        <div className={selectedId && detail ? 'xl:col-span-2 space-y-3' : 'grid grid-cols-1 lg:grid-cols-2 gap-3'}>
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-[#7F839A] lg:col-span-2">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading tickets…
            </div>
          ) : filtered.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E4E7F0] py-12 text-center lg:col-span-2 shadow-[0_2px_5px_0_rgba(19,23,38,0.05)]">
              <TicketIcon className="h-8 w-8 mx-auto mb-2 text-gray-300" />
              <p className="text-sm text-[#7F839A]">{tab === 'chats' ? 'No live chats yet — conversations opened by candidates, employers and recruiters appear here.' : `No tickets ${statusFilter === 'all' ? 'yet' : `in "${STATUS_LABELS[statusFilter]}"`}.`}</p>
            </div>
          ) : (
            filtered.map((t) => (
              <button key={t.id} onClick={() => openTicket(t.id)}
                className={`w-full text-left bg-white rounded-xl border p-4 transition-all hover:shadow-md shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] ${
                  selectedId === t.id ? 'border-[#4d7cff] ring-1 ring-[#4d7cff]' : 'border-[#E4E7F0]'
                }`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-9 w-9">
                      {t.user?.avatar ? <AvatarImage src={t.user.avatar} alt={t.user?.name || 'User'} /> : null}
                      <AvatarFallback className="bg-[#EEF2FF] text-[10px] font-semibold text-[#4d7cff]">
                        {initials(t.user?.name || '?')}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0E0E23] truncate">{t.subject}</p>
                      <p className="text-[10px] text-[#7F839A] truncate">
                        {t.ref} · {t.user?.name || 'Unknown'} ({t.user?.role || '—'}) · {timeAgo(t.updatedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <Badge className={`text-[9px] h-4.5 px-2 border-0 font-medium ${STATUS_STYLES[t.status] || ''}`}>{STATUS_LABELS[t.status] || t.status}</Badge>
                    <ChevronRight className="h-3.5 w-3.5 text-[#A1A4B5]" />
                  </div>
                </div>
                <div className="mt-2 space-y-1.5">
                  {t.lastMessage && (
                    <p className="text-xs text-[#7F839A] truncate">
                      {t.lastMessage.senderRole === 'admin' ? 'Support: ' : `${t.user?.name?.split(' ')[0] || 'User'}: `}
                      {t.lastMessage.body}
                    </p>
                  )}
                  <div className="flex items-center gap-1.5">
                    <Badge className={`text-[9px] h-4 px-1.5 border-0 font-medium ${PRIORITY_STYLES[t.priority] || ''}`}>{t.priority} priority</Badge>
                    <Badge className="text-[9px] h-4 px-1.5 border-0 font-medium bg-[#F6F9FB] text-[#7F839A]">{t.category}</Badge>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Conversation + controls */}
        {selectedId && detail && (
          <div className="xl:col-span-3 space-y-4">
            <div className="bg-white rounded-xl border border-[#E4E7F0] shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] flex flex-col max-h-[560px]">
              <div className="flex items-start justify-between p-4 border-b border-[#E4E7F0]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0E0E23] truncate">{detail.subject}</p>
                  <p className="text-[10px] text-[#7F839A] mt-0.5">
                    {detail.ref} · from {detail.user?.name} ({detail.user?.email}) · opened {new Date(detail.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Badge className={`text-[10px] h-5 px-2 border-0 font-medium ${STATUS_STYLES[detail.status] || ''}`}>{STATUS_LABELS[detail.status] || detail.status}</Badge>
                  <button onClick={() => { setSelectedId(null); setDetail(null) }} className="text-[#A1A4B5] hover:text-[#0E0E23]"><X className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {detail.messages.map((m) => {
                  const support = m.senderRole === 'admin'
                  return (
                    <div key={m.id} className={`flex ${support ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        support ? 'text-white rounded-br-sm' : 'bg-[#F0F3F6] text-[#0E0E23] rounded-bl-sm'
                      }`} style={support ? { background: 'var(--theme-gradient)' } : undefined}>
                        <p className={`text-[10px] font-semibold mb-1 ${support ? 'text-white/80' : 'text-[#4d7cff]'}`}>
                          {support ? 'Support Team' : m.senderName}
                        </p>
                        <p className="whitespace-pre-wrap break-words">{m.body}</p>
                        <p className={`text-[9px] mt-1 ${support ? 'text-white/70' : 'text-[#7F839A]'}`}>
                          {new Date(m.createdAt).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="p-3 border-t border-[#E4E7F0] flex gap-2">
                <textarea value={reply} onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendReply() } }}
                  placeholder="Reply as Support Team… (Enter to send)" rows={2}
                  className="flex-1 resize-none rounded-lg border border-[#E4E7F0] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#4d7cff] bg-[#F6F9FB] focus:bg-white" />
                <button
                  className="bg-[#4d7cff] hover:bg-[#3a66d9] text-white rounded-lg h-10 w-10 flex items-center justify-center disabled:opacity-50"
                  onClick={sendReply} disabled={sending || !reply.trim()} title="Send reply">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Admin controls */}
            <div className="bg-white rounded-xl border border-[#E4E7F0] p-4 shadow-[0_2px_5px_0_rgba(19,23,38,0.05)]">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#0E0E23] mb-2 flex items-center gap-1.5"><TicketIcon className="h-3.5 w-3.5" /> Status</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(['open', 'progress', 'resolved', 'closed'] as const).map((s) => (
                      <button key={s} disabled={updating || detail.status === s}
                        onClick={() => patchTicket({ status: s })}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors disabled:opacity-60 ${
                          detail.status === s ? 'bg-[#0E0E23] text-white' : 'bg-[#F6F9FB] border border-[#E4E7F0] text-[#7F839A] hover:text-[#0E0E23]'
                        }`}>
                        {STATUS_LABELS[s]}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#0E0E23] mb-2 flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" /> Priority</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(['low', 'medium', 'high'] as const).map((p) => (
                      <button key={p} disabled={updating || detail.priority === p}
                        onClick={() => patchTicket({ priority: p })}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium capitalize transition-colors disabled:opacity-60 ${
                          detail.priority === p ? 'bg-[#0E0E23] text-white' : 'bg-[#F6F9FB] border border-[#E4E7F0] text-[#7F839A] hover:text-[#0E0E23]'
                        }`}>
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-[#7F839A] mt-3 flex items-center gap-1">
                <UserRound className="h-3 w-3" /> Replying notifies the user in-app and marks the ticket "In Progress".
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Mail chips for the visible list — small helper so agents can follow up by e-mail too */}
      <div className="flex items-center gap-1 text-[10px] text-[#7F839A]">
        <Mail className="h-3 w-3" /> Tip: the user's e-mail is on each ticket header for follow-ups outside the portal.
      </div>
    </div>
  )
}
