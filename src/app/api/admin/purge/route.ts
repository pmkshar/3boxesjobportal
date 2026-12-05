/**
 * Listing purge (administrators)
 *
 *   POST /api/admin/purge  { scope: 'listings' }
 *
 * Removes ALL scraped/seeded listing content in one guarded transaction:
 *   - every Job row (applications, interviews via SetNull-safe links, saved jobs follow FK cascade)
 *   - every CorporateProfile that no longer belongs to a live user (orphaned company profiles
 *     left behind by the retired dataset import)
 *   - every TrainingCourse + its enrollments (seeded catalog; enrollments are live-user rows,
 *     so they are only deleted via the course cascade)
 *
 * What it never touches: users, agents, templates, subscription plans, site settings,
 * feedback, CMS pages, resumes, skill assessments.
 *
 * A summary of what was removed is returned so the action can be audited. The caller is
 * expected to have backed the tables up first (scripts do this), hence POST not DELETE —
 * it is an action, not a REST resource.
 *
 * Auth: Bearer access token of an administrator (SUPER_ADMIN or ADMIN).
 */

import { audit } from '@/lib/audit'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: { scope?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON: { scope: "listings" }' }, { status: 400 })
  }

  if (body.scope !== 'listings' && body.scope !== 'agent-counters') {
    return NextResponse.json({ error: 'Unknown scope. Use { scope: "listings" } or { scope: "agent-counters" }.' }, { status: 400 })
  }

  try {
    if (body.scope === 'agent-counters') {
      // Recompute each agent's stat counters from the rows that actually exist,
      // so history cleanups don't leave stale numbers behind.
      const agents = await db.aIAgent.findMany({ select: { id: true } })
      const result = await db.$transaction(async (tx) => {
        const recount: Record<string, { totalTasks: number; totalSuccess: number; totalFailed: number; totalEmailsSent: number }> = {}
        for (const a of agents) {
          const [tasks, success, failed, emailsSent] = await Promise.all([
            tx.aIAgentTask.count({ where: { agentId: a.id } }),
            tx.aIAgentTask.count({ where: { agentId: a.id, status: 'COMPLETED' } }),
            tx.aIAgentTask.count({ where: { agentId: a.id, status: 'FAILED' } }),
            tx.aIAgentEmail.count({ where: { agentId: a.id, status: 'SENT' } }),
          ])
          await tx.aIAgent.update({
            where: { id: a.id },
            data: { totalTasks: tasks, totalSuccess: success, totalFailed: failed, totalEmailsSent: emailsSent },
          })
          recount[a.id] = { totalTasks: tasks, totalSuccess: success, totalFailed: failed, totalEmailsSent: emailsSent }
        }
        return recount
      })
      return NextResponse.json({ recounted: result, message: 'Agent counters recomputed from stored rows.' }, { headers: NO_STORE })
    }

    const result = await db.$transaction(async (tx) => {
      // Live users stay; their corporate profiles (company accounts) must stay with them.
      const liveUserIds = (await tx.user.findMany({ select: { id: true } })).map(u => u.id)

      // 1. Jobs first: applications/offers/saved-jobs/interviews follow their FK rules.
      const jobs = await tx.job.deleteMany({})
      // 2. Company profiles whose owning user no longer exists (dataset-import leftovers).
      const orphanProfiles = liveUserIds.length > 0
        ? await tx.corporateProfile.deleteMany({ where: { NOT: { userId: { in: liveUserIds } } } })
        : await tx.corporateProfile.deleteMany({})
      // 3. Seeded training catalog + cascaded enrollments.
      const courses = await tx.trainingCourse.deleteMany({})

      return { jobs: jobs.count, orphanCompanyProfiles: orphanProfiles.count, trainingCourses: courses.count }
    })

    audit({ actorEmail: auth.email ?? null, actorRole: auth.role ?? null,
      action: 'DELETE', entityType: 'database',
      entityLabel: `Listing purge executed (${(body as { scope?: string }).scope ?? 'unknown scope'})`,
      details: JSON.stringify(result) })
    return NextResponse.json({
      purged: result,
      message: 'Listing content purged. Live users, agents, plans and settings are untouched.',
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/admin/purge] failed:', error)
    return NextResponse.json({ error: 'Purge failed. Nothing was committed.' }, { status: 500 })
  }
}
