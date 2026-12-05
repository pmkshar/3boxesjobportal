/**
 * Daily agent-team run.
 *
 *   GET  /api/agents/daily-run   — Vercel cron (06:00 UTC daily). Auth: the
 *          x-vercel-cron header, or Bearer CRON_SECRET when set.
 *   POST /api/agents/daily-run   — manual "Run team now" (admin bearer token).
 *
 * Every run: agents do their checks, file proposals, e-mail each proposal to
 * the CEO (mahesh@marqaitech.com) with approve/reject links, then send one
 * daily report. No proposal changes anything until it is approved.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { runAgentTeam } from '@/lib/agent-runs'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const isCron = request.headers.get('x-vercel-cron') === '1'
  const secret = process.env.CRON_SECRET
  const bearer = request.headers.get('authorization') ?? ''
  const secretOk = secret ? bearer === `Bearer ${secret}` : false
  if (!isCron && !secretOk) {
    return NextResponse.json({ error: 'Cron authorisation required' }, { status: 401, headers: NO_STORE })
  }

  const result = await runAgentTeam()
  return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE })
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const result = await runAgentTeam()
  return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE })
}
