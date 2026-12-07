/**
 * Email Sender Utility — 3 Boxes Jobs
 *
 * Delivery chain (first configured provider wins):
 *   1. SMTP — connection details saved in Admin → Email & SMTP, or the SMTP_* environment variables
 *   2. Resend — RESEND_API_KEY
 * Supports single and batch sending with rate limiting and retry logic.
 */

import { Resend } from 'resend'
import { templateRegistry, type TemplateName } from './templates'
import { SETTINGS_DEFAULTS, getSettings, getSmtpConfig, type EmailProvider, type SiteSettings, type SmtpConfig } from '@/lib/settings'
import { describeSmtpError, isConnectError, sendMailResilient } from '@/lib/smtp'

// ─── Configuration ────────────────────────────────────────────────

/** Resend can only send from domains verified in its dashboard, hence this fixed address. */
const RESEND_FROM = '3 Boxes Jobs <onboarding@3boxesjobs.com>'
const MAX_RETRIES = 3
const RETRY_DELAY_MS = 1000
const BATCH_RATE_LIMIT = 10 // max 10 emails per second
const BATCH_INTERVAL_MS = 1000 // 1 second between batches

export const EMAIL_NOT_CONFIGURED_MESSAGE =
  'Email delivery is not configured yet. Save the SMTP details under Admin → Email & SMTP (or set RESEND_API_KEY).'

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

// ─── Delivery configuration ───────────────────────────────────────

export interface EmailDeliveryConfig {
  provider: EmailProvider
  from: string
  replyTo: string
  smtp: SmtpConfig | null
  resendConfigured: boolean
}

/** Delivery configuration for a given settings object (database + environment already merged). */
export function deliveryConfigForSettings(settings: SiteSettings): EmailDeliveryConfig {
  const smtp = getSmtpConfig(settings)
  const resendConfigured = !!process.env.RESEND_API_KEY
  if (smtp) {
    return { provider: 'smtp', from: smtp.from, replyTo: smtp.replyTo, smtp, resendConfigured }
  }
  if (resendConfigured) {
    return { provider: 'resend', from: RESEND_FROM, replyTo: '', smtp: null, resendConfigured }
  }
  return { provider: 'none', from: '', replyTo: '', smtp: null, resendConfigured }
}

/** Resolves which provider sends mail right now and which sender address is used. */
export async function getDeliveryConfig(): Promise<EmailDeliveryConfig> {
  try {
    return deliveryConfigForSettings(await getSettings())
  } catch (error) {
    console.error('[email] Could not read email settings:', error)
    return deliveryConfigForSettings(SETTINGS_DEFAULTS)
  }
}

/** True when some provider is able to send email. */
export async function isEmailConfigured(): Promise<boolean> {
  return (await getDeliveryConfig()).provider !== 'none'
}

/** Check if the Resend API key is configured (synchronous, kept for existing callers). */
export function isResendConfigured(): boolean {
  return !!process.env.RESEND_API_KEY
}

// ─── Types ────────────────────────────────────────────────────────

export interface SendEmailOptions {
  to: string
  subject: string
  html: string
  from?: string
  replyTo?: string
  /** Pre-resolved provider — used to send with settings that are not saved yet. */
  delivery?: EmailDeliveryConfig
}

export interface SendTemplateEmailOptions {
  to: string
  templateName: TemplateName
  data: Record<string, unknown>
  from?: string
  replyTo?: string
  /** Pre-resolved provider — used to send with settings that are not saved yet. */
  delivery?: EmailDeliveryConfig
}

export interface SendEmailResult {
  success: boolean
  error?: string
  id?: string
  provider?: EmailProvider
  /** Set when nothing was sent because no provider is configured (not a delivery failure). */
  notConfigured?: boolean
  /** Set when the mail went out through Resend because SMTP could not be reached from this server. */
  viaFallback?: boolean
  /** The SMTP failure that led to the Resend fallback, for logs and admin screens. */
  smtpError?: string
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

async function sendOnce(options: SendEmailOptions, config: EmailDeliveryConfig): Promise<SendEmailResult> {
  const from = options.from || config.from
  const replyTo = options.replyTo ?? config.replyTo

  if (config.provider === 'smtp' && config.smtp) {
    const { info } = await sendMailResilient(config.smtp, {
      from,
      to: [options.to],
      subject: options.subject,
      html: options.html,
      ...(replyTo ? { replyTo: [replyTo] } : {}),
    })
    if (info.rejected && info.rejected.length > 0) {
      return { success: false, error: `Recipient rejected by the SMTP server: ${info.rejected.join(', ')}`, provider: 'smtp' }
    }
    return { success: true, id: info.messageId, provider: 'smtp' }
  }

  const { data, error } = await getResendClient().emails.send({
    from,
    to: [options.to],
    subject: options.subject,
    html: options.html,
    ...(replyTo ? { replyTo: [replyTo] } : {}),
  })
  if (error) {
    return { success: false, error: String(error), provider: 'resend' }
  }
  return { success: true, id: data?.id, provider: 'resend' }
}

/** SMTP errors that will not improve on a retry (bad credentials, unknown host, refused message, …). */
function isPermanentError(error: unknown): boolean {
  return ['EAUTH', 'ENOTFOUND', 'ESELF', 'EMESSAGE'].includes((error as { code?: string } | null)?.code ?? '')
}

/** Sends with the given provider, retrying only transient failures (connection refused is handled by the port failover instead). */
async function sendWithProvider(options: SendEmailOptions, config: EmailDeliveryConfig): Promise<SendEmailResult> {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await sendOnce(options, config)
    } catch (err: unknown) {
      const message = config.provider === 'smtp' ? describeSmtpError(err) : err instanceof Error ? err.message : String(err)
      console.error(`[email] Send via ${config.provider} failed (attempt ${attempt}/${MAX_RETRIES}):`, message)
      const connectFailure = config.provider === 'smtp' && isConnectError(err)
      if (attempt === MAX_RETRIES || isPermanentError(err) || connectFailure) {
        return { success: false, error: message, provider: config.provider }
      }
      await delay(RETRY_DELAY_MS * attempt)
    }
  }
  return { success: false, error: 'Max retries exceeded', provider: config.provider }
}

