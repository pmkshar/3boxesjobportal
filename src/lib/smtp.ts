/**
 * SMTP transport (nodemailer) — used for all outgoing email once SMTP is configured
 * (Admin → Email & SMTP, or the SMTP_* environment variables).
 *
 * Cloud hosting refuses some SMTP connections (Vercel blocks port 25; shared mail hosts
 * often reject datacenter IP ranges or single ports). The send below therefore tries the
 * saved port first and then the standard submission ports — 587 (STARTTLS) and 465 (TLS) —
 * and reports exactly which ports were tried when everything is refused.
 */

import nodemailer, { type Transporter } from 'nodemailer'
import type { SmtpConfig } from '@/lib/settings'

const CONNECTION_TIMEOUT_MS = 8_000
const GREETING_TIMEOUT_MS = 8_000
const SOCKET_TIMEOUT_MS = 20_000

/** Standard submission ports, tried in this order when the saved port refuses. Port 25 is pointless: cloud platforms including Vercel block it. */
const FALLBACK_PORTS: Array<{ port: number; secure: boolean }> = [
  { port: 587, secure: false },
  { port: 465, secure: true },
]

/** The port+mode combination that last accepted a connection for a host, so later sends skip the dead port. */
let preferred: { host: string; port: number; secure: boolean } | null = null

// One transporter per connection detail; serverless instances are short-lived.
const transporters = new Map<string, Transporter>()

function cacheKey(config: SmtpConfig): string {
  return JSON.stringify([config.host, config.port, config.secure, config.user, config.password])
}

/** Loopback / private relays: TLS is usually unavailable there and the connection is already local. */
function isLoopbackHost(host: string): boolean {
  return /^(localhost|127\.|\[?::1\]?$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(host)
}

export function getSmtpTransporter(config: SmtpConfig): Transporter {
  const key = cacheKey(config)
  const cached = transporters.get(key)
  if (cached) return cached
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.user ? { user: config.user, pass: config.password } : undefined,
    // On a STARTTLS port never fall back to a plaintext connection — except towards a
    // loopback relay (local setups, e.g. a local postfix), where TLS is normally absent.
    requireTLS: !config.secure && !isLoopbackHost(config.host),
    connectionTimeout: CONNECTION_TIMEOUT_MS,
    greetingTimeout: GREETING_TIMEOUT_MS,
    socketTimeout: SOCKET_TIMEOUT_MS,
  })
  if (transporters.size >= 10) {
    const oldest = transporters.keys().next().value
    if (oldest !== undefined) transporters.delete(oldest)
  }
  transporters.set(key, transporter)
  return transporter
}

/** Connection-level failures — worth trying another port. Authentication and message errors are not. */
export function isConnectError(error: unknown): boolean {
  const err = error as { code?: string; errno?: string; message?: string } | null
  const text = `${err?.code ?? ''} ${err?.errno ?? ''} ${err?.message ?? ''}`
  return /ECONNREFUSED|ETIMEDOUT|ECONNRESET|EHOSTUNREACH|ENETUNREACH|EPIPE|ECONNECTION|ESOCKET|connection timeout|socket hang up/i.test(text)
}

/** The saved configuration first (or the port that worked last), then the same host on the standard ports. */
export function smtpAttempts(config: SmtpConfig): SmtpConfig[] {
  const list: SmtpConfig[] = []
  if (preferred && preferred.host === config.host && preferred.port !== config.port) {
    list.push({ ...config, port: preferred.port, secure: preferred.secure })
  }
  list.push(config)
  for (const fallback of FALLBACK_PORTS) {
    if (fallback.port === config.port) continue
    if (list.some((candidate) => candidate.port === fallback.port)) continue
    list.push({ ...config, port: fallback.port, secure: fallback.secure })
  }
  return list
}

export interface ResilientSendResult {
  info: { messageId?: string; rejected?: Array<string | { address: string }> }
  used: SmtpConfig
  /** What was tried before the send succeeded, for the log. */
  attempts: string[]
}

/** The part of a mail the failover send needs. */
export interface OutgoingMail {
  from: string
  to: string[]
  subject: string
  html: string
  replyTo?: string[]
}

/**
 * Sends one e-mail, trying the saved SMTP port first and then the standard ports.
 * Throws the last connection error, tagged with the list of what was tried.
 */
