/**
 * Task approval
 *
 *   POST /api/agents/{id}/approve { taskIds: string[] }
 *
 * Marks queued tasks that need approval as APPROVED so the next run sends them. The
 * approver is taken from the token.
 *
 * Auth: Bearer access token of an administrator.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: { taskIds?: unknown } = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }

  const taskIds = Array.isArray(body.taskIds) ? body.taskIds.filter((id): id is string => typeof id === 'string') : []
  if (taskIds.length === 0) {
    return NextResponse.json({ error: 'taskIds array is required and must not be empty' }, { status: 400 })
  }

  try {
    const { id } = await params
    const agent = await db.aIAgent.findUnique({ where: { id }, select: { id: true } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })

    const eligible = await db.aIAgentTask.findMany({
      where: { id: { in: taskIds }, agentId: id, status: 'PENDING', requiresApproval: true },
      select: { id: true },
    })
    const eligibleIds = eligible.map(task => task.id)

    if (eligibleIds.length > 0) {
      await db.aIAgentTask.updateMany({
        where: { id: { in: eligibleIds }, agentId: id },
        data: { status: 'APPROVED', approvedBy: auth.userId, approvedAt: new Date() },
      })
    }

    const approvedTasks = eligibleIds.length > 0
      ? await db.aIAgentTask.findMany({ where: { id: { in: eligibleIds } } })
      : []
    const notApproved = taskIds.filter(taskId => !eligibleIds.includes(taskId))

    return NextResponse.json({
      message: `${approvedTasks.length} task(s) approved successfully`,
      approvedTasks,
      notApproved: notApproved.length > 0
        ? { ids: notApproved, reason: 'Not found, not pending, or does not require approval' }
        : undefined,
    })
  } catch (error) {
    console.error('Task approval error:', error)
    return NextResponse.json({ error: 'Failed to approve tasks. Please try again.' }, { status: 503 })
  }
}
