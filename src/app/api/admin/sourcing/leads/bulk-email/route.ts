/**
 * Admin Data Sourcing — bulk send the invite / welcome e-mail.
 *
 *   POST /api/admin/sourcing/leads/bulk-email   { ids: string[], kind?: 'company'|'candidate' }
 *
 * Loops the same senders the single-lead endpoint uses (up to 20 per request).
 * Every send rotates the temporary passwords — fresh credentials are included
 * in the per-lead response items so nothing is lost.
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { sendCompanyInviteEmail, sendCandidateWelcomeEmail } from '@/lib/sourcing/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_BATCH = 20

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const ids: string[] = Array.isArray(body.ids)
    ? body.ids.filter((id: unknown) => typeof id === 'string').slice(0, MAX_BATCH)
    : []
  const kind = body.kind === 'candidate' ? 'candidate' : 'company'
  if (ids.length === 0) {
    return NextResponse.json({ error: 'Provide the lead ids to e-mail (max 20 per batch)' }, { status: 400 })
  }

  const items: { id: string; ok: boolean; message: string; credentials?: unknown }[] = []
  let notConfigured = false

  for (const id of ids) {
    try {
      const outcome = kind === 'company'
        ? await sendCompanyInviteEmail(id)
        : await sendCandidateWelcomeEmail(id)

      if (outcome.notConfigured) {
        notConfigured = true
        items.push({ id, ok: false, message: outcome.error || 'E-mail delivery is not configured' })
        continue
      }
      items.push({
        id,
        ok: outcome.success,
        message: outcome.success ? 'E-mail sent — temporary passwords were rotated.' : (outcome.error || 'The e-mail could not be sent'),
        credentials: outcome.credentials,
      })
    } catch (error: unknown) {
      items.push({ id, ok: false, message: error instanceof Error ? error.message : 'Could not send the e-mail' })
    }
  }

  const sent = items.filter(i => i.ok).length
  if (notConfigured && sent === 0) {
    return NextResponse.json(
      { error: 'E-mail delivery is not configured — set up SMTP or a Resend key first (Admin → Email & SMTP).', notConfigured: true, items },
      { status: 409 }
    )
  }
  return NextResponse.json({
    ok: sent > 0,
    sent,
    failed: items.length - sent,
    items,
    message: `Sent ${sent}/${items.length} e-mail${items.length === 1 ? '' : 's'}.`,
  })
}
