/**
 * SMTP transport (nodemailer) — used for all outgoing email once SMTP is configured
 * (Admin → Email & SMTP, or the SMTP_* environment variables).
 */

import nodemailer, { type Transporter } from 'nodemailer'
import type { SmtpConfig } from '@/lib/settings'

// One transporter per connection details; serverless instances are short-lived.
let cached: { key: string; transporter: Transporter } | null = null

function cacheKey(config: SmtpConfig): string {
  return JSON.stringify([config.host, config.port, config.secure, config.user, config.password])
}

/** Loopback / private relays: TLS is usually unavailable there and the connection is already local. */
function isLoopbackHost(host: string): boolean {
  return /^(localhost|127\.|\[?::1\]?$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(host)
}

export function getSmtpTransporter(config: SmtpConfig): Transporter {
  const key = cacheKey(config)
  if (cached && cached.key === key) return cached.transporter
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.password } : undefined,
    // On a STARTTLS port never fall back to a plaintext connection — except towards a
    // loopback relay (local setups, e.g. a local postfix), where TLS is normally absent.
    requireTLS: !config.secure && !isLoopbackHost(config.host),
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  })
  cached = { key, transporter }
  return cached.transporter
}

export async function verifySmtpConnection(config: SmtpConfig): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await getSmtpTransporter(config).verify()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: describeSmtpError(error) }
  }
}

/** Turns nodemailer / TLS errors into a sentence an administrator can act on. */
export function describeSmtpError(error: unknown): string {
  const err = error as (NodeJS.ErrnoException & { responseCode?: number; response?: string; command?: string }) | null
  const server = err?.response ? ` Server replied: ${err.response}` : ''
  switch (err?.code) {
    case 'EAUTH':
      return `SMTP authentication failed — check the SMTP username and password.${server}`
    case 'ECONNECTION':
    case 'ETIMEDOUT':
      return `Could not open a secure connection to the SMTP server${err.command ? ` (step: ${err.command})` : ''} — check the host, port and that the server supports encryption.${server}`
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `SMTP host "${(err as { address?: string }).address || ''}" could not be found — check the host name.`
    case 'ESELF':
      return 'The SMTP server certificate is not trusted for this host — check the host name (e.g. use smtp.example.com, not an IP address).'
    case 'EMESSAGE':
      return `The SMTP server refused the message.${server}`
    default:
      return `${err?.message || 'Unknown SMTP error'}${server}`
  }
}
