/**
 * iSmarq AI chat — POST /api/support/chat
 *
 * Body: { messages: [{ role: 'user' | 'assistant', text }], role?: string }
 * Answer: a text/event-stream of `data:` lines, each carrying one JSON object:
 *   { t: 'meta',  engine, intent?, quickReplies, offerRequest }   sent first
 *   { t: 'delta', text }                                            answer text as it is produced
 *   { t: 'done',  failed?, offerRequest? }                          end of the answer
 *
 * Three engines, fastest first:
 *   kb        the question matched the portal knowledge base — the verified answer, instantly
 *   ai        no match — the AI model answers, streamed token by token
 *   fallback  no match and no AI provider configured — offers a support request
 *
 * Auth: none, guests can ask too. A bearer token, when present, only tailors the answers to
 * the user's account type. The rate limit is a bucket of its own, separate from the login one.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getAuthUser } from '@/lib/auth-helpers'
import { checkBucket, getClientIP } from '@/lib/rate-limiter'
import { getAvailableProviders, streamChatCompletion, type ChatMessage } from '@/lib/ai/provider'
import { matchIntent, PORTAL_FACTS, quickRepliesAfter } from '@/lib/ismarq/knowledge'
import { ASSISTANT_NAME, audienceFromRole, type Audience } from '@/lib/ismarq/shared'
import { getRoleLabel } from '@/lib/routes'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const CHAT_LIMIT = 30
const CHAT_WINDOW_MS = 10 * 60 * 1000
const MAX_MESSAGE_CHARS = 1000
/** Earlier turns sent to the AI model, so follow-up questions keep their context. */
const MAX_HISTORY = 8
/** The AI gets this long in total; after that the user is offered a support request. */
const AI_DEADLINE_MS = 30000

type Engine = 'kb' | 'ai' | 'fallback'

type StreamEvent =
  | { t: 'meta'; engine: Engine; intent?: string; quickReplies: string[]; offerRequest: boolean }
  | { t: 'delta'; text: string }
  | { t: 'done'; failed?: boolean; offerRequest?: boolean }

const FALLBACK_ANSWER =
  "I'm sorry, I don't have a ready answer for that yet. You could rephrase it — for example about finding jobs, applying, posting a job, your password or plans. If it is something specific, raise a support request and our team will reply to you by e-mail at support@3boxesjobs.com."

interface IncomingMessage {
  role: 'user' | 'assistant'
  text: string
}

function readMessages(value: unknown): IncomingMessage[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is { role?: unknown; text?: unknown } => !!item && typeof item === 'object')
    .map((item) => ({
      role: item.role === 'assistant' ? 'assistant' as const : 'user' as const,
      text: typeof item.text === 'string' ? item.text.trim().slice(0, MAX_MESSAGE_CHARS) : '',
    }))
    .filter((item) => item.text.length > 0)
}

function systemPrompt(audience: Audience): string {
  const who = audience === 'GUEST'
    ? 'a visitor who is not signed in'
    : `a signed-in ${getRoleLabel(audience).toLowerCase()}`
  return [
    `You are ${ASSISTANT_NAME}, the friendly support assistant of 3 Boxes Jobs (https://3boxesjobs.com), an AI-powered job portal for jobs in India.`,
    "Answer the user's latest question in short, plain English — at most 90 words, with simple line breaks or dashes, no markdown.",
    'Use only the facts below. When they do not cover the question, say so in one sentence and suggest raising a support request (a button in this chat). Never invent prices, timings, e-mail addresses or features.',
    `The user is ${who}.`,
    'Facts about the portal:',
    ...PORTAL_FACTS.map((fact) => `- ${fact}`),
  ].join('\n')
}

/** Knowledge-base answers go out in a few pieces, cut at word boundaries. */
function chunkText(text: string, size = 120): string[] {
  const chunks: string[] = []
  let rest = text
  while (rest.length > size) {
    const cut = rest.lastIndexOf(' ', size)
    chunks.push(rest.slice(0, cut >= size / 2 ? cut : size))
    rest = rest.slice(cut >= size / 2 ? cut : size)
  }
  if (rest) chunks.push(rest)
  return chunks
}

