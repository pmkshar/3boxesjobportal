/**
 * Email Sender Utility — 3 Boxes Jobs
 *
 * Uses Resend SDK for sending emails.
 * Supports single and batch sending with rate limiting and retry logic.
 */

import { Resend } from 'resend'
import { templateRegistry, type TemplateName } from './templates'

// ─── Configuration ────────────────────────────────────────────────

const DEFAULT_FROM = '3 Boxes Jobs <onboarding@3boxesjobs.com>'
const MAX_RETRIES = 3
const RETRY_DELAY_MS = 1000
const BATCH_RATE_LIMIT = 10 // max 10 emails per second
const BATCH_INTERVAL_MS = 1000 // 1 second between batches

// ─── Resend Client (Lazy Singleton) ───────────────────────────────

let resendClient: Resend | null = null

function getResendClient(): Resend {
  if (!resendClient) {
    const apiKey = process.env.RESEND_API_KEY
    if (!apiKey) {
      throw new Error('RESEND_API_KEY is not configured. Set it in your environment variables.')
    }
    resendClient = new Resend(apiKey)
  }
  return resendClient
}

// ─── Types ────────────────────────────────────────────────────────

export interface SendEmailOptions {
  to: string
  subject: string
  html: string
  from?: string
  replyTo?: string
}

export interface SendTemplateEmailOptions {
  to: string
  templateName: TemplateName
  data: Record<string, unknown>
  from?: string
  replyTo?: string
}

export interface BatchEmailResult {
  email: string
  status: 'sent' | 'failed'
  error?: string
}

export interface BatchSendResult {
  total: number
  sent: number
  failed: number
  results: BatchEmailResult[]
  durationMs: number
}

// ─── Core Send Functions ──────────────────────────────────────────

/**
 * Send a single email with retry logic.
 */
export async function sendEmail(options: SendEmailOptions): Promise<{ success: boolean; error?: string; id?: string }> {
  const resend = getResendClient()

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const { data, error } = await resend.emails.send({
        from: options.from || DEFAULT_FROM,
        to: [options.to],
        subject: options.subject,
        html: options.html,
        ...(options.replyTo ? { replyTo: [options.replyTo] } : {}),
      })

      if (error) {
        console.error(`[email] Send failed (attempt ${attempt}/${MAX_RETRIES}):`, error)
        if (attempt === MAX_RETRIES) {
          return { success: false, error: String(error) }
        }
        await delay(RETRY_DELAY_MS * attempt)
        continue
      }

      return { success: true, id: data?.id }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[email] Send error (attempt ${attempt}/${MAX_RETRIES}):`, message)
      if (attempt === MAX_RETRIES) {
        return { success: false, error: message }
      }
      await delay(RETRY_DELAY_MS * attempt)
    }
  }

  return { success: false, error: 'Max retries exceeded' }
}

/**
 * Send an email using a template name and data object.
 */
export async function sendTemplateEmail(options: SendTemplateEmailOptions): Promise<{ success: boolean; error?: string; id?: string }> {
  const templateFn = templateRegistry[options.templateName]
  if (!templateFn) {
    return { success: false, error: `Unknown template: ${options.templateName}` }
  }

  try {
    const { subject, html } = templateFn(options.data)
    return sendEmail({
      to: options.to,
      subject,
      html,
      from: options.from,
      replyTo: options.replyTo,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[email] Template render error for "${options.templateName}":`, message)
    return { success: false, error: message }
  }
}

/**
 * Send emails in batch with rate limiting (max BATCH_RATE_LIMIT per second).
 * Processes in chunks to avoid hitting Resend API limits.
 */
export async function sendBatchEmails(
  emails: SendEmailOptions[],
  onProgress?: (sent: number, failed: number, total: number) => void
): Promise<BatchSendResult> {
  const startTime = Date.now()
  const results: BatchEmailResult[] = []

  // Process in chunks of BATCH_RATE_LIMIT
  for (let i = 0; i < emails.length; i += BATCH_RATE_LIMIT) {
    const chunk = emails.slice(i, i + BATCH_RATE_LIMIT)

    // Send chunk in parallel
    const chunkResults = await Promise.all(
      chunk.map(async (email) => {
        const result = await sendEmail(email)
        return {
          email: email.to,
          status: result.success ? 'sent' as const : 'failed' as const,
          error: result.error,
        }
      })
    )

    results.push(...chunkResults)

    // Report progress
    if (onProgress) {
      const sentSoFar = results.filter(r => r.status === 'sent').length
      const failedSoFar = results.filter(r => r.status === 'failed').length
      onProgress(sentSoFar, failedSoFar, emails.length)
    }

    // Rate limit: wait before sending next chunk (unless this is the last chunk)
    if (i + BATCH_RATE_LIMIT < emails.length) {
      await delay(BATCH_INTERVAL_MS)
    }
  }

  const sent = results.filter(r => r.status === 'sent').length
  const failed = results.filter(r => r.status === 'failed').length

  return {
    total: emails.length,
    sent,
    failed,
    results,
    durationMs: Date.now() - startTime,
  }
}

/**
 * Send template emails in batch with rate limiting.
 */
export async function sendBatchTemplateEmails(
  emails: SendTemplateEmailOptions[],
  onProgress?: (sent: number, failed: number, total: number) => void
): Promise<BatchSendResult> {
  const startTime = Date.now()
  const results: BatchEmailResult[] = []

  for (let i = 0; i < emails.length; i += BATCH_RATE_LIMIT) {
    const chunk = emails.slice(i, i + BATCH_RATE_LIMIT)

    const chunkResults = await Promise.all(
      chunk.map(async (email) => {
        const result = await sendTemplateEmail(email)
        return {
          email: email.to,
          status: result.success ? 'sent' as const : 'failed' as const,
          error: result.error,
        }
      })
    )

    results.push(...chunkResults)

    if (onProgress) {
      const sentSoFar = results.filter(r => r.status === 'sent').length
      const failedSoFar = results.filter(r => r.status === 'failed').length
      onProgress(sentSoFar, failedSoFar, emails.length)
    }

    if (i + BATCH_RATE_LIMIT < emails.length) {
      await delay(BATCH_INTERVAL_MS)
    }
  }

  const sent = results.filter(r => r.status === 'sent').length
  const failed = results.filter(r => r.status === 'failed').length

  return {
    total: emails.length,
    sent,
    failed,
    results,
    durationMs: Date.now() - startTime,
  }
}

// ─── Utility ──────────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Check if the Resend API key is configured.
 */
export function isResendConfigured(): boolean {
  return !!process.env.RESEND_API_KEY
}
