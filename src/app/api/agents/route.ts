import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

// GET /api/agents - List all agents from real DB
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const typeFilter = searchParams.get('type') || undefined

    const where = typeFilter ? { type: typeFilter as any } : {}
    const agents = await db.aIAgent.findMany({
      where,
      orderBy: { createdAt: 'asc' },
    })

    const formatted = agents.map(a => ({
      ...a,
      lastRunAt: a.lastRunAt?.toISOString() || null,
      dailyResetAt: a.dailyResetAt.toISOString(),
      createdAt: a.createdAt.toISOString(),
      updatedAt: a.updatedAt.toISOString(),
    }))

    return NextResponse.json({ agents: formatted, total: formatted.length })
  } catch (error: any) {
    console.error('[agents/list] Error:', error)
    return NextResponse.json({ agents: [], total: 0, error: error.message })
  }
}

// POST /api/agents - Create a new agent in real DB
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { name, type, description, strategy, dailyLimit, createdBy } = body

    if (!name || !type || !createdBy) {
      return NextResponse.json(
        { error: 'Name, type, and createdBy are required' },
        { status: 400 }
      )
    }

    const validTypes = [
      'CANDIDATE_BUDDY',
      'ADMIN_OUTREACH_COMPANY',
      'ADMIN_OUTREACH_CANDIDATE',
      'ADMIN_OUTREACH_HR',
      'ADMIN_DATA_ENTRY',
    ]
    if (!validTypes.includes(type)) {
      return NextResponse.json(
        { error: `Invalid agent type. Must be one of: ${validTypes.join(', ')}` },
        { status: 400 }
      )
    }

    const agent = await db.aIAgent.create({
      data: {
        name,
        type: type as any,
        description: description || null,
        strategy: strategy || null,
        dailyLimit: dailyLimit || 50,
        dailySent: 0,
        dailyResetAt: new Date(),
        status: 'ACTIVE' as any,
        totalTasks: 0,
        totalSuccess: 0,
        totalFailed: 0,
        totalEmailsSent: 0,
        totalResponses: 0,
        totalConversions: 0,
        avgResponseRate: 0,
        createdBy,
      },
    })

    return NextResponse.json({
      agent: {
        ...agent,
        lastRunAt: agent.lastRunAt?.toISOString() || null,
        dailyResetAt: agent.dailyResetAt.toISOString(),
        createdAt: agent.createdAt.toISOString(),
        updatedAt: agent.updatedAt.toISOString(),
      },
      message: 'Agent created successfully. Run the agent to send real emails via Resend.',
    }, { status: 201 })
  } catch (error: any) {
    console.error('[agents/create] Error:', error)
    return NextResponse.json({ error: 'Failed to create agent', details: error.message }, { status: 500 })
  }
}
