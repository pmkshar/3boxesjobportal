/**
 * SMS delivery — used for phone-number confirmation OTPs and phone login OTPs.
 *
 * Provider: Twilio REST API (no SDK needed — one fetch per message).
 * Configure with the TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER
 * environment variables (or their admin-settings equivalents, handled by the caller).
 *
 * When Twilio is not configured the caller receives { configured: false } and must
 * decide the fallback (development prints the code; production refuses to send).
 */

export interface SmsResult {
  sent: boolean
  configured: boolean
  error?: string
  messageId?: string
}

export function isSmsConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_FROM_NUMBER
  )
}

/** Normalise a phone number to E.164-ish digits (keeps a leading +). */
export function normalizePhone(phone: string): string {
  const trimmed = phone.replace(/[\s\-().]/g, '')
  if (trimmed.startsWith('+')) return trimmed
  // Indian numbers without a country code — the primary audience of the portal.
  if (/^\d{10}$/.test(trimmed)) return `+91${trimmed}`
  if (/^91\d{10}$/.test(trimmed)) return `+${trimmed}`
  return trimmed
}

export async function sendSms(to: string, message: string): Promise<SmsResult> {
  if (!isSmsConfigured()) {
    return { sent: false, configured: false, error: 'SMS delivery is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER.' }
  }

  const sid = process.env.TWILIO_ACCOUNT_SID!
  const from = process.env.TWILIO_FROM_NUMBER!
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`,
      },
      body: new URLSearchParams({ To: to, From: from, Body: message }),
    })
    const data = (await res.json()) as { sid?: string; message?: string }
    if (!res.ok) {
      return { sent: false, configured: true, error: data.message || `Twilio request failed (${res.status})` }
    }
    return { sent: true, configured: true, messageId: data.sid }
  } catch (error) {
    return { sent: false, configured: true, error: error instanceof Error ? error.message : 'SMS request failed' }
  }
}
