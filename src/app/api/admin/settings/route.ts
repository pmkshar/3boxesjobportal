/**
 * Site settings API (administrators) — SMTP email, Google Analytics, SEO verification, portal identity.
 *
 *   GET  /api/admin/settings                      → effective settings, secrets masked
 *   PUT  /api/admin/settings                      body: { settings: { … } }  → save
 *   POST /api/admin/settings?action=test-email    body: { to, settings? }     → save (optional) + send a test email
 *
 * Secrets are never returned in full: the response reports whether one is in effect and where it
 * comes from. An empty secret in a PUT means "keep the current value"; `clearKeys` removes it.
 *
 * Auth: SUPER_ADMIN or ADMIN (bearer access token).
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { EMAIL_NOT_CONFIGURED_MESSAGE, deliveryConfigForSettings, sendEmail, type EmailDeliveryConfig } from '@/lib/email/sender'
import { describeSmtpError, verifySmtpConnection } from '@/lib/smtp'
import {
  SETTINGS_DEFAULTS,
  SECRET_KEYS,
  SettingsValidationError,
  getSettings,
  saveSettings,
  validateSettingsPatch,
  whichSettingsAreStored,
  type SettingKey,
  type SiteSettings,
} from '@/lib/settings'
import { esc } from '@/lib/email/templates'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Effective settings for the browser: secrets replaced by "is one in effect, and from where". */
function clientView(settings: SiteSettings, stored: Partial<Record<SettingKey, boolean>>) {
  const view: Record<string, unknown> = { ...settings }
  for (const key of SECRET_KEYS) {
    const inEffect = Boolean(settings[key])
    const source = stored[key] ? 'database' : inEffect ? 'environment' : 'none'
    view[key] = ''
    view[`${key}Set`] = inEffect
    view[`${key}Source`] = source
  }
  const delivery = deliveryConfigForSettings(settings)
  return {
    settings: view,
    email: {
      provider: delivery.provider,
      configured: delivery.provider !== 'none',
      from: delivery.from,
      replyTo: delivery.replyTo,
      // Shown in the UI so it is obvious which values come from the environment.
      smtpPasswordSource: view.smtpPasswordSource,
    },
  }
}

