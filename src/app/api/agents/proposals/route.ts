/**
 * Agent team data for the admin view.
 *
 *   GET  /api/agents/proposals — roster + proposals + daily logs + pending patch text
 *   POST /api/agents/proposals — admin decision { id, decision } (approve/reject)
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { decideProposal, type Decision } from '@/lib/agent-decide'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const [members, proposals, logs] = await Promise.all([
    db.agentMember.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] }),
    db.agentProposal.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
    db.agentDailyLog.findMany({ orderBy: { createdAt: 'desc' }, take: 14 }),
  ])
  return NextResponse.json({ members, proposals, logs, ceoEmail: process.env.AGENT_CEO_EMAIL || 'mahesh@marqaitech.com' }, { headers: NO_STORE })
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  if (auth && typeof auth === 'object' && 'sub' in auth && 'email' in auth) {
    // fallthrough — decidedBy resolved below
  }

  const body = await request.json().catch(() => ({}))
  const id = typeof body?.id === 'string' ? body.id : ''
  const decision: Decision | null = body?.decision === 'approve' ? 'approve' : body?.decision === 'reject' ? 'reject' : null
  if (!id || !decision) {
    return NextResponse.json({ error: 'id and decision (approve|reject) are required' }, { status: 400, headers: NO_STORE })
  }

  const proposal = await db.agentProposal.findUnique({ where: { id }, select: { approvalToken: true } })
  if (!proposal) return NextResponse.json({ error: 'Proposal not found' }, { status: 404, headers: NO_STORE })

  const email = auth && typeof auth === 'object' && 'email' in auth ? String((auth as { email?: unknown }).email) : 'admin'
  const result = await decideProposal(id, proposal.approvalToken, decision, `${email} (admin)`)
  return NextResponse.json(result, { status: result.ok ? 200 : 409, headers: NO_STORE })
}
