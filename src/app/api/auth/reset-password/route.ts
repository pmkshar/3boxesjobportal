/**
 * Reset Password API
 *
 * POST { token, password } — consumes the single-use token issued by /api/auth/forgot-password
 * (60-minute expiry), validates the new password against the site policy and updates it.
 * A successful reset clears any lockout and marks the password as changed.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { dbAdapter } from '@/lib/db-adapter'
import { validatePasswordStrength } from '@/lib/auth'
import { hashToken } from '@/lib/verification-tokens'

export async function POST(request: NextRequest) {
  let body: { token?: string; password?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const { token, password } = body
  if (!token || typeof token !== 'string') {
    return NextResponse.json({ error: 'Reset link is invalid. Please request a new one.' }, { status: 400 })
  }
  if (!password) {
    return NextResponse.json({ error: 'Please enter a new password' }, { status: 400 })
  }

  const check = validatePasswordStrength(password)
  if (!check.isValid) {
    return NextResponse.json(
      { error: 'Password does not meet security requirements', passwordErrors: check.errors, passwordStrength: check.strength },
      { status: 400 }
    )
  }

  // Tokens are stored hashed, so look the submitted value up by its hash. Brute-forcing
  // a 32-byte token through this endpoint is not feasible.
  let match: { identifier: string; token: string; expires: Date } | undefined
  try {
    const rows = await db.verificationToken.findMany({ where: { token: hashToken(token) } })
    match = rows.find(r => r.identifier.startsWith('pwreset:'))
  } catch {
    return NextResponse.json({ error: 'Service temporarily unavailable. Please try again shortly.' }, { status: 503 })
  }

  if (!match) {
    return NextResponse.json({ error: 'This reset link is invalid or has already been used. Please request a new one.' }, { status: 400 })
  }
  if (new Date(match.expires).getTime() < Date.now()) {
    await db.verificationToken.delete({ where: { identifier_token: { identifier: match.identifier, token: match.token } } }).catch(() => {})
    return NextResponse.json({ error: 'This reset link has expired. Please request a new one.' }, { status: 400 })
  }

  const userId = match.identifier.slice('pwreset:'.length)
  try {
    await dbAdapter.setUserPassword(userId, password, false)
    await db.verificationToken.deleteMany({ where: { identifier: match.identifier } })
  } catch {
    return NextResponse.json({ error: 'Service temporarily unavailable. Please try again shortly.' }, { status: 503 })
  }

  return NextResponse.json(
    { message: 'Your password has been updated. You can now sign in with the new password.' },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
