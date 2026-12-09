'use client'

/**
 * AdminChatWidget — the floating yellow chat bubble on the admin dashboard.
 *
 * Opens a slide-over where the support team sees every live conversation
 * (portal tickets with category "chat") and can reply in place. Same
 * transport as the Support Tickets view; replies notify the user and mark
 * the conversation in progress.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/lib/api-client'
import { toast } from 'sonner'
import { ArrowLeft, Headphones, Loader2, MessageSquare, Send, X } from 'lucide-react'

type ChatRow = {
  id: string
  ref: string
  subject: string
  category: string
  status: string
  updatedAt: string
  user?: { name: string; email: string; role: string }
  lastMessage?: { body: string; senderRole: string; createdAt: string } | null
}

type ChatDetail = ChatRow & {
  messages: { id: string; senderRole: string; senderName: string; body: string; createdAt: string }[]
}

function initials(name: string): string {
  return name.split(/\s+/).map((n) => n[0]).slice(0, 2).join('').toUpperCase() || '?'
}

function timeAgo(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  if (h < 24) return `${h} hr ago`
  return `${Math.round(h / 24)}d ago`
}

export function AdminChatWidget() {
  const [open, setOpen] = useState(false)
  const [chats, setChats] = useState<ChatRow[]>([])
  const [selected, setSelected] = useState<ChatDetail | null>(null)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(false)
  const endRef = useRef<HTMLDivElement | null>(null)

  const loadChats = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await apiFetch('/api/support/tickets')
      if (res.ok) {
        const data = await res.json()
        setChats((data.tickets || []).filter((t: ChatRow) => t.category === 'chat'))
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [])

  useEffect(() => { if (open) loadChats() }, [open, loadChats])
  useEffect(() => {
    if (!open) return
    const t = setInterval(() => {
      if (selected) refreshSelected(selected.id)
      else loadChats(true)
    }, 6000)
    return () => clearInterval(t)
  }, [open, selected, loadChats])

  const refreshSelected = useCallback(async (id: string) => {
    const res = await apiFetch(`/api/support/tickets/${id}`)
    if (res.ok) setSelected((await res.json()).ticket)
  }, [])

  useEffect(() => {
    if (open && selected) endRef.current?.scrollIntoView({ block: 'end' })
  }, [open, selected?.messages.length])

  const openThread = async (id: string) => {
    await refreshSelected(id)
  }

  const send = async () => {
    if (!selected || !draft.trim()) return
    setSending(true)
    try {
      const res = await apiFetch(`/api/support/tickets/${selected.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: draft.trim() }),
      })
      if (res.ok) {
        setDraft('')
        await refreshSelected(selected.id)
        loadChats(true)
      } else {
        toast.error('The reply could not be sent.')
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {/* Yellow launcher — stacked above the AI assistant bubble */}
      <button onClick={() => setOpen(!open)} aria-label={open ? 'Close support conversations' : 'Open support conversations'}
        className="fixed right-6 bottom-36 z-[78] hidden sm:flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg hover:scale-105 transition-transform"
        style={{ background: 'linear-gradient(135deg,#F5B60F,#F59E0B)' }}>
        {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
      </button>
      <button onClick={() => setOpen(!open)} aria-label={open ? 'Close support conversations' : 'Open support conversations'}
        className="fixed right-4 bottom-20 z-[78] sm:hidden flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg"
        style={{ background: 'linear-gradient(135deg,#F5B60F,#F59E0B)' }}>
        {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
      </button>

      {/* Slide-over */}
      {open && (
        <div className="fixed inset-0 z-[90]">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-0 h-full w-full sm:w-[400px] bg-white shadow-2xl flex flex-col">
            <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-[#E4E7F0]">
              {selected && (
                <button onClick={() => setSelected(null)} className="text-[#7F839A] hover:text-[#0E0E23]" aria-label="Back to conversations">
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="w-9 h-9 rounded-full flex items-center justify-center text-white" style={{ background: 'linear-gradient(135deg,#F5B60F,#F59E0B)' }}>
                <Headphones className="h-4 w-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-[#0E0E23]">{selected ? (selected.user?.name || 'Conversation') : 'Support Conversations'}</p>
                <p className="text-[10px] text-[#7F839A]">{selected ? selected.ref : `${chats.length} live chat${chats.length === 1 ? '' : 's'}`}</p>
              </div>
              <button onClick={() => setOpen(false)} className="text-[#A1A4B5] hover:text-[#0E0E23]" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>

            {!selected ? (
              <div className="flex-1 overflow-y-auto">
                {loading ? (
                  <div className="flex items-center justify-center gap-2 py-14 text-sm text-[#7F839A]">
                    <Loader2 className="h-4 w-4 animate-spin" /> Loading conversations…
                  </div>
                ) : chats.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-8">
                    <MessageSquare className="h-8 w-8 text-gray-300 mb-2" />
                    <p className="text-sm text-[#7F839A]">No live chats yet — conversations opened by candidates, employers and recruiters appear here.</p>
                  </div>
                ) : (
                  chats.map((c) => (
                    <button key={c.id} onClick={() => openThread(c.id)}
                      className="w-full text-left flex items-start gap-3 px-4 py-3 border-b border-[#F0F3F6] hover:bg-[#F6F9FB] transition-colors">
                      <div className="w-9 h-9 rounded-full bg-[#EEF2FF] flex items-center justify-center text-[10px] font-semibold text-[#4d7cff] flex-shrink-0">
                        {initials(c.user?.name || '?')}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#0E0E23] truncate">{c.user?.name || 'Unknown'}</p>
                          <span className="text-[10px] text-[#7F839A] flex-shrink-0">{timeAgo(c.updatedAt)}</span>
                        </div>
                        <p className="text-xs text-[#7F839A] truncate">
                          {c.lastMessage ? `${c.lastMessage.senderRole === 'admin' ? 'You: ' : ''}${c.lastMessage.body}` : c.subject}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F6F9FB]">
                  {selected.messages.map((m) => {
                    const support = m.senderRole === 'admin'
                    return (
                      <div key={m.id} className={`flex ${support ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                          support ? 'text-white rounded-br-sm' : 'bg-white text-[#0E0E23] rounded-bl-sm border border-[#E4E7F0]'
                        }`} style={support ? { background: '#4d7cff' } : undefined}>
                          <p className="whitespace-pre-wrap break-words">{m.body}</p>
                          <p className={`text-[9px] mt-1 ${support ? 'text-white/70' : 'text-[#7F839A]'}`}>
                            {m.senderName} · {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                  <div ref={endRef} />
                </div>
                <div className="p-3 border-t border-[#E4E7F0] flex gap-2">
                  <input value={draft} onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send() } }}
                    placeholder="Reply as Support Team…"
                    className="flex-1 rounded-lg border border-[#E4E7F0] px-3 py-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-[#4d7cff] bg-[#F6F9FB] focus:bg-white" />
                  <button onClick={send} disabled={sending || !draft.trim()}
                    className="bg-[#4d7cff] hover:bg-[#3a66d9] disabled:opacity-50 text-white rounded-lg h-9 w-9 flex items-center justify-center" aria-label="Send reply">
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
