'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuthStore } from '@/lib/store'
import { apiFetch, apiErrorMessage } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  ASSISTANT_NAME, ASSISTANT_TAGLINE, DEFAULT_SUPPORT_EMAIL, OPEN_ASSISTANT_EVENT, SUPPORT_CATEGORIES,
  audienceFromRole, isYesAnswer, quickRepliesFor, type Audience, type SupportCategory,
} from '@/lib/ismarq/shared'
import { ArrowUp, LifeBuoy, Loader2, Send, Sparkles, Square, X } from 'lucide-react'

/**
 * iSmarq AI — the floating support assistant.
 *
 * A chat panel that answers questions about the portal. Answers come from /api/support/chat as
 * a server-sent stream: questions the portal's knowledge base covers are answered at once,
 * anything else by the AI model, word by word. "Raise a support request" opens a short form whose
 * message is e-mailed to the team (support@3boxesjobs.com) together with the chat that led to it.
 *
 * The conversation is kept for the browser session. The window event `ismarq:open` (see
 * openAssistant) opens the panel — used by the first-login steps.
 */

type Engine = 'kb' | 'ai' | 'fallback'

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  engine?: Engine
  intent?: string
  /** The answer ended by offering a support request — a "yes" from the user then opens the form. */
  offerRequest?: boolean
  quickReplies?: string[]
}

type StreamEvent =
  | { t: 'meta'; engine: Engine; intent?: string; quickReplies: string[]; offerRequest: boolean }
  | { t: 'delta'; text: string }
  | { t: 'done'; failed?: boolean; offerRequest?: boolean }

type Mode = 'chat' | 'request' | 'sent'

/** Conversation lines kept in session storage. */
const STORAGE_KEY = '3boxes-ismarq'
/** Set once the one-time hint bubble was shown, so it never comes back. */
const TEASER_KEY = '3boxes-ismarq-teaser'
const TEASER_DELAY_MS = 9000
const MAX_STORED_MESSAGES = 40
/** Deltas are collected this long before the answer bubble is updated. */
const FLUSH_INTERVAL_MS = 45

const CATEGORY_BY_INTENT: Record<string, SupportCategory> = {
  forgot_password: 'sign-in', login_problem: 'sign-in', first_login: 'sign-in', change_password: 'sign-in',
  find_jobs: 'jobs', apply: 'jobs', cv_resume: 'jobs', interview: 'jobs',
  post_job: 'posting', my_jobs: 'posting',
  account_profile: 'account', email_verification: 'account', company_verification: 'account',
  pricing: 'billing',
}

const UNREACHABLE = `Sorry — I could not be reached just now. Please try again, or raise a support request and the team will help you.`

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function greeting(audience: Audience, firstName?: string): ChatMessage {
  const hello = firstName ? `Hello, ${firstName}!` : 'Hello!'
  const who = audience === 'GUEST'
    ? 'Ask me anything about finding jobs, posting one, your account or plans'
    : 'Ask me anything about using the portal — jobs, applications, your account or plans'
  return {
    id: 'greeting',
    role: 'assistant',
    text: `${hello} I'm ${ASSISTANT_NAME}, the support assistant of 3 Boxes Jobs. ${who}. If something is not working, I can raise a support request for you — it goes straight to our team by e-mail.`,
    quickReplies: quickRepliesFor(audience),
  }
}

/** The stored conversation: `{ ownerId, messages }` — ownerId is null for a visitor. */
function loadConversation(ownerId: string | null): ChatMessage[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed?.messages) || (parsed.ownerId ?? null) !== ownerId) return []
    return parsed.messages
      .filter((item): item is ChatMessage =>
        !!item && typeof item === 'object' &&
        (item.role === 'user' || item.role === 'assistant') && typeof item.text === 'string' && item.text.trim().length > 0)
      .slice(-MAX_STORED_MESSAGES)
  } catch {
    return []
  }
}

