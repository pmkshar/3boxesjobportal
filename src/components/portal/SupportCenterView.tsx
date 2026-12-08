'use client'

/**
 * Support Center — shared ticketing + live-chat view for the candidate,
 * employer and recruiter portals.
 *
 * Composition mirrors the admin ticket-app pattern the product uses:
 * a stats strip, a ticket list with status/priority badges, a conversation
 * pane with chat bubbles, and a "Live Chat" tab that keeps one ongoing
 * conversation with the support team. All data comes from
 * /api/support/tickets (role-scoped server side).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/lib/api-client'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  CheckCircle2, ChevronRight, Clock, Headphones, LifeBuoy, Loader2,
  MessageSquare, Plus, RotateCcw, Send, Ticket as TicketIcon, X,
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
  lastMessage?: { body: string; senderRole: string; createdAt: string } | null
}

type TicketDetail = TicketRow & {
  user: { name: string; email: string; role: string }
  messages: { id: string; senderRole: string; senderName: string; body: string; createdAt: string }[]
}

type Stats = { open: number; progress: number; resolved: number; closed: number; total: number }

const STATUS_STYLES: Record<string, string> = {
  open: 'bg-[#EEF2FF] text-[#4d7cff]',
  progress: 'bg-[#FFFBEB] text-[#B45309]',
  resolved: 'bg-[#E6F7F4] text-[#0D9488]',
  closed: 'bg-[#EAEDF7] text-[#7F839A]',
}
const STATUS_LABELS: Record<string, string> = {
  open: 'Open', progress: 'In Progress', resolved: 'Resolved', closed: 'Closed',
}
const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-[#EAEDF7] text-[#7F839A]',
  medium: 'bg-[#FFFBEB] text-[#B45309]',
  high: 'bg-[#FDECEF] text-[#B42318]',
}
const CATEGORIES = [
  { value: 'account', label: 'Account & Login' },
  { value: 'jobs', label: 'Jobs & Search' },
  { value: 'applications', label: 'Applications' },
  { value: 'technical', label: 'Technical Issue' },
  { value: 'billing', label: 'Billing & Plans' },
  { value: 'other', label: 'Something Else' },
]

function initials(name: string): string {
  return name.split(/\s+/).map((n) => n[0]).slice(0, 2).join('').toUpperCase() || '?'
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const mins = Math.round(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.round(hours / 24)
  return days === 1 ? 'yesterday' : `${days} days ago`
}

export function SupportCenterView() {
  const { user } = useAuthStore()
  const { theme } = useTheme()

  const [tab, setTab] = useState<'tickets' | 'chat'>('tickets')
  const [tickets, setTickets] = useState<TicketRow[]>([])
  const [stats, setStats] = useState<Stats>({ open: 0, progress: 0, resolved: 0, closed: 0, total: 0 })
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [loading, setLoading] = useState(true)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<TicketDetail | null>(null)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)

  const [showNew, setShowNew] = useState(false)
  const [form, setForm] = useState({ subject: '', category: 'technical', priority: 'medium', message: '' })
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState('')

  // Live chat = the ongoing ticket with category "chat".
  const [chatTicket, setChatTicket] = useState<TicketDetail | null>(null)
  const [chatDraft, setChatDraft] = useState('')
  const [chatStarting, setChatStarting] = useState(false)
  const chatEndRef = useRef<HTMLDivElement | null>(null)

  const loadTickets = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await apiFetch('/api/support/tickets')
      if (res.ok) {
        const data = await res.json()
        setTickets(data.tickets || [])
        setStats(data.stats || { open: 0, progress: 0, resolved: 0, closed: 0, total: 0 })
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

  // Poll the open conversation so support replies appear on their own.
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
        await openTicket(detail.id)
        loadTickets(true)
      }
    } finally {
      setSending(false)
    }
  }

  const setTicketStatus = async (status: string) => {
    if (!detail) return
    const res = await apiFetch(`/api/support/tickets/${detail.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    if (res.ok) {
      await openTicket(detail.id)
      loadTickets(true)
    }
  }

  const createTicket = async () => {
    setFormError('')
    if (form.subject.trim().length < 4 || form.message.trim().length < 5) {
      setFormError('Give the ticket a short subject and describe the issue in a few words.')
      return
    }
    setCreating(true)
    try {
      const res = await apiFetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ticket?.id) {
        setShowNew(false)
        setForm({ subject: '', category: 'technical', priority: 'medium', message: '' })
        await loadTickets(true)
        openTicket(data.ticket.id)
        setTab('tickets')
      } else {
        setFormError(data?.error || 'Could not raise the ticket. Please try again.')
      }
    } finally {
      setCreating(false)
    }
  }

  // ── Live chat helpers ───────────────────────────────────────────────
  const loadChat = useCallback(async () => {
    const res = await apiFetch('/api/support/tickets')
    if (!res.ok) return
    const data = await res.json()
    const chats: TicketRow[] = (data.tickets || []).filter((t: TicketRow) => t.category === 'chat')
    const openChat = chats.find((t) => t.status === 'open' || t.status === 'progress')
    if (openChat) {
      const r = await apiFetch(`/api/support/tickets/${openChat.id}`)
      if (r.ok) setChatTicket((await r.json()).ticket)
    } else {
      setChatTicket(null)
    }
  }, [])

  useEffect(() => { if (tab === 'chat') loadChat() }, [tab, loadChat])
  useEffect(() => {
    if (tab !== 'chat') return
    const t = setInterval(loadChat, 6000)
    return () => clearInterval(t)
  }, [tab, loadChat])
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [chatTicket?.messages.length])

  const startChat = async () => {
    const first = chatDraft.trim()
    if (first.length < 2) return
    setChatStarting(true)
    try {
      const res = await apiFetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: 'Live chat with support', category: 'chat', priority: 'medium', message: first }),
      })
      if (res.ok) {
        setChatDraft('')
        await loadChat()
      }
    } finally {
      setChatStarting(false)
    }
  }

  const sendChat = async () => {
    if (!chatTicket || !chatDraft.trim()) return
    const text = chatDraft.trim()
    setChatDraft('')
    await apiFetch(`/api/support/tickets/${chatTicket.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text }),
    })
    loadChat()
  }

  const filtered = statusFilter === 'all' ? tickets : tickets.filter((t) => t.status === statusFilter)
  const statCards = [
    { label: 'Open', value: stats.open, color: '#4d7cff', bg: '#EEF2FF', icon: TicketIcon },
    { label: 'In Progress', value: stats.progress, color: '#B45309', bg: '#FFFBEB', icon: Clock },
    { label: 'Resolved', value: stats.resolved, color: '#0D9488', bg: '#E6F7F4', icon: CheckCircle2 },
    { label: 'Total', value: stats.total, color: '#0E0E23', bg: '#EAEDF7', icon: LifeBuoy },
  ]

  const bubbles = (messages: TicketDetail['messages']) => (
    <div className="space-y-3">
      {messages.map((m) => {
        const mine = m.senderRole === 'user'
        return (
          <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
              mine ? 'text-white rounded-br-sm' : 'bg-[#F0F3F6] text-[#0E0E23] rounded-bl-sm'
            }`} style={mine ? { background: 'var(--theme-gradient)' } : undefined}>
              {!mine && <p className="text-[10px] font-semibold text-[#4d7cff] mb-1">Support Team</p>}
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className={`text-[9px] mt-1 ${mine ? 'text-white/70' : 'text-[#7F839A]'}`}>
                {m.senderName} · {new Date(m.createdAt).toLocaleString()}
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#0E0E23]">Support Center</h2>
          <p className="text-sm text-[#7F839A] mt-0.5">Raise tickets or chat live with our support team — we usually reply within a few hours.</p>
        </div>
        <Button className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs font-semibold rounded-lg h-9"
          onClick={() => setShowNew(true)}>
          <Plus className="h-3.5 w-3.5 mr-1.5" /> New Ticket
        </Button>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((s) => (
          <div key={s.label} className="bg-white rounded-xl border border-[#E4E7F0] p-4 shadow-[0_2px_5px_0_rgba(19,23,38,0.05)]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: s.bg }}>
                <s.icon className="h-5 w-5" style={{ color: s.color }} />
              </div>
              <div>
                <p className="text-2xl font-bold text-[#0E0E23] leading-tight">{s.value}</p>
                <p className="text-[10px] uppercase tracking-wider text-[#7F839A] font-medium">{s.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-6 border-b border-[#E4E7F0]">
        {([
          { key: 'tickets', label: 'My Tickets', icon: TicketIcon },
          { key: 'chat', label: 'Live Chat', icon: MessageSquare },
        ] as const).map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 pb-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === t.key ? 'text-[#4d7cff] border-[#4d7cff]' : 'text-[#7F839A] border-transparent hover:text-[#0E0E23]'
            }`}>
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'tickets' && (
        <div className={`grid ${selectedId ? 'xl:grid-cols-5' : ''} gap-6`}>
          {/* Ticket list */}
          <div className={selectedId ? 'xl:col-span-2 space-y-4' : 'space-y-4'}>
            <div className="flex flex-wrap gap-2">
              {['all', 'open', 'progress', 'resolved', 'closed'].map((s) => (
                <button key={s} onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    statusFilter === s ? 'bg-[#0E0E23] text-white' : 'bg-white border border-[#E4E7F0] text-[#7F839A] hover:text-[#0E0E23]'
                  }`}>
                  {s === 'all' ? 'All' : STATUS_LABELS[s]}{s !== 'all' && ` (${(s === 'open' ? stats.open : s === 'progress' ? stats.progress : s === 'resolved' ? stats.resolved : stats.closed)})`}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-12 text-sm text-[#7F839A]"><Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading tickets…</div>
            ) : filtered.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#E4E7F0] py-12 text-center shadow-[0_2px_5px_0_rgba(19,23,38,0.05)]">
                <LifeBuoy className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                <p className="text-sm text-[#7F839A]">No tickets yet — raise one and the team will pick it up.</p>
                <Button size="sm" className="mt-3 bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs rounded-lg"
                  onClick={() => setShowNew(true)}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Raise a Ticket
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {filtered.map((t) => (
                  <button key={t.id} onClick={() => openTicket(t.id)}
                    className={`w-full text-left bg-white rounded-xl border p-4 transition-all hover:shadow-md shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] ${
                      selectedId === t.id ? 'border-[#4d7cff] ring-1 ring-[#4d7cff]' : 'border-[#E4E7F0]'
                    }`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[10px] font-semibold flex-shrink-0" style={{ background: theme.gradient }}>
                          {initials(user?.name || 'Me')}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0E0E23] truncate">{t.subject}</p>
                          <p className="text-[10px] text-[#7F839A]">{t.ref} · {timeAgo(t.updatedAt)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <Badge className={`text-[9px] h-4.5 px-2 border-0 font-medium ${STATUS_STYLES[t.status] || 'bg-[#EAEDF7] text-[#7F839A]'}`}>
                          {STATUS_LABELS[t.status] || t.status}
                        </Badge>
                        <ChevronRight className="h-3.5 w-3.5 text-[#A1A4B5]" />
                      </div>
                    </div>
                    {t.lastMessage && (
                      <p className="text-xs text-[#7F839A] mt-2 truncate">
                        {t.lastMessage.senderRole === 'admin' ? 'Support: ' : 'You: '}{t.lastMessage.body}
                      </p>
                    )}
                    <div className="flex items-center gap-1.5 mt-2">
                      <Badge className={`text-[9px] h-4 px-1.5 border-0 font-medium ${PRIORITY_STYLES[t.priority] || 'bg-[#EAEDF7] text-[#7F839A]'}`}>
                        {t.priority} priority
                      </Badge>
                      <Badge className="text-[9px] h-4 px-1.5 border-0 font-medium bg-[#F6F9FB] text-[#7F839A]">
                        {CATEGORIES.find((c) => c.value === t.category)?.label || t.category}
                      </Badge>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Conversation pane */}
          {selectedId && detail && (
            <div className="xl:col-span-3 bg-white rounded-xl border border-[#E4E7F0] shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] flex flex-col max-h-[640px]">
              <div className="flex items-start justify-between p-4 border-b border-[#E4E7F0]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#0E0E23] truncate">{detail.subject}</p>
                  <p className="text-[10px] text-[#7F839A] mt-0.5">{detail.ref} · opened {new Date(detail.createdAt).toLocaleDateString()}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <Badge className={`text-[10px] h-5 px-2 border-0 font-medium ${STATUS_STYLES[detail.status] || ''}`}>{STATUS_LABELS[detail.status] || detail.status}</Badge>
                  <button onClick={() => { setSelectedId(null); setDetail(null) }} className="text-[#A1A4B5] hover:text-[#0E0E23]"><X className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4">
                {bubbles(detail.messages)}
              </div>
              <div className="p-3 border-t border-[#E4E7F0]">
                {detail.status === 'closed' || detail.status === 'resolved' ? (
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-[#7F839A]">This ticket is {detail.status}. Re-open it if you still need help.</p>
                    <Button size="sm" variant="outline" className="text-xs h-8 border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                      onClick={() => setTicketStatus('open')}>
                      <RotateCcw className="h-3 w-3 mr-1" /> Re-open
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex gap-2">
                      <textarea value={reply} onChange={(e) => setReply(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendReply() } }}
                        placeholder="Write a reply… (Enter to send)"
                        rows={2}
                        className="flex-1 resize-none rounded-lg border border-[#E4E7F0] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#4d7cff] bg-[#F6F9FB] focus:bg-white" />
                      <Button className="bg-[#4d7cff] hover:bg-[#3a66d9] text-white rounded-lg h-10 w-10 p-0" onClick={sendReply} disabled={sending || !reply.trim()}>
                        {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      </Button>
                    </div>
                    <div className="flex justify-end mt-2">
                      <button className="text-[10px] text-[#7F839A] hover:text-[#B42318]" onClick={() => setTicketStatus('closed')}>
                        Close this ticket
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'chat' && (
        <div className="bg-white rounded-xl border border-[#E4E7F0] shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] flex flex-col max-h-[600px]">
          <div className="flex items-center justify-between p-4 border-b border-[#E4E7F0]">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full flex items-center justify-center text-white" style={{ background: theme.gradient }}>
                <Headphones className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#0E0E23]">Support Team</p>
                <p className="text-[10px] text-[#0D9488] font-medium">Typically replies within a few hours</p>
              </div>
            </div>
            {chatTicket && (
              <Badge className={`text-[10px] h-5 px-2 border-0 font-medium ${STATUS_STYLES[chatTicket.status] || ''}`}>
                {chatTicket.ref}
              </Badge>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-4 min-h-[300px]">
            {chatTicket ? (
              bubbles(chatTicket.messages)
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center py-8">
                <MessageSquare className="h-8 w-8 text-gray-300 mb-2" />
                <p className="text-sm text-[#0E0E23] font-medium">Start a live conversation</p>
                <p className="text-xs text-[#7F839A] mt-1 max-w-xs">Send the first message and our support team will join this chat.</p>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
          <div className="p-3 border-t border-[#E4E7F0] flex gap-2">
            <input value={chatDraft} onChange={(e) => setChatDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); chatTicket ? sendChat() : startChat() } }}
              placeholder={chatTicket ? 'Type a message…' : 'Describe what you need help with…'}
              className="flex-1 rounded-lg border border-[#E4E7F0] px-3 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-[#4d7cff] bg-[#F6F9FB] focus:bg-white" />
            <Button className="bg-[#4d7cff] hover:bg-[#3a66d9] text-white rounded-lg h-10 w-10 p-0"
              onClick={() => (chatTicket ? sendChat() : startChat())} disabled={chatStarting || !chatDraft.trim()}>
              {chatStarting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      )}

      {/* New-ticket dialog */}
      {showNew && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !creating && setShowNew(false)} />
          <div className="relative bg-white rounded-2xl w-full max-w-lg p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#0E0E23]">Raise a Support Ticket</h3>
              <button onClick={() => !creating && setShowNew(false)} className="text-[#A1A4B5] hover:text-[#0E0E23]"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-[#0E0E23]">Subject</label>
                <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="e.g. Cannot upload my resume"
                  className="w-full mt-1 rounded-lg border border-[#E4E7F0] px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#4d7cff]" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-[#0E0E23]">Category</label>
                  <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full mt-1 rounded-lg border border-[#E4E7F0] px-3 py-2 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-[#4d7cff]">
                    {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-[#0E0E23]">Priority</label>
                  <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    className="w-full mt-1 rounded-lg border border-[#E4E7F0] px-3 py-2 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-[#4d7cff]">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-[#0E0E23]">Describe the issue</label>
                <textarea value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })}
                  rows={4} placeholder="What happened, what you expected, and any error you saw…"
                  className="w-full mt-1 rounded-lg border border-[#E4E7F0] px-3 py-2 text-sm resize-none focus:outline-none focus:ring-1 focus:ring-[#4d7cff]" />
              </div>
              {formError && <p className="text-xs text-[#B42318]">{formError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <Button variant="outline" className="text-xs h-9 border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                  onClick={() => setShowNew(false)} disabled={creating}>Cancel</Button>
                <Button className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs h-9 rounded-lg font-semibold"
                  onClick={createTicket} disabled={creating}>
                  {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Send className="h-3.5 w-3.5 mr-1.5" />}
                  Raise Ticket
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
