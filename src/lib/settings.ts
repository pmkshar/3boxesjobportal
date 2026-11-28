/**
 * Site settings — admin-editable configuration (SMTP, Google Analytics, SEO verification, portal
 * identity) stored in the `SiteSetting` table so it can be changed from the admin application
 * without a redeploy.
 *
 * Resolution order for every key: value saved in the database → environment variable → default.
 * Secrets (SMTP password, GA4 service-account JSON) are encrypted at rest with AES-256-GCM; the
 * key is derived from SETTINGS_ENCRYPTION_KEY / JWT_SECRET / NEXTAUTH_SECRET.
 *
 * Server-only: imports Prisma and `crypto`.
 */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto'
import { readFileSync } from 'fs'
import { db } from '@/lib/db'
import { SITE_SETTING_DDL, SITE_SETTING_INDEXES, withTable } from '@/lib/db-selfheal'

export interface SiteSettings {
  portalName: string
  supportEmail: string
  smtpHost: string
  smtpPort: string
  smtpSecure: boolean // implicit TLS; forced on automatically for port 465
  smtpUser: string
  smtpPassword: string
  smtpFromName: string
  smtpFromEmail: string
  smtpReplyTo: string
  emailRequireVerified: boolean
  gaMeasurementId: string
  /** Optional Google tag ID (GTM-…) — when set, the site loads this tag instead of the Measurement ID. */
  gaGoogleTagId: string
  gaPropertyId: string
  gaServiceAccountJson: string
  googleSiteVerification: string
}

export type SettingKey = keyof SiteSettings

export const DEFAULT_SMTP_FROM_EMAIL = 'noreply@3boxeshrms.com'
export const DEFAULT_SMTP_FROM_NAME = '3 Boxes Jobs'

/** Keys whose values are encrypted at rest and never returned to the browser in full. */
export const SECRET_KEYS: readonly SettingKey[] = ['smtpPassword', 'gaServiceAccountJson']

/** Keys exposed publicly (no authentication) through /api/settings/public. */
export const PUBLIC_KEYS: readonly SettingKey[] = ['portalName', 'supportEmail', 'gaMeasurementId', 'gaGoogleTagId', 'googleSiteVerification']

export const SETTINGS_DEFAULTS: SiteSettings = {
  portalName: '3 Boxes Jobs',
  supportEmail: 'support@3boxesjobs.com',
  smtpHost: '',
  smtpPort: '587',
  smtpSecure: false,
  smtpUser: '',
  smtpPassword: '',
  smtpFromName: DEFAULT_SMTP_FROM_NAME,
  smtpFromEmail: DEFAULT_SMTP_FROM_EMAIL,
  smtpReplyTo: '',
  emailRequireVerified: false,
  gaMeasurementId: '',
  gaGoogleTagId: '',
  gaPropertyId: '',
  gaServiceAccountJson: '',
  googleSiteVerification: '',
}

const BOOLEAN_KEYS: readonly SettingKey[] = ['smtpSecure', 'emailRequireVerified']

/** Environment variable behind each key (optional — the admin UI is the primary way to set them). */
const ENV_KEYS: Partial<Record<SettingKey, string>> = {
  portalName: 'NEXT_PUBLIC_APP_NAME',
  supportEmail: 'SUPPORT_EMAIL',
  smtpHost: 'SMTP_HOST',
  smtpPort: 'SMTP_PORT',
  smtpSecure: 'SMTP_SECURE',
  smtpUser: 'SMTP_USER',
  smtpPassword: 'SMTP_PASSWORD',
  smtpFromName: 'SMTP_FROM_NAME',
  smtpFromEmail: 'SMTP_FROM_EMAIL',
  smtpReplyTo: 'SMTP_REPLY_TO',
  emailRequireVerified: 'EMAIL_REQUIRE_VERIFIED',
  gaMeasurementId: 'NEXT_PUBLIC_GA_MEASUREMENT_ID',
  gaGoogleTagId: 'NEXT_PUBLIC_GA_TAG_ID',
  gaPropertyId: 'GA4_PROPERTY_ID',
  gaServiceAccountJson: 'GA4_SERVICE_ACCOUNT_JSON',
  googleSiteVerification: 'NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION',
}

function envSettings(): Partial<Record<SettingKey, string | boolean>> {
  const out: Partial<Record<SettingKey, string | boolean>> = {}
  for (const [key, envName] of Object.entries(ENV_KEYS) as [SettingKey, string][]) {
    let value = process.env[envName]
    if (key === 'gaServiceAccountJson' && value && /^(\/|[A-Za-z]:[\\/])/.test(value) && !value.trim().startsWith('{')) {
      // The variable may point at a JSON file instead of holding the JSON itself.
      try {
        value = readFileSync(value, 'utf8')
      } catch {
        value = undefined
      }
    }
    if (value === undefined || value === '') continue
    out[key] = BOOLEAN_KEYS.includes(key) ? ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase()) : value
  }
  return out
}

// ─── Encryption ────────────────────────────────────────────────────

const ENC_PREFIX = 'enc:v1:'
const ENC_SALT = '3boxes-site-settings'

