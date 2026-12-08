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
import { dbAdapter, PUBLIC_USER_FIELDS } from '@/lib/db-adapter'
import { HIRING_ROLES, requireAuth } from '@/lib/auth-helpers'
import { companyApprovalGate } from '@/lib/company-verification'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

/** Structured sections of the candidate's latest resume (parsed at upload time). */
function parseSections(raw: string | null): unknown[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  // Compliance gate: an unapproved company sees no candidate data at all.
  const gate = await companyApprovalGate(auth)
  if (gate) return gate

  try {
    const { searchParams } = new URL(request.url)

    // Single-candidate detail (the employer "view candidate" dialog): profile,
    // links and the structured sections of the latest resume.
    const detailId = searchParams.get('id')?.trim() || ''
    if (detailId) {
      const candidate = await db.user.findUnique({
        where: { id: detailId },
        select: {
          ...PUBLIC_USER_FIELDS,
          bio: true,
          jobSeekerProfile: true,
          resumes: {
            take: 5,
            orderBy: { updatedAt: 'desc' },
            select: {
              id: true, title: true, education: true, experience: true,
              certifications: true, skills: true, summary: true,
              pdfUrl: true, fileName: true, fileType: true, uploadSource: true, updatedAt: true,
            },
          },
        },
      })
      if (!candidate) return NextResponse.json({ error: 'Candidate not found' }, { status: 404, headers: NO_STORE })

      const resume = candidate.resumes[0] ?? null
      // Light list so callers can pick a resume that actually has a stored file.
      const resumeList = candidate.resumes.map((r) => ({
        id: r.id, title: r.title, fileName: r.fileName, fileType: r.fileType,
        uploadSource: r.uploadSource, updatedAt: r.updatedAt?.toISOString() ?? null,
      }))
      const profile = candidate.jobSeekerProfile
      return NextResponse.json({
        candidate: {
          id: candidate.id,
          name: candidate.name,
          email: candidate.email,
          phone: candidate.phone,
          location: candidate.location,
          bio: candidate.bio,
          headline: profile?.headline || '',
          currentRole: profile?.currentRole || '',
          currentCompany: profile?.currentCompany || '',
          education: profile?.education || '',
          expectedSalary: profile?.expectedSalary || '',
          jobType: profile?.jobType || '',
          availability: profile?.availability || '',
          linkedInUrl: profile?.linkedInUrl || '',
          portfolioUrl: profile?.portfolioUrl || '',
          githubUrl: profile?.githubUrl || '',
          skills: profile?.skills || '',
          experienceYears: profile?.experienceYears || 0,
          aiSkillScore: profile?.aiSkillScore ?? 0,
          profileComplete: profile?.profileComplete ?? 0,
          resume: resume ? {
            id: resume.id,
            title: resume.title,
            summary: resume.summary,
            education: parseSections(resume.education),
            experience: parseSections(resume.experience),
            certifications: parseSections(resume.certifications),
            pdfUrl: resume.pdfUrl,
            fileName: resume.fileName,
            fileType: resume.fileType,
            updatedAt: resume.updatedAt?.toISOString() ?? null,
          } : null,
          resumes: resumeList,
        },
      }, { headers: NO_STORE })
    }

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
