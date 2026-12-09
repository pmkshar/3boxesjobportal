'use client'

/**
 * SupportChatWidget — floating live-chat launcher for the candidate,
 * employer and recruiter dashboards.
 *
 * A round bubble (stacked above the AI assistant in the corner) opens a
 * messenger-style popup backed by the same transport as the Support Center:
 * a persistent ticket with category "chat" that the support team answers
 * from /admin/support. Polls while open so replies appear on their own.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/lib/api-client'
import { useAuthStore } from '@/lib/store'
import { Headphones, Loader2, MessageSquare, Send, X } from 'lucide-react'

type ChatTicket = {
  id: string
  ref: string
  status: string
  messages: { id: string; senderRole: string; senderName: string; body: string; createdAt: string }[]
}

export function SupportChatWidget() {
  const { user } = useAuthStore()
  const [open, setOpen] = useState(false)
  const [ticket, setTicket] = useState<ChatTicket | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement | null>(null)

  const loadChat = useCallback(async () => {
    const res = await apiFetch('/api/support/tickets')
    if (!res.ok) return
    const data = await res.json()
    const chats = (data.tickets || []).filter((t: { category: string; status: string }) => t.category === 'chat')
    const openChat = chats.find((t: { status: string }) => t.status === 'open' || t.status === 'progress')
    if (openChat) {
      const r = await apiFetch(`/api/support/tickets/${openChat.id}`)
      if (r.ok) setTicket((await r.json()).ticket)
    } else {
      setTicket(null)
    }
  }, [])

  useEffect(() => { if (open) loadChat() }, [open, loadChat])
  useEffect(() => {
    if (!open) return
    const t = setInterval(loadChat, 6000)
    return () => clearInterval(t)
  }, [open, loadChat])
  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [open, ticket?.messages.length])

  const send = async () => {
    const text = draft.trim()
    if (!text) return
    setBusy(true)
    try {
      if (ticket) {
        await apiFetch(`/api/support/tickets/${ticket.id}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text }),
        })
      } else {
        await apiFetch('/api/support/tickets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: 'Live chat with support', category: 'chat', priority: 'medium', message: text }),
        })
      }
      setDraft('')
      await loadChat()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {/* Launcher — stacked above the AI assistant bubble */}
      <button
        onClick={() => setOpen(!open)}
        aria-label={open ? 'Close support chat' : 'Open support chat'}
        className="fixed right-6 bottom-36 z-[78] hidden sm:flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg hover:scale-105 transition-transform"
        style={{ background: 'linear-gradient(135deg,#F59E0B,#F97316)' }}>
        {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
      </button>
      <button
        onClick={() => setOpen(!open)}
        aria-label={open ? 'Close support chat' : 'Open support chat'}
        className="fixed right-4 bottom-4 z-[78] sm:hidden flex h-12 w-12 items-center justify-center rounded-full text-white shadow-lg"
        style={{ background: 'linear-gradient(135deg,#F59E0B,#F97316)' }}>
        {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
      </button>

      {/* Popup messenger */}
      {open && (
        <div className="fixed z-[80] inset-x-3 bottom-20 sm:inset-x-auto sm:right-6 sm:bottom-48 sm:w-[360px] bg-white rounded-2xl border border-[#E4E7F0] shadow-2xl overflow-hidden flex flex-col">
          <div className="flex items-center gap-2.5 px-4 py-3" style={{ background: 'linear-gradient(135deg,#4d7cff,#7C5CFC)' }}>
            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
              <Headphones className="h-4 w-4 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white">Support Team</p>
              <p className="text-[10px] text-white/80">Typically replies within a few hours</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-white/80 hover:text-white" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[220px] max-h-[320px] bg-[#F6F9FB]">
            {ticket ? (
              ticket.messages.map((m) => {
                const mine = m.senderRole === 'user'
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                      mine ? 'text-white rounded-br-sm' : 'bg-white text-[#0E0E23] rounded-bl-sm border border-[#E4E7F0]'
                    }`} style={mine ? { background: '#4d7cff' } : undefined}>
                      <p className="whitespace-pre-wrap break-words">{m.body}</p>
                      <p className={`text-[9px] mt-1 ${mine ? 'text-white/70' : 'text-[#7F839A]'}`}>
                        {m.senderName} · {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                )
              })
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center py-6">
                <MessageSquare className="h-7 w-7 text-gray-300 mb-2" />
                <p className="text-sm text-[#0E0E23] font-medium">Hi {user?.name?.split(' ')[0] || 'there'}!</p>
                <p className="text-xs text-[#7F839A] mt-1 max-w-[240px]">Send us a message and the support team will join this chat.</p>
              </div>
            )}
            <div ref={endRef} />
          </div>
          <div className="p-2.5 border-t border-[#E4E7F0] flex gap-2 bg-white">
            <input value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send() } }}
              placeholder="Type a message…"
              className="flex-1 rounded-lg border border-[#E4E7F0] px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#4d7cff] bg-[#F6F9FB] focus:bg-white" />
            <button onClick={send} disabled={busy || !draft.trim()}
              className="bg-[#4d7cff] hover:bg-[#3a66d9] disabled:opacity-50 text-white rounded-lg h-9 w-9 flex items-center justify-center" aria-label="Send">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