let keyCache: Buffer | null = null

function encryptionKey(): Buffer {
  if (keyCache) return keyCache
  const secret = process.env.SETTINGS_ENCRYPTION_KEY || process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET
  if (!secret) {
    throw new Error(
      'Cannot store secret settings: set NEXTAUTH_SECRET (or JWT_SECRET / SETTINGS_ENCRYPTION_KEY) in the environment.'
    )
  }
  keyCache = scryptSync(secret, ENC_SALT, 32)
  return keyCache
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return ENC_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}

export function decryptSecret(stored: string): string {
  if (!stored.startsWith(ENC_PREFIX)) return stored // plain value from before encryption was introduced
  const buf = Buffer.from(stored.slice(ENC_PREFIX.length), 'base64')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), buf.subarray(0, 12))
  decipher.setAuthTag(buf.subarray(12, 28))
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8')
}

// ─── Reading ───────────────────────────────────────────────────────

const CACHE_TTL_MS = 30_000
let cache: { at: number; values: Partial<Record<SettingKey, string>> } | null = null

export function invalidateSettingsCache(): void {
  cache = null
}

async function loadStoredValues(): Promise<Partial<Record<SettingKey, string>>> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.values
  try {
    const rows = await withTable('SiteSetting', SITE_SETTING_DDL, SITE_SETTING_INDEXES, () =>
      db.siteSetting.findMany({ select: { key: true, value: true, isSecret: true } })
    )
    const values: Partial<Record<SettingKey, string>> = {}
    for (const row of rows) {
      if (!(row.key in SETTINGS_DEFAULTS)) continue
      try {
        values[row.key as SettingKey] = row.isSecret ? decryptSecret(row.value) : row.value
      } catch (error) {
        console.error(`[settings] Cannot decrypt setting "${row.key}" (was the secret changed?):`, error)
      }
    }
    cache = { at: Date.now(), values }
  } catch (error) {
    console.error('[settings] Could not read site settings, falling back to environment variables:', error)
    // Retry shortly instead of caching the failure for the full TTL.
    cache = { at: Date.now() - CACHE_TTL_MS + 5_000, values: {} }
  }
  return cache.values
}

function toTyped(key: SettingKey, text: string): string | boolean {
  if (BOOLEAN_KEYS.includes(key)) return ['1', 'true', 'yes', 'on'].includes(text.trim().toLowerCase())
  if (key === 'smtpPort') return String(parseInt(text, 10) || SETTINGS_DEFAULTS.smtpPort)
  return text
}

/** Effective settings: database → environment → defaults. */
export async function getSettings(): Promise<SiteSettings> {
  const [stored, env] = await Promise.all([loadStoredValues(), envSettings()])
  const result = { ...SETTINGS_DEFAULTS }
  for (const key of Object.keys(SETTINGS_DEFAULTS) as SettingKey[]) {
    const fromEnv = env[key]
    if (fromEnv !== undefined) (result as Record<SettingKey, string | boolean>)[key] = fromEnv
    const fromDb = stored[key]
    if (fromDb !== undefined && fromDb.trim() !== '') (result as Record<SettingKey, string | boolean>)[key] = toTyped(key, fromDb)
  }
  return result
}

export async function getPublicSettings(): Promise<Pick<SiteSettings, 'portalName' | 'supportEmail' | 'gaMeasurementId' | 'gaGoogleTagId' | 'googleSiteVerification'>> {
  const all = await getSettings()
  return {
    portalName: all.portalName,
    supportEmail: all.supportEmail,
    gaMeasurementId: all.gaMeasurementId.trim(),
    gaGoogleTagId: all.gaGoogleTagId.trim(),
    googleSiteVerification: all.googleSiteVerification.trim(),
  }
}

/** True when a non-empty value is stored in the database for a key (secrets are reported only as set / not set). */
export async function whichSettingsAreStored(): Promise<Partial<Record<SettingKey, boolean>>> {
  const stored = await loadStoredValues()
  const out: Partial<Record<SettingKey, boolean>> = {}
  for (const [key, value] of Object.entries(stored) as [SettingKey, string][]) {
    out[key] = value.trim() !== ''
  }
  return out
}

// ─── Writing ───────────────────────────────────────────────────────

