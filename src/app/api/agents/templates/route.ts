/**
 * E-mail templates for agents
 *
 *   GET  /api/agents/templates?agentType=      stored templates
 *   POST /api/agents/templates { name, agentType, subject, body, category? }
 *
 * Placeholders: {{recipientName}}, {{recipientEmail}}, {{companyName}}, {{portalUrl}}.
 *
 * Auth: Bearer access token of an administrator.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { AGENT_TYPES, NO_STORE } from '@/lib/agents'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const requestedType = request.nextUrl.searchParams.get('agentType') || ''
    const where = (AGENT_TYPES as readonly string[]).includes(requestedType) ? { agentType: requestedType as any } : {}
    const templates = await db.aIEmailTemplate.findMany({ where, orderBy: [{ agentType: 'asc' }, { name: 'asc' }] })
    return NextResponse.json({ templates }, { headers: NO_STORE })
  } catch (error) {
    console.error('Templates fetch error:', error)
    return NextResponse.json({ error: 'Failed to load templates. Please try again.' }, { status: 503 })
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
  const agentType = typeof body.agentType === 'string' ? body.agentType.trim() : ''
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 300) : ''
  const templateBody = typeof body.body === 'string' ? body.body.slice(0, 50000) : ''
  const category = typeof body.category === 'string' ? body.category.trim().slice(0, 60) || null : null

  if (!name || !agentType || !subject || !templateBody) {
    return NextResponse.json({ error: 'name, agentType, subject and body are required' }, { status: 400 })
  }
  if (!(AGENT_TYPES as readonly string[]).includes(agentType)) {
    return NextResponse.json({ error: `Invalid agentType. Must be one of: ${AGENT_TYPES.join(', ')}` }, { status: 400 })
  }

  try {
    const template = await db.aIEmailTemplate.create({ data: { name, agentType: agentType as any, subject, body: templateBody, category } })
    return NextResponse.json({ template, message: 'Template created successfully' }, { status: 201 })
  } catch (error) {
    console.error('Template create error:', error)
    return NextResponse.json({ error: 'Failed to create template. Please try again.' }, { status: 503 })
  }
}
