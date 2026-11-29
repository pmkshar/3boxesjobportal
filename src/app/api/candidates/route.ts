/**
 * Candidates API
 *
 *   GET /api/candidates?search=&skills=&location=&experienceMin=&experienceMax=&jobId=
 *       search registered job seekers
 *
 * Auth: Bearer access token of a hiring role (CORPORATE, RECRUITER, HR_MANAGER) or an
 * administrator. The list carries names, emails and phone numbers, so it is never public.
 * `jobId` ranks the results for one job: applications for that job come first, ordered by
 * the keyword-overlap score stored with the application.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { dbAdapter } from '@/lib/db-adapter'
import { HIRING_ROLES, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { searchParams } = new URL(request.url)
    const search = searchParams.get('search') || undefined
    const skills = searchParams.get('skills') || undefined
    const location = searchParams.get('location') || undefined
    const experienceMin = searchParams.get('experienceMin') ? parseInt(searchParams.get('experienceMin')!) : undefined
    const experienceMax = searchParams.get('experienceMax') ? parseInt(searchParams.get('experienceMax')!) : undefined
    const jobId = searchParams.get('jobId')?.trim() || ''

    const candidates = await dbAdapter.getCandidates(search, skills, location, experienceMin, experienceMax)

    let applicationsByUser: Record<string, { applicationId: string; status: string; aiMatchScore: number | null; appliedDate: string }> = {}
    if (jobId) {
      const applications = await db.application.findMany({
        where: { jobId },
        select: { id: true, userId: true, status: true, aiMatchScore: true, appliedDate: true },
      })
      applicationsByUser = Object.fromEntries(applications.map(a => [a.userId, {
        applicationId: a.id, status: String(a.status), aiMatchScore: a.aiMatchScore, appliedDate: a.appliedDate.toISOString(),
      }]))
      // Applicants for this job come first; everyone else is a profile match, not an applicant.
      candidates.sort((a: any, b: any) => {
        const aApplied = applicationsByUser[a.id] ? 1 : 0
        const bApplied = applicationsByUser[b.id] ? 1 : 0
        if (aApplied !== bApplied) return bApplied - aApplied
        if (aApplied) return (applicationsByUser[b.id].aiMatchScore ?? -1) - (applicationsByUser[a.id].aiMatchScore ?? -1)
        return 0
      })
    }

    return NextResponse.json({
      candidates: candidates.map((candidate: any) => ({
        ...candidate,
        application: applicationsByUser[candidate.id] || null,
      })),
      total: candidates.length,
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('Candidates fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch candidates' }, { status: 500 })
  }
}
