/**
 * AI agents
 *
 *   GET  /api/agents?type=            list agents
 *   POST /api/agents { name, type, description?, strategy?, dailyLimit? }   create an agent
 *
 * Auth: Bearer access token of an administrator (SUPER_ADMIN or ADMIN). The creator is taken
 * from the token; `createdBy` in the body is ignored.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { AGENT_TYPES, NO_STORE } from '@/lib/agents'

export const dynamic = 'force-dynamic'

function readStrategy(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value === 'string') {
    try {
      JSON.parse(value)
      return value
    } catch {
      return JSON.stringify({ note: value.slice(0, 2000) })
    }
  }
  return JSON.stringify(value)
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const requestedType = request.nextUrl.searchParams.get('type') || ''
    const typeFilter = (AGENT_TYPES as readonly string[]).includes(requestedType) ? requestedType : undefined

    const agents = await db.aIAgent.findMany({
      where: typeFilter ? { type: typeFilter as any } : {},
      orderBy: { createdAt: 'asc' },
    })

    return NextResponse.json({ agents, total: agents.length }, { headers: NO_STORE })
  } catch (error) {
    console.error('[agents/list] Error:', error)
    return NextResponse.json({ error: 'Failed to load agents. Please try again.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown> = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  const type = typeof body.type === 'string' ? body.type.trim() : ''
  if (!name || !type) {
    return NextResponse.json({ error: 'Name and type are required' }, { status: 400 })
  }
  if (!(AGENT_TYPES as readonly string[]).includes(type)) {
    return NextResponse.json({ error: `Invalid agent type. Must be one of: ${AGENT_TYPES.join(', ')}` }, { status: 400 })
  }
  const dailyLimit = Number(body.dailyLimit)
  if (body.dailyLimit !== undefined && (!Number.isFinite(dailyLimit) || dailyLimit < 1 || dailyLimit > 500)) {
    return NextResponse.json({ error: 'dailyLimit must be between 1 and 500' }, { status: 400 })
  }

  try {
    const agent = await db.aIAgent.create({
      data: {
        name,
        type: type as any,
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 1000) || null : null,
        strategy: readStrategy(body.strategy),
        dailyLimit: Number.isFinite(dailyLimit) && body.dailyLimit !== undefined ? Math.round(dailyLimit) : 50,
        dailySent: 0,
        dailyResetAt: new Date(),
        status: 'ACTIVE',
        createdBy: auth.userId,
      },
    })

    return NextResponse.json(
      { agent, message: 'Agent created. Queue recipients before running it — it sends only the e-mails you queued.' },
      { status: 201 }
    )
  } catch (error) {
    console.error('[agents/create] Error:', error)
    return NextResponse.json({ error: 'Failed to create agent. Please try again.' }, { status: 503 })
  }
}