/** Reads the `data: {json}` lines of the stream and calls `onEvent` for each. */
async function readStream(response: Response, onEvent: (event: StreamEvent) => void): Promise<void> {
  const reader = response.body?.getReader()
  if (!reader) throw new Error('The assistant sent an empty answer.')
  const decoder = new TextDecoder()
  let buffer = ''

  const handleBlock = (block: string) => {
    for (const line of block.split('\n')) {
      if (!line.startsWith('data:')) continue
      try { onEvent(JSON.parse(line.slice(5).trim()) as StreamEvent) } catch { /* not an event line */ }
    }
  }

  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let cut = buffer.indexOf('\n\n')
    while (cut !== -1) {
      handleBlock(buffer.slice(0, cut))
      buffer = buffer.slice(cut + 2)
      cut = buffer.indexOf('\n\n')
    }
  }
  if (buffer.trim()) handleBlock(buffer)
}

async function responseMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json()
    return typeof body?.error === 'string' ? body.error : fallback
  } catch {
    return fallback
  }
}

export function IsmarqAssistant() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const user = useAuthStore((state) => state.user)

  const [open, setOpen] = useState(false)
  const [teaser, setTeaser] = useState(false)
  const [mode, setMode] = useState<Mode>('chat')
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [awaitingRequest, setAwaitingRequest] = useState(false)
  const [error, setError] = useState('')

  const [category, setCategory] = useState<SupportCategory>('other')
  const [subject, setSubject] = useState('')
  const [details, setDetails] = useState('')
  const [email, setEmail] = useState('')
  const [sendingRequest, setSendingRequest] = useState(false)
  const [requestError, setRequestError] = useState('')
  const [reference, setReference] = useState('')

  const messagesRef = useRef<ChatMessage[]>([])
  const lastSentText = useRef('')
  const busyRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const loadedRef = useRef(false)
  const stickToBottom = useRef(true)
  const composerRef = useRef<HTMLTextAreaElement | null>(null)

  const audience = audienceFromRole(isAuthenticated ? user?.role : null)
  const firstName = isAuthenticated ? user?.name?.split(' ')[0] || undefined : undefined
  const ownerId = isAuthenticated && user ? user.id : null

  messagesRef.current = messages

  const goToBottom = useCallback((smooth = false) => {
    const list = listRef.current
    if (!list || !stickToBottom.current) return
    list.scrollTo({ top: list.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }, [])

  useEffect(() => { goToBottom() }, [messages, goToBottom])

  // The one-time hint bubble, desktop only, after the visitor has had a look around.
  useEffect(() => {
    let seen = false
    try { seen = window.localStorage.getItem(TEASER_KEY) === '1' } catch { /* storage blocked */ }
    if (seen || !window.matchMedia('(min-width: 1024px)').matches) return
    const timer = setTimeout(() => setTeaser(true), TEASER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  const markTeaserSeen = () => {
    setTeaser(false)
    try { window.localStorage.setItem(TEASER_KEY, '1') } catch { /* storage blocked */ }
  }

  const openPanel = useCallback(() => {
    markTeaserSeen()
    // The first time it is opened, a conversation from earlier in this tab is continued.
    if (!loadedRef.current) {
      loadedRef.current = true
      setMessages(loadConversation(ownerId))
    }
    setMessages((current) => (current.length ? current : [greeting(audience, firstName)]))
    setOpen(true)
    setMode((current) => (current === 'sent' ? 'chat' : current))
    // Focusing opens the keyboard on phones, which would cover the greeting.
    if (window.matchMedia('(pointer: fine)').matches) {
      setTimeout(() => composerRef.current?.focus(), 60)
    }
  }, [audience, firstName, ownerId])

  useEffect(() => {
    const onOpen = () => openPanel()
    window.addEventListener(OPEN_ASSISTANT_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_ASSISTANT_EVENT, onOpen)
  }, [openPanel])

  // The conversation survives navigation inside the tab.
  useEffect(() => {
    if (!open || messages.length === 0) return
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ownerId, messages: messages.slice(-MAX_STORED_MESSAGES) }))
    } catch { /* storage blocked */ }
  }, [messages, open, ownerId])

  // Escape closes; on phones the sheet covers most of the page, so the page behind stays still.
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const smallScreen = window.matchMedia('(max-width: 639px)')
    const previous = document.body.style.overflow
    if (smallScreen.matches) document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previous
    }
  }, [open])

  const openRequestForm = useCallback(() => {
    setAwaitingRequest(false)
    setRequestError('')
    // Pre-select the topic from the last answer, when there was one.
    let nextCategory: SupportCategory = 'other'
    for (let index = messagesRef.current.length - 1; index >= 0; index -= 1) {
      const message = messagesRef.current[index]
      const guessed = message.role === 'assistant' && message.intent ? CATEGORY_BY_INTENT[message.intent] : undefined
      if (guessed) { nextCategory = guessed; break }
    }
    setCategory(nextCategory)
    setMode('request')
  }, [])

  const send = useCallback(async (raw: string) => {
    const text = raw.trim()
    if (!text || busyRef.current) return

    // The assistant just offered a support request and the user agreed — open the form.
    if (awaitingRequest && isYesAnswer(text)) {
      setAwaitingRequest(false)
      setMessages((current) => [...current, { id: newId('u'), role: 'user', text }])
      openRequestForm()
      return
    }

    lastSentText.current = text
    setAwaitingRequest(false)
    setError('')
    setInput('')
    stickToBottom.current = true
    busyRef.current = true
    setBusy(true)
    setWaiting(true)
    setMessages((current) => [
      ...current,
      { id: newId('u'), role: 'user', text },
      { id: newId('a'), role: 'assistant', text: '' },
    ])

    const controller = new AbortController()
    abortRef.current = controller
    // The server keeps the last few turns as context.
    const history = messagesRef.current.slice(-9)
    let pending = ''
    let firstPiece = true
    let offered = false
    const flush = () => {
      if (!pending) return
      const piece = pending
      pending = ''
      if (firstPiece) {
        firstPiece = false
        setWaiting(false)
      }
      setMessages((current) => replaceLast(current, (last) => ({ ...last, text: last.text + piece })))
    }
    const flushTimer = setInterval(flush, FLUSH_INTERVAL_MS)

    try {
      const response = await apiFetch('/api/support/chat', {
        method: 'POST',
        body: JSON.stringify({ messages: [...history, { role: 'user', text }], role: user?.role }),
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(await responseMessage(response, UNREACHABLE))

      await readStream(response, (event) => {
        if (event.t === 'meta') {
          const updates: Partial<ChatMessage> = { engine: event.engine }
          if (event.intent) updates.intent = event.intent
          if (event.quickReplies?.length) updates.quickReplies = event.quickReplies
          if (event.offerRequest) {
            offered = true
            updates.offerRequest = true
          }
          setMessages((current) => replaceLast(current, (last) => ({ ...last, ...updates })))
        } else if (event.t === 'delta') {
          pending += event.text
        } else if (event.t === 'done' && event.offerRequest) {
          offered = true
          setMessages((current) => replaceLast(current, (last) => ({ ...last, offerRequest: true })))
        }
      })
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        // Stopped by the user: a bubble that stayed empty is removed.
        setMessages((current) => {
          const last = current[current.length - 1]
          return last && last.role === 'assistant' && !last.text ? current.slice(0, -1) : current
        })
      } else {
        offered = true
        setError(apiErrorMessage(err, UNREACHABLE))
        setMessages((current) => replaceLast(current, (last) =>
          last.text ? last : { ...last, text: UNREACHABLE, offerRequest: true }))
      }
    } finally {
      clearInterval(flushTimer)
      flush()
      setWaiting(false)
      setBusy(false)
      busyRef.current = false
      abortRef.current = null
    }

    // After the answer: typing "yes" opens the support-request form instead of a new question.
    setAwaitingRequest(offered)
  }, [awaitingRequest, openRequestForm, user?.role])

  const stop = () => abortRef.current?.abort()

  const newConversation = () => {
    setMessages([greeting(audience, firstName)])
    setAwaitingRequest(false)
    setError('')
    setMode('chat')
  }

  const submitRequest = async (event: FormEvent) => {
    event.preventDefault()
    if (sendingRequest) return
    setRequestError('')
    setSendingRequest(true)
    try {
      const response = await apiFetch('/api/support/request', {
        method: 'POST',
        body: JSON.stringify({
          category,
          subject: subject.trim() || undefined,
          message: details.trim(),
          // Only read for visitors; signed-in users are taken from their token.
          email: isAuthenticated ? undefined : email.trim(),
          page: window.location.pathname,
          conversation: messagesRef.current.slice(-8).map((message) => ({ role: message.role, text: message.text })),
        }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || !body?.ok) {
        throw new Error(typeof body?.error === 'string' ? body.error : 'Your request could not be sent. Please try again.')
      }
      setReference(String(body.ref || ''))
      setSubject('')
      setDetails('')
      setMessages((current) => [
        ...current,
        {
          id: newId('a'),
          role: 'assistant',
          text: `I have sent your support request${body.ref ? ` (${body.ref})` : ''} to the team at ${DEFAULT_SUPPORT_EMAIL}. They will reply to your e-mail address.`,
        },
      ])
      setMode('sent')
    } catch (err) {
      setRequestError(apiErrorMessage(err, 'Your request could not be sent. Please try again.'))
    } finally {
      setSendingRequest(false)
    }
  }

  const last = messages[messages.length - 1]
  const showReplies = !busy && !error && last?.role === 'assistant' && !!last.quickReplies?.length
  const greetingOnly = messages.length === 1 && messages[0].id === 'greeting'

  return (
    <>
      {teaser && !open && (
        <div className="fixed right-6 bottom-[5.5rem] z-[75] hidden lg:block">
          <div className="relative max-w-[240px] rounded-2xl rounded-br-sm bg-white border border-[#e0e6f7] shadow-xl p-3.5 pr-9 text-sm text-[#0f172a]">
            <button
              type="button"
              aria-label="Dismiss"
              onClick={markTeaserSeen}
              className="absolute right-2 top-2 rounded-full p-0.5 text-[#7F839A] hover:text-[#0f172a]"
            >
              <X className="h-4 w-4" />
            </button>
            Questions about the portal? Ask <span className="font-semibold text-[#0E0E23]">{ASSISTANT_NAME}</span>.
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={openPanel}
        aria-label={`Chat with ${ASSISTANT_NAME}`}
        aria-expanded={open}
        className="fixed right-4 bottom-20 sm:bottom-6 sm:right-6 z-[75] flex items-center gap-2 rounded-full pl-2.5 pr-4 h-12 text-white shadow-lg shadow-[#0E0E23]/25 transition-transform hover:scale-[1.03] active:scale-95"
        style={{ background: 'linear-gradient(135deg, #0E0E23 0%, #4d7cff 100%)' }}
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15">
          <Sparkles className="h-4.5 w-4.5" />
        </span>
        <span className="text-sm font-semibold">{ASSISTANT_NAME}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={ASSISTANT_NAME}
          className={
            // Phones: a sheet from the bottom edge. Larger screens: a window above the button.
            'fixed z-[110] flex flex-col bg-white shadow-2xl border border-[#e0e6f7] ' +
            'inset-x-0 bottom-0 h-[78dvh] rounded-t-2xl ' +
            'sm:inset-x-auto sm:right-6 sm:bottom-[5.25rem] sm:h-[min(600px,calc(100vh_-_7rem))] sm:w-[380px] sm:rounded-2xl'
          }
        >
          {/* Header */}
          <div
            className="flex items-center gap-3 px-4 py-3 text-white rounded-t-2xl"
            style={{ background: 'linear-gradient(135deg, #0E0E23 0%, #4d7cff 100%)' }}
          >
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
              <Sparkles className="h-5 w-5" />
              <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full bg-green-400 border-2 border-white" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-tight">{ASSISTANT_NAME}</p>
              <p className="text-xs text-white/80 leading-tight">{ASSISTANT_TAGLINE} · replies instantly</p>
            </div>
            {/* Icon only: a labelled button here squeezes the title column of the 380px panel. */}
            {/* The labelled entry point is "Raise a support request" under the message box. */}
            {mode === 'chat' && (
              <button
                type="button"
                onClick={openRequestForm}
                aria-label="Raise a support request"
                title="Raise a support request"
                className="hidden sm:flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
              >
                <LifeBuoy className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="shrink-0 rounded-full p-1.5 hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {mode === 'chat' && (
            <>
              <div
                ref={listRef}
                onScroll={(event) => {
                  const list = event.currentTarget
                  stickToBottom.current = list.scrollHeight - list.scrollTop - list.clientHeight < 80
                }}
                className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3 bg-[#f7f9fd]"
              >
                {messages.map((message, index) => (
                  <div key={message.id} className={message.role === 'user' ? 'flex justify-end' : 'flex justify-start gap-2'}>
                    {message.role === 'assistant' && (
                      <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white" style={{ background: 'linear-gradient(135deg, #0E0E23 0%, #4d7cff 100%)' }}>
                        <Sparkles className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <div className={message.role === 'user' ? 'max-w-[82%]' : 'max-w-[84%]'}>
                      <div
                        className={
                          message.role === 'user'
                            ? 'rounded-2xl rounded-br-sm bg-[#0E0E23] text-white px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words'
                            : 'rounded-2xl rounded-bl-sm bg-white border border-[#e0e6f7] text-[#0f172a] px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words'
                        }
                      >
                        {message.text}
                        {message.role === 'assistant' && busy && waiting && index === messages.length - 1 && (
                          <span className="inline-flex items-center gap-1 align-middle" aria-label="Typing">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#4d7cff] animate-bounce [animation-delay:0ms]" />
                            <span className="h-1.5 w-1.5 rounded-full bg-[#4d7cff] animate-bounce [animation-delay:150ms]" />
                            <span className="h-1.5 w-1.5 rounded-full bg-[#4d7cff] animate-bounce [animation-delay:300ms]" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {showReplies && (
                  <div className="flex flex-wrap gap-2 pl-9">
                    {last.quickReplies!.map((reply) => (
                      <button
                        key={reply}
                        type="button"
                        onClick={() => void send(reply)}
                        className="rounded-full border border-[#c7d2fe] bg-white text-[#4d7cff] px-3 py-1.5 text-xs font-semibold hover:bg-[#eef2ff]"
                      >
                        {reply}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <div className="mx-4 mb-2 rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-2">
                  <span className="flex-1">{error}</span>
                  {lastSentText.current && (
                    <button type="button" className="font-semibold underline" onClick={() => void send(lastSentText.current)}>
                      Try again
                    </button>
                  )}
                </div>
              )}

              <div className="border-t border-[#e0e6f7] bg-white p-3 rounded-b-2xl">
                <div className="flex items-end gap-2 rounded-2xl border border-[#e0e6f7] bg-[#f7f9fd] focus-within:border-[#4d7cff] px-3 py-2">
                  <textarea
                    ref={composerRef}
                    value={input}
                    rows={1}
                    maxLength={1000}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        void send(input)
                      }
                    }}
                    placeholder="Type your question…"
                    aria-label="Type your question"
                    className="min-h-9 max-h-28 flex-1 resize-none bg-transparent py-2 text-sm text-[#0f172a] placeholder:text-[#94a3b8] outline-none"
                  />
                  {busy ? (
                    <button
                      type="button"
                      onClick={stop}
                      aria-label="Stop answering"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0E0E23] text-white hover:bg-[#4d7cff]"
                    >
                      <Square className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void send(input)}
                      disabled={!input.trim()}
                      aria-label="Send"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#4d7cff] text-white hover:bg-[#2f52d9] disabled:opacity-40"
                    >
                      <ArrowUp className="h-4.5 w-4.5" />
                    </button>
                  )}
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={openRequestForm}
                    className="flex items-center gap-1.5 text-xs font-semibold text-[#4d7cff] hover:underline"
                  >
                    <LifeBuoy className="h-4 w-4" /> Raise a support request
                  </button>
                  {!greetingOnly && !busy && (
                    <button type="button" onClick={newConversation} className="text-xs text-[#7F839A] hover:underline">
                      New chat
                    </button>
                  )}
                </div>
              </div>
            </>
          )}

          {mode === 'request' && (
            <form onSubmit={submitRequest} className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 bg-[#f7f9fd]">
              <div>
                <p className="text-base font-bold text-[#0E0E23]">Raise a support request</p>
                <p className="mt-1 text-sm text-[#334155]">
                  Describe what you need. Your message is e-mailed to the team at {DEFAULT_SUPPORT_EMAIL}
                  {isAuthenticated ? ', and they reply to your e-mail address.' : ', and they reply to the e-mail address you give here.'}
                </p>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#0E0E23]">What is it about?</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value as SupportCategory)}
                  className="h-10 w-full rounded-lg border border-[#e0e6f7] bg-white px-3 text-sm text-[#0f172a] outline-none focus:border-[#4d7cff]"
                >
                  {SUPPORT_CATEGORIES.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#0E0E23]">Subject <span className="font-normal text-[#7F839A]">(optional)</span></span>
                <Input
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  maxLength={120}
                  placeholder="A few words"
                  className="bg-white border-[#e0e6f7]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#0E0E23]">What do you need help with?</span>
                <Textarea
                  value={details}
                  onChange={(event) => setDetails(event.target.value)}
                  rows={5}
                  maxLength={3000}
                  autoFocus
                  placeholder="For example: I cannot sign in with the password from the invitation e-mail."
                  className="bg-white border-[#e0e6f7]"
                />
              </label>

              {!isAuthenticated && (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-[#0E0E23]">Your e-mail address</span>
                  <Input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    maxLength={200}
                    placeholder="name@example.com — the team replies here"
                    className="bg-white border-[#e0e6f7]"
                  />
                </label>
              )}

              {requestError && <p className="text-sm text-rose-600">{requestError}</p>}

              <div className="flex items-center gap-3">
                <Button type="button" variant="ghost" className="text-[#7F839A]" onClick={() => setMode('chat')}>
                  Back to chat
                </Button>
                <Button
                  type="submit"
                  className="ml-auto text-white bg-[#4d7cff] hover:bg-[#2f52d9]"
                  disabled={sendingRequest || details.trim().length < 5}
                >
                  {sendingRequest ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Send request
                </Button>
              </div>
            </form>
          )}

          {mode === 'sent' && (
            <div className="flex-1 overflow-y-auto p-6 bg-[#f7f9fd]">
              <div className="rounded-2xl bg-white border border-[#e0e6f7] p-5 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600">
                  <LifeBuoy className="h-6 w-6" />
                </span>
                <p className="mt-3 text-base font-bold text-[#0E0E23]">Your request is with the team</p>
                {reference && (
                  <p className="mt-1 text-sm text-[#334155]">
                    Reference <span className="font-semibold text-[#0E0E23]">{reference}</span>
                  </p>
                )}
                <p className="mt-2 text-sm text-[#7F839A]">
                  It was e-mailed to {DEFAULT_SUPPORT_EMAIL}. The team will reply to{' '}
                  {isAuthenticated ? 'your e-mail address' : 'the e-mail address you gave'} — keep the reference in case you ask about it.
                </p>
                <div className="mt-5 flex flex-col gap-2">
                  <Button className="text-white bg-[#0E0E23] hover:bg-[#4d7cff]" onClick={() => setMode('chat')}>
                    Back to chat
                  </Button>
                  <Button variant="ghost" className="text-[#7F839A]" onClick={() => setOpen(false)}>
                    Close
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}

/** Applies `update` to the last message (the bubble being streamed into). */
function replaceLast(messages: ChatMessage[], update: (last: ChatMessage) => ChatMessage): ChatMessage[] {
  if (messages.length === 0) return messages
  return [...messages.slice(0, -1), update(messages[messages.length - 1])]
}
