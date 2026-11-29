/**
 * One agent
 *
 *   GET    /api/agents/{id}    agent with its latest tasks, e-mails and daily statistics
 *   PUT    /api/agents/{id}    change name, description, strategy, daily limit or status
 *   DELETE /api/agents/{id}    remove the agent and, with it, its tasks, e-mails and statistics
 *
 * Auth: Bearer access token of an administrator.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { AGENT_STATUSES, NO_STORE } from '@/lib/agents'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })

    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)
    const [tasks, emails, stats] = await Promise.all([
      db.aIAgentTask.findMany({ where: { agentId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      db.aIAgentEmail.findMany({ where: { agentId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      db.aIAgentDailyStat.findMany({ where: { agentId: id, date: { gte: thirtyDaysAgo } }, orderBy: { date: 'desc' }, take: 30 }),
    ])

    return NextResponse.json({ agent: { ...agent, tasks, emails, stats } }, { headers: NO_STORE })
  } catch (error) {
    console.error('Agent fetch error:', error)
    return NextResponse.json({ error: 'Failed to load agent. Please try again.' }, { status: 503 })
  }
}

export async function PUT(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown> = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }

  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) || null : null)

  const updateData: Record<string, unknown> = {}
  if (body.status !== undefined) {
    if (!(AGENT_STATUSES as readonly string[]).includes(String(body.status))) {
      return NextResponse.json({ error: `Invalid status. Must be one of: ${AGENT_STATUSES.join(', ')}` }, { status: 400 })
    }
    updateData.status = body.status
  }
  if (body.name !== undefined) {
    const name = text(body.name, 120)
    if (!name) return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 })
    updateData.name = name
  }
  if (body.description !== undefined) updateData.description = text(body.description, 1000)
  if (body.strategy !== undefined) {
    if (body.strategy === null || body.strategy === '') {
      updateData.strategy = null
    } else if (typeof body.strategy === 'string') {
      try {
        JSON.parse(body.strategy)
        updateData.strategy = body.strategy
      } catch {
        return NextResponse.json({ error: 'strategy must be a JSON object' }, { status: 400 })
      }
    } else if (body.strategy && typeof body.strategy === 'object') {
      updateData.strategy = JSON.stringify(body.strategy)
    } else {
      return NextResponse.json({ error: 'strategy must be a JSON object' }, { status: 400 })
    }
  }
  if (body.dailyLimit !== undefined) {
    const limit = Number(body.dailyLimit)
    if (!Number.isFinite(limit) || limit < 1 || limit > 500) {
      return NextResponse.json({ error: 'dailyLimit must be between 1 and 500' }, { status: 400 })
    }
    updateData.dailyLimit = Math.round(limit)
  }
  // `dailySent` is a counter of what was really sent today and is not editable by hand.

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }

  try {
    const { id } = await params
    const agent = await db.aIAgent.update({ where: { id }, data: updateData })
    return NextResponse.json({ agent, message: 'Agent updated successfully' })
  } catch (error: any) {
    if (error?.code === 'P2025') return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    console.error('Agent update error:', error)
    return NextResponse.json({ error: 'Failed to update agent. Please try again.' }, { status: 503 })
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id }, select: { id: true, _count: { select: { emails: true, tasks: true } } } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    await db.aIAgent.delete({ where: { id } })
    return NextResponse.json({ message: 'Agent deleted successfully', removedTasks: agent._count.tasks, removedEmails: agent._count.emails })
  } catch (error) {
    console.error('Agent delete error:', error)
    return NextResponse.json({ error: 'Failed to delete agent. Please try again.' }, { status: 503 })
  }
}