/** Resolves null when `ms` passes first — used to put a ceiling on the AI step. */
function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

export async function POST(request: NextRequest) {
  const bucket = checkBucket(`ismarq-chat:${getClientIP(request)}`, CHAT_LIMIT, CHAT_WINDOW_MS)
  if (!bucket.allowed) {
    return NextResponse.json(
      { error: `You have sent many messages in a row. Please try again in ${Math.ceil(bucket.retryAfterMs / 60000)} minute(s).` },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(bucket.retryAfterMs / 1000)) } }
    )
  }

  let body: { messages?: unknown; role?: unknown }
  try {
    body = await request.json()
  } catch {
    body = {}
  }

  const messages = readMessages(body.messages).slice(-(MAX_HISTORY + 1))
  const question = messages.length ? messages[messages.length - 1] : null
  if (!question || question.role !== 'user') {
    return NextResponse.json({ error: 'Please type a question first.' }, { status: 400 })
  }

  // The account type comes from the token when there is one; a role sent by a guest is only a hint.
  const auth = await getAuthUser(request).catch(() => null)
  const role = auth?.role ?? (typeof body.role === 'string' ? body.role : null)
  const audience = audienceFromRole(role)

  const history = messages.slice(0, -1)
  const intent = matchIntent(question.text, audience)
  const quickReplies = quickRepliesAfter(intent, audience, question.text)
  const aiConfigured = getAvailableProviders().length > 0

  // Set when the browser aborts; `start` stops writing once it sees this.
  let closed = false

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder()
      const send = (event: StreamEvent) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        } catch {
          closed = true // the browser went away
        }
      }
      const finish = () => {
        if (closed) return
        closed = true
        try {
          controller.close()
        } catch {
          /* already closed */
        }
      }

      try {
        if (intent) {
          // Instant: the answer is already written, it only needs to be sent.
          send({ t: 'meta', engine: 'kb', intent: intent.id, quickReplies, offerRequest: !!intent.offerRequest })
          for (const piece of chunkText(intent.answer({ audience, question: question.text.toLowerCase() }))) {
            send({ t: 'delta', text: piece })
          }
          send({ t: 'done' })
        } else if (aiConfigured) {
          send({ t: 'meta', engine: 'ai', quickReplies, offerRequest: true })
          const chat: ChatMessage[] = [
            { role: 'system', content: systemPrompt(audience) },
            ...history.map((message) => ({ role: message.role, content: message.text }) as ChatMessage),
            { role: 'user', content: question.text },
          ]
          const iterator = streamChatCompletion(chat, {
            maxTokens: 450,
            temperature: 0.4,
            ...(process.env.AI_CHAT_MODEL ? { model: process.env.AI_CHAT_MODEL } : {}),
          })

          let received = ''
          const deadline = Date.now() + AI_DEADLINE_MS
          while (true) {
            const step = await withDeadline(iterator.next(), Math.max(1000, deadline - Date.now()))
            if (!step || step.done) break
            received += step.value
            if (step.value) send({ t: 'delta', text: step.value })
          }

          if (!received.trim()) {
            // Nothing usable came back — do not leave an empty bubble.
            send({ t: 'delta', text: FALLBACK_ANSWER })
          }
          send({ t: 'done', failed: !received.trim(), offerRequest: true })
        } else {
          send({ t: 'meta', engine: 'fallback', quickReplies, offerRequest: true })
          send({ t: 'delta', text: FALLBACK_ANSWER })
          send({ t: 'done', failed: true, offerRequest: true })
        }
      } catch (error) {
        console.error('[support/chat] Answer failed:', error)
        send({ t: 'delta', text: '\n\n— Sorry, that did not work on my side. Please try again, or raise a support request and our team will help you.' })
        send({ t: 'done', failed: true, offerRequest: true })
      }
      finish()
    },
    cancel() {
      // The browser aborted the request (user pressed Stop or closed the chat).
      closed = true
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