async function loadView() {
  const [settings, stored] = await Promise.all([
    getSettings(),
    whichSettingsAreStored().catch(() => ({}) as Partial<Record<SettingKey, boolean>>),
  ])
  return clientView(settings, stored)
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  try {
    return NextResponse.json(await loadView(), { headers: NO_STORE })
  } catch (error) {
    console.error('[api/admin/settings] GET failed:', error)
    return NextResponse.json({ error: 'Could not load the site settings' }, { status: 503, headers: NO_STORE })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: { settings?: unknown; clearKeys?: unknown } | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  if (!body?.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) {
    return NextResponse.json({ error: 'settings object is required' }, { status: 400 })
  }
  const clearKeys = Array.isArray(body.clearKeys)
    ? (body.clearKeys.filter((k): k is SettingKey => typeof k === 'string' && k in SETTINGS_DEFAULTS) as SettingKey[])
    : []

  try {
    const patch = validateSettingsPatch(body.settings as Record<string, unknown>)
    await saveSettings(patch, { clearKeys })
    console.log(`[settings] Updated by ${auth.email}: ${Object.keys(patch).join(', ') || '(no changes)'}${clearKeys.length ? ` cleared: ${clearKeys.join(', ')}` : ''}`)
    return NextResponse.json({ ...(await loadView()), saved: true }, { headers: NO_STORE })
  } catch (error) {
    if (error instanceof SettingsValidationError) {
      return NextResponse.json({ error: error.message, field: error.field }, { status: 400 })
    }
    const message = error instanceof Error ? error.message : String(error)
    console.error('[api/admin/settings] PUT failed:', message)
    return NextResponse.json({ error: `The settings could not be saved: ${message}` }, { status: 503, headers: NO_STORE })
  }
}

function testEmailHtml(provider: EmailDeliveryConfig['provider'], from: string): string {
  const sentAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'full', timeStyle: 'short' })
  return `<!DOCTYPE html><html><body style="margin:0;padding:24px;font-family:'Segoe UI',Arial,sans-serif;background:#f5f7fc;color:#202124;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;border:1px solid #ecedf2;">
    <div style="background:linear-gradient(135deg,#05264e,#3c65f5);border-radius:12px;padding:24px;text-align:center;">
      <h1 style="color:#ffffff;margin:0;font-size:24px;">3 Boxes Jobs</h1>
      <p style="color:rgba(255,255,255,0.8);margin:6px 0 0;">Email delivery test</p>
    </div>
    <h2 style="color:#05264e;margin:24px 0 8px;">Your email settings are working</h2>
    <p style="line-height:1.6;color:#3c4043;">If you can read this, the portal can send application confirmations, status updates, interview invitations and offer letters from this address.</p>
    <table style="width:100%;border-collapse:collapse;margin:20px 0;font-size:14px;">
      <tr><td style="padding:8px 0;color:#5f6368;width:150px;">Sent from</td><td style="padding:8px 0;font-weight:600;">${esc(from)}</td></tr>
      <tr><td style="padding:8px 0;color:#5f6368;">Delivery method</td><td style="padding:8px 0;font-weight:600;">${provider === 'smtp' ? 'SMTP server' : 'Resend API'}</td></tr>
      <tr><td style="padding:8px 0;color:#5f6368;">Sent at</td><td style="padding:8px 0;font-weight:600;">${esc(sentAt)}</td></tr>
    </table>
    <p style="color:#5f6368;font-size:12px;border-top:1px solid #ecedf2;padding-top:16px;">Generated from Admin &rarr; Email &amp; SMTP &rarr; Send test email.</p>
  </div>
</body></html>`
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  if (request.nextUrl.searchParams.get('action') !== 'test-email') {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
  }

  let body: { to?: unknown; settings?: unknown } | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  const to = String(body?.to ?? '').trim()
  if (!EMAIL_RE.test(to)) {
    return NextResponse.json({ error: 'Enter a valid email address to send the test to' }, { status: 400 })
  }

  try {
    // Optionally save the form first, so the test uses exactly what the administrator sees.
    if (body?.settings && typeof body.settings === 'object' && !Array.isArray(body.settings)) {
      await saveSettings(validateSettingsPatch(body.settings as Record<string, unknown>))
    }

    const settings = await getSettings()
    const delivery = deliveryConfigForSettings(settings)
    if (delivery.provider === 'none') {
      return NextResponse.json(
        { success: false, sent: false, provider: 'none', error: EMAIL_NOT_CONFIGURED_MESSAGE },
        { headers: NO_STORE }
      )
    }

    let smtpNote: string | undefined
    if (delivery.smtp) {
      const connection = await verifySmtpConnection(delivery.smtp)
      if (!connection.ok) {
        return NextResponse.json({ success: false, sent: false, provider: 'smtp', error: connection.error }, { headers: NO_STORE })
      }
      smtpNote = connection.note
    }

    const result = await sendEmail({
      to,
      subject: '3 Boxes Jobs — test email (SMTP settings check)',
      html: testEmailHtml(delivery.provider, delivery.from),
      delivery,
    })
    console.log(
      `[settings] Test email to ${to} by ${auth.email}: ${result.success ? 'sent' : 'failed'} via ${result.provider}` +
        `${result.viaFallback ? ' (SMTP unreachable — Resend fallback)' : ''}${smtpNote ? ` — ${smtpNote}` : ''}`
    )
    return NextResponse.json(
      {
        success: result.success,
        sent: result.success,
        provider: result.provider,
        viaFallback: result.viaFallback,
        smtpError: result.smtpError,
        note: smtpNote,
        from: delivery.from,
        messageId: result.id,
        error: result.error,
      },
      { headers: NO_STORE }
    )
  } catch (error) {
    if (error instanceof SettingsValidationError) {
      return NextResponse.json({ error: error.message, field: error.field }, { status: 400 })
    }
    const message = error instanceof Error ? describeSmtpError(error) : String(error)
    console.error('[api/admin/settings] Test email failed:', message)
    return NextResponse.json({ success: false, sent: false, error: message }, { status: 502, headers: NO_STORE })
  }
}