export async function sendMailResilient(config: SmtpConfig, mail: OutgoingMail): Promise<ResilientSendResult> {
  const attempts: string[] = []
  let lastError: unknown = null
  for (const candidate of smtpAttempts(config)) {
    try {
      const info = await getSmtpTransporter(candidate).sendMail(mail)
      preferred = { host: candidate.host, port: candidate.port, secure: candidate.secure }
      return { info, used: candidate, attempts }
    } catch (error) {
      attempts.push(`${candidate.host}:${candidate.port}${candidate.secure ? ' (TLS)' : ' (STARTTLS)'} — ${smtpErrorCode(error)}`)
      lastError = error
      // Authentication and message errors repeat on every port — stop after the first one.
      if (!isConnectError(error)) throw error
    }
  }
  if (lastError instanceof Error) {
    ;(lastError as Error & { smtpAttempts?: string[] }).smtpAttempts = attempts
  }
  throw lastError
}

function smtpErrorCode(error: unknown): string {
  const err = error as { code?: string; message?: string } | null
  return err?.code || err?.message?.slice(0, 80) || 'failed'
}

export interface SmtpVerifyResult {
  ok: boolean
  /** The port that accepted the connection, when one did. */
  port?: number
  /** Shown to the administrator when the saved port was refused but another one connected. */
  note?: string
  error?: string
}

/** Connection check used by Admin → Email & SMTP "test" — reports which port actually answers. */
export async function verifySmtpConnection(config: SmtpConfig): Promise<SmtpVerifyResult> {
  let lastError: unknown = null
  for (const candidate of smtpAttempts(config)) {
    try {
      await getSmtpTransporter(candidate).verify()
      preferred = { host: candidate.host, port: candidate.port, secure: candidate.secure }
      if (candidate.port !== config.port) {
        return {
          ok: true,
          port: candidate.port,
          note: `The saved port ${config.port} did not accept a connection, but port ${candidate.port} does — save port ${candidate.port} in the settings.`,
        }
      }
      return { ok: true, port: candidate.port }
    } catch (error) {
      lastError = error
      // Authentication failures are the same on every port — report them at once.
      if (!isConnectError(error)) return { ok: false, error: describeSmtpError(error) }
    }
  }
  if (lastError instanceof Error) {
    ;(lastError as Error & { smtpAttempts?: string[] }).smtpAttempts = smtpAttempts(config).map(
      (candidate) => `${candidate.port}${candidate.secure ? ' (TLS)' : ' (STARTTLS)'}`
    )
  }
  return { ok: false, error: describeSmtpError(lastError) }
}

/** Turns nodemailer / TLS errors into a sentence an administrator can act on. */
export function describeSmtpError(error: unknown): string {
  const err = error as (NodeJS.ErrnoException & { responseCode?: number; response?: string; command?: string; errno?: string; port?: number; address?: string; smtpAttempts?: string[] }) | null
  const server = err?.response ? ` Server replied: ${err.response}` : ''
  const attempts = err?.smtpAttempts?.length ? ` Ports tried: ${err.smtpAttempts.join(', ')}.` : ''
  const refused = err?.code === 'ECONNREFUSED' || err?.errno === 'ECONNREFUSED' || /ECONNREFUSED/.test(err?.message || '')
  if (refused) {
    return (
      `The mail server refused the connection (connect ECONNREFUSED${err?.address ? ` ${err.address}` : ''}${err?.port ? `:${err.port}` : ''}).${attempts} ` +
      'Every SMTP port was refused, so something between this server and the mail server rejects the connection — most often the mail host’s firewall (shared hosting often blocks datacenter IPs) or a blocked port on the hosting platform. ' +
      'Allow the application host’s IP range in the mail server’s firewall, save a port that answers, or set a Resend API key so delivery falls back to it automatically.'
    )
  }
  switch (err?.code) {
    case 'EAUTH':
      return `SMTP authentication failed — check the SMTP username and password.${server}`
    case 'ECONNECTION':
    case 'ETIMEDOUT':
      return `Could not open a connection to the SMTP server${err.command ? ` (step: ${err.command})` : ''} — check the host, port and that the server supports encryption.${attempts}${server}`
    case 'ENOTFOUND':
    case 'EAI_AGAIN':
      return `SMTP host "${(err as { address?: string }).address || ''}" could not be found — check the host name.`
    case 'ESELF':
      return 'The SMTP server certificate is not trusted for this host — check the host name (e.g. use smtp.example.com, not an IP address).'
    case 'EMESSAGE':
      // Shared hosts (cPanel/Exim) reject MAIL FROM addresses that are not mailboxes of the hosting account.
      if (/sender verify|no such user|sender rejected|verify failed/i.test(err?.response || '')) {
        return `The mail server rejected the sender address (From) — "${err?.response?.slice(0, 160) || 'sender verify failed'}". Use a mailbox that exists on that mail server as the From address under Admin → Email & SMTP (create it in the hosting panel or use your webmail address).`
      }
      return `The SMTP server refused the message.${server}`
    default:
      return `${err?.message || 'Unknown SMTP error'}${attempts}${server}`
  }
}
