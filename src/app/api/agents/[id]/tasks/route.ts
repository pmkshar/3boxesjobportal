/**
 * Tasks of one agent
 *
 *   GET  /api/agents/{id}/tasks?page=&limit=&status=    stored tasks, newest first
 *   POST /api/agents/{id}/tasks { type: 'send_email', targetEmail, targetName?, targetCompany?, requiresApproval? }
 *        queue one recipient. Nothing is sent here — the e-mail goes out when the agent runs.
 *
 * Auth: Bearer access token of an administrator.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { MANUAL_TASK_TYPES, NO_STORE } from '@/lib/agents'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ id: string }> }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const searchParams = request.nextUrl.searchParams
    const page = Math.max(parseInt(searchParams.get('page') || '1') || 1, 1)
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20') || 20, 1), 100)
    const status = searchParams.get('status') || undefined

    const agent = await db.aIAgent.findUnique({ where: { id }, select: { id: true } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })

    const where: Record<string, unknown> = { agentId: id }
    if (status) where.status = status.toUpperCase()

    const [total, tasks] = await Promise.all([
      db.aIAgentTask.count({ where }),
      db.aIAgentTask.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
    ])

    return NextResponse.json({ tasks, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }, { headers: NO_STORE })
  } catch (error) {
    console.error('[agents/tasks] Error:', error)
    return NextResponse.json({ error: 'Failed to load tasks. Please try again.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown> = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }

  const type = typeof body.type === 'string' ? body.type.trim() : 'send_email'
  if (!(MANUAL_TASK_TYPES as readonly string[]).includes(type)) {
    return NextResponse.json({ error: `type must be one of: ${MANUAL_TASK_TYPES.join(', ')}` }, { status: 400 })
  }
  const targetEmail = typeof body.targetEmail === 'string' ? body.targetEmail.trim().toLowerCase() : ''
  if (!EMAIL_PATTERN.test(targetEmail)) {
    return NextResponse.json({ error: 'A valid targetEmail is required' }, { status: 400 })
  }
  const targetName = typeof body.targetName === 'string' ? body.targetName.trim().slice(0, 200) || null : null
  const targetCompany = typeof body.targetCompany === 'string' ? body.targetCompany.trim().slice(0, 200) || null : null
  const requiresApproval = body.requiresApproval === true

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    if (agent.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Cannot queue tasks for an inactive agent' }, { status: 400 })
    }
    // One pending e-mail per address: a second request for the same recipient is not queued again.
    const duplicate = await db.aIAgentTask.findFirst({
      where: { agentId: id, targetEmail, status: { in: ['PENDING', 'APPROVED'] } },
      select: { id: true },
    })
    if (duplicate) {
      return NextResponse.json({ error: 'This recipient already has a queued e-mail for this agent', taskId: duplicate.id }, { status: 409 })
    }

    const priority = Number.isFinite(Number(body.priority)) ? Math.min(Math.max(Math.round(Number(body.priority)), 1), 10) : 5
    const task = await db.aIAgentTask.create({
      data: {
        agentId: id,
        type,
        targetEmail,
        targetName,
        targetCompany,
        priority,
        requiresApproval,
        status: requiresApproval ? 'PENDING' : 'APPROVED',
      },
    })
    await db.aIAgent.update({ where: { id }, data: { totalTasks: agent.totalTasks + 1 } })

    return NextResponse.json({ task, message: requiresApproval ? 'Task queued — approve it before the agent runs' : 'Task queued' }, { status: 201 })
  } catch (error) {
    console.error('[agents/tasks/create] Error:', error)
    return NextResponse.json({ error: 'Failed to queue task. Please try again.' }, { status: 503 })
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: { ids?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON: { ids: string[] }' }, { status: 400 })
  }

  const ids = Array.isArray(body.ids) ? body.ids.filter((v): v is string => typeof v === 'string' && v.length > 0) : []
  if (ids.length === 0) return NextResponse.json({ error: 'Provide { ids: string[] } with at least one task id' }, { status: 400 })

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id }, select: { id: true, totalTasks: true } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })

    // Scoped to this agent's own tasks — ids belonging to another agent are ignored.
    const result = await db.aIAgentTask.deleteMany({ where: { id: { in: ids }, agentId: id } })
    const remaining = await db.aIAgentTask.count({ where: { agentId: id } })
    await db.aIAgent.update({ where: { id }, data: { totalTasks: remaining } }).catch(() => { /* counter only */ })

    return NextResponse.json({ deleted: result.count, requested: ids.length, remaining }, { headers: NO_STORE })
  } catch (error) {
    console.error('[agents/tasks/delete] Error:', error)
    return NextResponse.json({ error: 'Failed to delete tasks. Please try again.' }, { status: 503 })
  }
}
