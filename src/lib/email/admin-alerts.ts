/**
 * Admin alert e-mails — 3 Boxes Jobs
 *
 * Short, brand-styled messages sent to the portal's support mailbox
 * (Admin → Site Settings → support e-mail; default support@3boxesjobs.com):
 *   - an invited user signs in for the first time          → lib/first-login.ts
 *   - a user reports an issue in a feedback answer          → api/feedback
 *   - a support request raised through iSmarq AI           → api/support/request
 * Nothing here throws: a failed alert must never break the action that caused it.
 */

import { getSettings } from '@/lib/settings'
import { absoluteUrl } from '@/lib/site'
import { sendEmail } from './sender'

/** Used only when the saved setting is empty. */
export const DEFAULT_SUPPORT_EMAIL = 'support@3boxesjobs.com'
const MAX_RECIPIENTS = 5

export interface AdminAlertRow {
  label: string
  value: string
}

export interface AdminAlert {
  subject: string
  heading: string
  intro: string
  /** Label / value pairs, rendered as a two-column table. */
  rows?: AdminAlertRow[]
  /** Verbatim user text, shown as a quoted block. */
  quote?: { title: string; body: string }
  /** Closing line for the administrator. */
  note?: string
  /** Reply-To address — the user's own e-mail for support requests. */
  replyTo?: string
  /** Site-relative path of the page the administrator should open. */
  link?: { label: string; path: string }
}

/** User-entered text goes into HTML e-mails only through this. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** "06 Dec 2026, 02:15 pm IST" — the portal team reads these on India time. */
export function formatIst(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).formatToParts(date)
    const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
    const amPm = /^am$/i.test(pick('dayPeriod')) ? 'am' : 'pm'
    return `${pick('day')} ${pick('month')} ${pick('year')}, ${pick('hour').padStart(2, '0')}:${pick('minute')} ${amPm} IST`
  } catch {
    return date.toISOString()
  }
}

/** Renders the alert in the same look as the transactional e-mails (header #05264e, accent #3c65f5). */
export function renderAdminAlert(alert: AdminAlert): string {
  const rows = (alert.rows ?? [])
    .map(
      (row) => `
          <tr>
            <td style="padding:7px 18px 7px 0;color:#66789C;font-size:13px;white-space:nowrap;vertical-align:top">${escapeHtml(row.label)}</td>
            <td style="padding:7px 0;color:#0f172a;font-size:14px;font-weight:600;overflow-wrap:anywhere">${escapeHtml(row.value)}</td>
          </tr>`
    )
    .join('')

  const quote = alert.quote
    ? `
        <div style="margin:22px 0 0;padding:14px 16px;background:#f4f6fb;border-left:3px solid #3c65f5;border-radius:0 8px 8px 0">
          <p style="margin:0 0 6px;color:#66789C;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase">${escapeHtml(alert.quote.title)}</p>
          <p style="margin:0;color:#1e293b;font-size:14px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(alert.quote.body)}</p>
        </div>`
    : ''

  const note = alert.note
    ? `<p style="margin:20px 0 0;color:#66789C;font-size:12px;line-height:1.6">${escapeHtml(alert.note)}</p>`
    : ''

  const link = alert.link
    ? `<p style="margin:24px 0 0"><a href="${escapeHtml(absoluteUrl(alert.link.path))}" style="display:inline-block;background:#3c65f5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:11px 22px;border-radius:8px">${escapeHtml(alert.link.label)}</a></p>`
    : ''

  return `
<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#eef1f8">
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:580px;margin:0 auto;padding:24px 12px">
      <div style="background:#ffffff;border:1px solid #e0e6f7;border-radius:12px;overflow:hidden">
        <div style="background:#05264e;padding:22px 32px">
          <p style="margin:0 0 4px;color:#9fb3e0;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase">3 Boxes Jobs</p>
          <h1 style="margin:0;color:#ffffff;font-size:20px;line-height:1.3">${escapeHtml(alert.heading)}</h1>
        </div>
        <div style="padding:26px 32px 30px;color:#334155;font-size:14px;line-height:1.6">
          <p style="margin:0 0 18px">${escapeHtml(alert.intro)}</p>
          ${rows ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%">${rows}</table>` : ''}
          ${quote}
          ${link}
          ${note}
        </div>
      </div>
      <p style="margin:14px 0 0;text-align:center;color:#66789C;font-size:12px">3 Boxes Jobs — Find Opportunity. Build Tomorrow.</p>
    </div>
  </body>
</html>`
}

/** "a@x.com, b@x.com" → ["a@x.com", "b@x.com"]; blanks are dropped. */
export function splitAddresses(value: string | null | undefined): string[] {
  const seen = new Set<string>()
  for (const part of String(value ?? '').split(',')) {
    const address = part.trim().toLowerCase()
    if (address && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) seen.add(address)
  }
  return Array.from(seen).slice(0, MAX_RECIPIENTS)
}

/**
 * Mails an alert to the support address saved in Site Settings (one e-mail per address).
 * Resolves with the real delivery result — the caller decides whether to tell the user.
 */
export async function sendAdminAlert(alert: AdminAlert): Promise<{
  success: boolean
  recipients: string[]
  error?: string
  provider?: string
  /** True when the mail went out through the Resend fallback because SMTP was unreachable. */
  viaFallback?: boolean
}> {
  try {
    const recipients = splitAddresses((await getSettings()).supportEmail)
    if (recipients.length === 0) recipients.push(DEFAULT_SUPPORT_EMAIL)

    let delivered = 0
    let failure: string | undefined
    let provider: string | undefined
    let viaFallback: boolean | undefined
    for (const to of recipients) {
      const result = await sendEmail({
        to,
        subject: alert.subject,
        html: renderAdminAlert(alert),
        ...(alert.replyTo ? { replyTo: alert.replyTo } : {}),
      })
      if (result.success) {
        delivered += 1
        provider = result.provider
        viaFallback = result.viaFallback
      } else {
        failure = result.error
      }
    }

    if (delivered === 0) console.error('[admin-alert] Not delivered:', failure)
    return { success: delivered > 0, recipients, error: delivered === 0 ? failure : undefined, provider, viaFallback }
  } catch (error) {
    console.error('[admin-alert] Failed:', error)
    return { success: false, recipients: [], error: error instanceof Error ? error.message : String(error) }
  }
}