/**
 * Send a single email with retry logic. When SMTP cannot be reached at all (every port
 * refused from this server — a common situation on cloud hosting), the mail is delivered
 * through Resend's HTTP API instead, which is why a saved Resend key doubles as a fallback.
 */
export async function sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
  const config = options.delivery ?? (await getDeliveryConfig())
  if (config.provider === 'none') {
    return { success: false, error: EMAIL_NOT_CONFIGURED_MESSAGE, provider: 'none', notConfigured: true }
  }

  const result = await sendWithProvider(options, config)
  if (result.success || config.provider !== 'smtp' || !config.resendConfigured) {
    return result
  }

  // The SMTP From may not be verified on Resend, so the fallback always sends from the fixed
  // Resend identity, keeping the Reply-To of the original mail.
  const fallback = await sendOnce({ ...options, from: RESEND_FROM }, { ...config, provider: 'resend', smtp: null })
  if (fallback.success) {
    console.warn(`[email] SMTP unreachable — delivered via Resend instead. SMTP said: ${result.error}`)
    return { ...fallback, viaFallback: true, smtpError: result.error }
  }
  return {
    success: false,
    provider: 'resend',
    viaFallback: true,
    smtpError: result.error,
    error: `SMTP: ${result.error} — Resend fallback also failed: ${fallback.error}`,
  }
}

/**
 * Send an email using a template name and data object.
 */
export async function sendTemplateEmail(options: SendTemplateEmailOptions): Promise<SendEmailResult> {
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
      delivery: options.delivery,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error(`[email] Template render error for "${options.templateName}":`, message)
    return { success: false, error: message }
  }
}

/**
 * Send emails in batch with rate limiting (max BATCH_RATE_LIMIT per second).
 * Processes in chunks to avoid hitting provider rate limits.
 */
export async function sendBatchEmails(
  emails: SendEmailOptions[],
  onProgress?: (sent: number, failed: number, total: number) => void
): Promise<BatchSendResult> {
  const startTime = Date.now()
  const results: BatchEmailResult[] = []
  const delivery = await getDeliveryConfig()

  for (let i = 0; i < emails.length; i += BATCH_RATE_LIMIT) {
    const chunk = emails.slice(i, i + BATCH_RATE_LIMIT)

    const chunkResults = await Promise.all(
      chunk.map(async (email) => {
        const result = await sendEmail({ ...email, delivery })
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

/**
 * Send template emails in batch with rate limiting.
 */
export async function sendBatchTemplateEmails(
  emails: SendTemplateEmailOptions[],
  onProgress?: (sent: number, failed: number, total: number) => void
): Promise<BatchSendResult> {
  const delivery = await getDeliveryConfig()
  const results: BatchEmailResult[] = []
  const ready: SendEmailOptions[] = []

  for (const email of emails) {
    const templateFn = templateRegistry[email.templateName]
    if (!templateFn) {
      results.push({ email: email.to, status: 'failed', error: `Unknown template: ${email.templateName}` })
      continue
    }
    try {
      const { subject, html } = templateFn(email.data)
      ready.push({ to: email.to, subject, html, from: email.from, replyTo: email.replyTo, delivery })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      console.error(`[email] Template render error for "${email.templateName}":`, message)
      results.push({ email: email.to, status: 'failed', error: message })
    }
  }

  // onProgress totals count every input email, including the ones that failed to render.
  const rendered = results.length
  const batch = await sendBatchEmails(ready, (sent, failed, total) => {
    onProgress?.(sent, failed + rendered, total + rendered)
  })

  const sent = results.filter(r => r.status === 'sent').length + batch.sent
  const failed = results.filter(r => r.status === 'failed').length + batch.failed

  return {
    total: emails.length,
    sent,
    failed,
    results: [...results, ...batch.results],
    durationMs: batch.durationMs,
  }
}

// ─── Utility ──────────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
