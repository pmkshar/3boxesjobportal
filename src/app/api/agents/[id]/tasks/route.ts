import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

// GET /api/agents/[id]/tasks - List tasks for an agent from REAL database
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const searchParams = request.nextUrl.searchParams
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '20')
    const status = searchParams.get('status') || undefined
    const type = searchParams.get('type') || undefined

    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    }

    const where: any = { agentId: id }
    if (status) where.status = status
    if (type) where.type = type

    const [total, tasks] = await Promise.all([
      db.aIAgentTask.count({ where }),
      db.aIAgentTask.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ])

    return NextResponse.json({
      tasks: tasks.map(t => ({
        ...t,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        startedAt: t.startedAt?.toISOString() || null,
        completedAt: t.completedAt?.toISOString() || null,
        scheduledAt: t.scheduledAt?.toISOString() || null,
        approvedAt: t.approvedAt?.toISOString() || null,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    })
  } catch (error: any) {
    console.error('[agents/tasks] Error:', error)
    return NextResponse.json({ error: 'Failed to fetch tasks', details: error.message }, { status: 500 })
  }
}

// POST /api/agents/[id]/tasks - Create a task in REAL database
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await request.json()
    const {
      type,
      targetEmail,
      targetName,
      targetCompany,
      targetUrl,
      targetData,
      priority,
      requiresApproval,
    } = body

    if (!type) {
      return NextResponse.json({ error: 'Task type is required' }, { status: 400 })
    }

    const agent = await db.aIAgent.findUnique({ where: { id } })
    if (!agent) {
      return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    }

    if (agent.status !== 'ACTIVE') {
      return NextResponse.json(
        { error: 'Cannot create tasks for inactive agent' },
        { status: 400 }
      )
    }

    const task = await db.aIAgentTask.create({
      data: {
        agentId: id,
        type,
        targetEmail: targetEmail || null,
        targetName: targetName || null,
        targetCompany: targetCompany || null,
        targetUrl: targetUrl || null,
        targetData: targetData ? (typeof targetData === 'string' ? targetData : JSON.stringify(targetData)) : null,
        priority: priority || 5,
        requiresApproval: requiresApproval || false,
        status: requiresApproval ? 'PENDING' : 'APPROVED',
      },
    })

    // Update agent's totalTasks counter
    await db.aIAgent.update({
      where: { id },
      data: { totalTasks: agent.totalTasks + 1 },
    })

    return NextResponse.json({
      task: {
        ...task,
        createdAt: task.createdAt.toISOString(),
        updatedAt: task.updatedAt.toISOString(),
        startedAt: task.startedAt?.toISOString() || null,
        completedAt: task.completedAt?.toISOString() || null,
        scheduledAt: task.scheduledAt?.toISOString() || null,
        approvedAt: task.approvedAt?.toISOString() || null,
      },
      message: 'Task created successfully',
    }, { status: 201 })
  } catch (error: any) {
    console.error('[agents/tasks/create] Error:', error)
    return NextResponse.json({ error: 'Failed to create task', details: error.message }, { status: 500 })
  }
}
