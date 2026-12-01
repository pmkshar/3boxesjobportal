/**
 * One-time verification tokens & OTP codes stored in the VerificationToken table
 * (the same table NextAuth uses). Secrets are stored hashed (SHA-256) so a DB
 * leak cannot be replayed, and every consume deletes the row — single use.
 *
 * Identifiers are namespaced: `pwreset:<userId>`, `emailotp:<userId>`,
 * `phoneotp:<userId>`, and the legacy `otp:<phone>` used by phone login.
 */

import { createHash, randomBytes, randomInt } from 'crypto'
import { db } from '@/lib/db'
import { withColumn } from '@/lib/db-selfheal'

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function generateOtp(): string {
  return randomInt(100000, 1000000).toString()
}

export function generateToken(): string {
  return randomBytes(32).toString('hex')
}

/** Store a fresh token for an identifier, replacing any earlier one. */
export async function storeVerificationToken(identifier: string, token: string, expiresMinutes: number): Promise<void> {
  const expires = new Date(Date.now() + expiresMinutes * 60 * 1000)
  await withColumn('VerificationToken', 'expires', 'TIMESTAMP(3) NOT NULL', async () => {
    await db.verificationToken.deleteMany({ where: { identifier } })
    await db.verificationToken.create({ data: { identifier, token: hashToken(token), expires } })
  })
}

/** Result of a consume attempt. */
export type ConsumeResult =
  | { ok: true }
  | { ok: false; reason: 'missing' | 'expired' }

/**
 * Verify and delete a token for an identifier. When `keepOnFailure` is true a wrong
 * code leaves the row in place (so users can retry) — pass the raw attempt count
 * separately if you need throttling.
 */
export async function consumeVerificationToken(identifier: string, token: string): Promise<ConsumeResult> {
  const rows = await db.verificationToken.findMany({ where: { identifier } })
  if (!rows.length) return { ok: false, reason: 'missing' }

  const hashed = hashToken(token)
  const match = rows.find(r => r.token === hashed)
  if (!match) return { ok: false, reason: 'missing' }
  if (new Date(match.expires).getTime() < Date.now()) {
    await db.verificationToken.delete({ where: { identifier_token: { identifier, token: match.token } } })
    return { ok: false, reason: 'expired' }
  }
  await db.verificationToken.delete({ where: { identifier_token: { identifier, token: match.token } } })
  return { ok: true }
}

/**
 * Seconds since the last token for this identifier was issued. VerificationToken has no
 * createdAt, so the issue time is derived from the known TTL of this token type.
 * Returns Infinity when no token exists.
 */
export async function secondsSinceLastToken(identifier: string, ttlMinutes: number): Promise<number> {
  const rows = await db.verificationToken.findMany({ where: { identifier } })
  if (!rows.length) return Infinity
  const issuedAt = new Date(rows[0].expires).getTime() - ttlMinutes * 60 * 1000
  return Math.max(0, Math.floor((Date.now() - issuedAt) / 1000))
}
