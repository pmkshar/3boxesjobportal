/**
 * Candidates imported through the resume upload
 *
 *   GET /api/agents/uploaded-candidates
 *
 * One row per imported resume, read from the `upload_resume` tasks of the Data Entry agents.
 * Each row says what really happened to that resume: created, duplicate, invalid or failed.
 *
 * Auth: Bearer access token of an administrator.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { NO_STORE } from '@/lib/agents'

export const dynamic = 'force-dynamic'

function parse(text: string | null): Record<string, unknown> {
  if (!text) return {}
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const limit = Math.min(Math.max(parseInt(request.nextUrl.searchParams.get('limit') || '200') || 200, 1), 500)
    const tasks = await db.aIAgentTask.findMany({
      where: { type: 'upload_resume' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { agent: { select: { name: true } } },
    })

    const candidates = tasks.map(task => {
      const data = parse(task.targetData)
      const outcome = parse(task.result)
      return {
        taskId: task.id,
        agentName: task.agent.name,
        importedAt: task.createdAt.toISOString(),
        name: data.name || task.targetName || '',
        email: data.email || task.targetEmail || '',
        phone: data.phone || '',
        location: data.location || '',
        title: data.title || '',
        company: data.company || '',
        skills: data.skills || '',
        education: data.education || '',
        experienceYears: Number(data.experienceYears) || 0,
        source: data.source || '',
        status: String(outcome.status || 'error'),
        userId: typeof outcome.userId === 'string' ? outcome.userId : null,
        welcomeEmail: String(outcome.welcomeEmail || 'not_sent'),
        message: String(outcome.message || task.error || ''),
      }
    })

    return NextResponse.json({ candidates, total: candidates.length }, { headers: NO_STORE })
  } catch (error) {
    console.error('Uploaded candidates fetch error:', error)
    return NextResponse.json({ error: 'Failed to load imported candidates. Please try again.' }, { status: 503 })
  }
}
