/**
 * Admin Data Sourcing — send the invite / welcome e-mail for a converted lead.
 *
 *   POST /api/admin/sourcing/leads/[id]/send-email   { kind: 'company'|'candidate', customMessage? }
 *
 * E-mails go out from the configured sender: the SMTP account's own From
 * address (SMTP servers reject other senders with "550 Sender verification
 * failed"), or the branded no-reply@3boxeshrms.com when Resend delivers.
 * Every send rotates the
 * temporary passwords (the response carries the fresh ones). Nothing is sent
 * while delivery is not configured — configure SMTP or a Resend key first.
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { sendCompanyInviteEmail, sendCandidateWelcomeEmail } from '@/lib/sourcing/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const body = await request.json().catch(() => ({}))
  const customMessage = typeof body.customMessage === 'string' ? body.customMessage.slice(0, 2000) : undefined
  const kind = body.kind === 'candidate' ? 'candidate' : 'company'

  try {
    const outcome = kind === 'company'
      ? await sendCompanyInviteEmail(id, customMessage)
      : await sendCandidateWelcomeEmail(id, customMessage)

    if (outcome.notConfigured) {
      return NextResponse.json(
        { error: outcome.error, notConfigured: true },
        { status: 409 }
      )
    }
    if (!outcome.success) {
      return NextResponse.json({ error: outcome.error || 'The e-mail could not be sent' }, { status: 502 })
    }
    return NextResponse.json({
      ok: true,
      provider: outcome.provider,
      viaFallback: outcome.viaFallback,
      credentials: outcome.credentials,
      message:
        (outcome.viaFallback
          ? 'Sent — but note: the SMTP server refused every connection from this server, so the mail went out through the Resend fallback (see the logs). '
          : '') +
        (kind === 'company'
          ? 'Invite e-mail sent — temporary passwords were rotated; the fresh ones are in the response.'
          : 'Welcome e-mail sent — the temporary password was rotated; the fresh one is in the response.'),
    })
  } catch (error: unknown) {
    console.error('[sourcing] Sending the invite failed:', error)
    return NextResponse.json({ error: 'Could not send the e-mail' }, { status: 500 })
  }
}