export class SettingsValidationError extends Error {
  constructor(public field: SettingKey, message: string) {
    super(message)
    this.name = 'SettingsValidationError'
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Normalises and validates a settings patch coming from the admin UI (throws SettingsValidationError). */
export function validateSettingsPatch(patch: Record<string, unknown>): Partial<Record<SettingKey, string | boolean>> {
  const clean: Partial<Record<SettingKey, string | boolean>> = {}
  for (const [rawKey, rawValue] of Object.entries(patch)) {
    const key = rawKey as SettingKey
    if (!(key in SETTINGS_DEFAULTS)) continue
    const text = typeof rawValue === 'boolean' ? String(rawValue) : String(rawValue ?? '').trim()

    if (BOOLEAN_KEYS.includes(key)) {
      clean[key] = ['1', 'true', 'yes', 'on'].includes(text.toLowerCase())
      continue
    }
    switch (key) {
      case 'smtpPort': {
        const port = Number(text || SETTINGS_DEFAULTS.smtpPort)
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new SettingsValidationError(key, 'SMTP port must be between 1 and 65535')
        clean[key] = String(port)
        break
      }
      case 'smtpHost':
        clean[key] = text.toLowerCase().replace(/^smtps?:\/\//, '').replace(/\/.*$/, '')
        break
      case 'smtpFromEmail':
      case 'smtpReplyTo':
      case 'supportEmail':
        if (text && !EMAIL_RE.test(text)) throw new SettingsValidationError(key, 'Enter a valid email address')
        clean[key] = text
        break
      case 'smtpFromName':
      case 'portalName':
        if (text.length > 80) throw new SettingsValidationError(key, 'Keep this under 80 characters')
        clean[key] = text
        break
      case 'gaMeasurementId':
        if (text && !/^G-[A-Z0-9_-]+$/i.test(text)) throw new SettingsValidationError(key, 'Measurement ID looks like G-XXXXXXXXXX')
        clean[key] = text.toUpperCase()
        break
      case 'gaGoogleTagId':
        // The Google tag shown by Google Analytics may use a GTM-… container ID (alias of the same
        // tag as the G-… measurement ID). Either form works; both together would double-count.
        if (text && !/^(G|GTM|AW)-[A-Z0-9_-]+$/i.test(text)) throw new SettingsValidationError(key, 'Google tag ID looks like G-XXXXXXXXXX or GTM-XXXXXXX')
        clean[key] = text.toUpperCase()
        break
      case 'gaPropertyId':
        if (text && !/^\d+$/.test(text)) throw new SettingsValidationError(key, 'GA4 property ID contains digits only (e.g. 123456789)')
        clean[key] = text
        break
      case 'gaServiceAccountJson':
        if (text) {
          try {
            const parsed = JSON.parse(text)
            if (!parsed || typeof parsed !== 'object' || !parsed.client_email || !parsed.private_key) {
              throw new Error('missing client_email / private_key')
            }
          } catch {
            throw new SettingsValidationError(key, 'Paste the full service-account JSON file (it must contain client_email and private_key)')
          }
        }
        clean[key] = text
        break
      case 'googleSiteVerification':
        clean[key] = text.replace(/^<meta[^>]*content=["']([^"']+)["'][^>]*>$/i, '$1').trim()
        break
      case 'smtpUser':
      case 'smtpPassword':
        clean[key] = rawValue === undefined ? '' : String(rawValue)
        break
      default:
        clean[key] = text
    }
  }
  return clean
}

/**
 * Persists a validated patch. Empty strings for secret keys mean "keep the stored value";
 * use `clearKeys` to remove a stored value (so the environment/default applies again).
 */
export async function saveSettings(
  patch: Partial<Record<SettingKey, string | boolean>>,
  options: { clearKeys?: SettingKey[] } = {}
): Promise<SiteSettings> {
  const clearKeys = new Set(options.clearKeys ?? [])
  await withTable('SiteSetting', SITE_SETTING_DDL, SITE_SETTING_INDEXES, async () => {
    for (const [key, value] of Object.entries(patch) as [SettingKey, string | boolean][]) {
      const text = typeof value === 'boolean' ? String(value) : value
      if (SECRET_KEYS.includes(key)) {
        const keepExisting = text === '' && !clearKeys.has(key)
        if (keepExisting) continue
      }
      if (text === '') {
        await db.siteSetting.deleteMany({ where: { key } })
        continue
      }
      const isSecret = SECRET_KEYS.includes(key)
      await db.siteSetting.upsert({
        where: { key },
        create: { key, value: isSecret ? encryptSecret(text) : text, isSecret },
        update: { value: isSecret ? encryptSecret(text) : text, isSecret },
      })
    }
    for (const key of clearKeys) {
      await db.siteSetting.deleteMany({ where: { key } })
    }
  })
  invalidateSettingsCache()
  return getSettings()
}

// ─── Email delivery configuration ─────────────────────────────────

export interface SmtpConfig {
  host: string
  port: number
  secure: boolean
  user: string
  password: string
  from: string
  replyTo: string
}

export type EmailProvider = 'smtp' | 'resend' | 'none'

/** SMTP connection details when SMTP is configured, else null. */
export function getSmtpConfig(settings: SiteSettings): SmtpConfig | null {
  if (!settings.smtpHost) return null
  const port = Number(settings.smtpPort) || 587
  const fromEmail = settings.smtpFromEmail || DEFAULT_SMTP_FROM_EMAIL
  const fromName = (settings.smtpFromName || DEFAULT_SMTP_FROM_NAME).replace(/[<>",]/g, '').trim()
  return {
    host: settings.smtpHost,
    port,
    secure: settings.smtpSecure || port === 465,
    user: settings.smtpUser,
    password: settings.smtpPassword,
    from: fromName ? `${fromName} <${fromEmail}>` : fromEmail,
    replyTo: settings.smtpReplyTo || '',
  }
}
