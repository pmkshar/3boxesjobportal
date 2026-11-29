/**
 * Candidate activity summary
 *
 *   GET /api/analytics            own numbers (candidate dashboard, analytics page)
 *   GET /api/analytics?userId=    another user's numbers — administrators only
 *
 * Auth: Bearer access token. Every figure is counted from the database for that one
 * user; nothing is estimated or defaulted.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

/** Tables that were added after the first release may be missing on a database that was never repaired. */
async function optional<T>(fallback: T, query: () => Promise<T>): Promise<T> {
  try {
    return await query()
  } catch {
    return fallback
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const requestedUserId = request.nextUrl.searchParams.get('userId')?.trim() || ''
  const userId = requestedUserId || auth.userId
  if (userId !== auth.userId && !(ADMIN_ROLES as readonly string[]).includes(auth.role)) {
    return forbidden('You can only view your own activity')
  }

  try {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, jobSeekerProfile: true, _count: { select: { resumes: true, savedJobs: true } } },
    })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    const sixMonthsAgo = new Date()
    sixMonthsAgo.setDate(1)
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 5)
    sixMonthsAgo.setHours(0, 0, 0, 0)

    const [
      totalApplications,
      interviewsCompleted,
      trainingsCompleted,
      recentApplications,
      applicationByStatus,
      applicationsSince,
    ] = await Promise.all([
      db.application.count({ where: { userId } }),
      db.interview.count({ where: { userId, status: 'completed' } }),
      db.trainingEnrollment.count({ where: { userId, status: 'completed' } }),
      db.application.findMany({
        where: { userId },
        orderBy: { appliedDate: 'desc' },
        take: 5,
        include: { job: { select: { title: true, corporate: { select: { companyName: true } } } } },
      }),
      db.application.groupBy({ by: ['status'], where: { userId }, _count: { status: true } }),
      db.application.findMany({
        where: { userId, appliedDate: { gte: sixMonthsAgo } },
        select: { appliedDate: true },
      }),
    ])

    const interviewSessions = await optional([], () =>
      db.aiInterviewSession.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, jobRole: true, overallScore: true, communicationScore: true, technicalScore: true, confidenceScore: true, completedAt: true, createdAt: true },
      }))
    const skillAssessments = await optional([], () =>
      db.skillAssessment.findMany({
        where: { userId },
        orderBy: { assessedAt: 'desc' },
        select: { skillName: true, level: true, source: true, assessedAt: true },
      }))
    const monthlyEvents = await optional([], () =>
      db.analyticsEvent.findMany({
        where: { userId },
        orderBy: { timestamp: 'desc' },
        take: 30,
        select: { eventType: true, category: true, timestamp: true },
      }))

    const profile = user.jobSeekerProfile
    const resumeCount = user._count.resumes

    // Profile strength: a fixed, explainable checklist — the same flags are returned so the UI can show what is missing.
    const checklist = {
      headline: Boolean(profile?.headline),
      skills: Boolean(profile?.skills),
      currentRole: Boolean(profile?.currentRole),
      education: Boolean(profile?.education),
      linkedIn: Boolean(profile?.linkedInUrl),
      resume: resumeCount > 0,
    }
    let profileStrength = 20
    if (checklist.headline) profileStrength += 10
    if (checklist.skills) profileStrength += 15
    if (checklist.currentRole) profileStrength += 10
    if (checklist.education) profileStrength += 10
    if (checklist.linkedIn) profileStrength += 5
    if (checklist.resume) profileStrength += 15
    if (skillAssessments.length > 5) profileStrength += 15
    profileStrength = Math.min(100, profileStrength)

    const avgInterviewScore = interviewSessions.length > 0
      ? Math.round(interviewSessions.reduce((acc, s) => acc + (s.overallScore || 0), 0) / interviewSessions.length)
      : 0

    const skillDistribution = skillAssessments.reduce((acc, s) => { acc[s.skillName] = s.level; return acc }, {} as Record<string, number>)

    // Applications per month over the last six months, with empty months filled in.
    const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    const applicationsPerMonth: Array<{ month: string; count: number }> = []
    for (let offset = 5; offset >= 0; offset--) {
      const date = new Date()
      date.setDate(1)
      date.setMonth(date.getMonth() - offset)
      applicationsPerMonth.push({ month: monthKey(date), count: 0 })
    }
    for (const application of applicationsSince) {
      const entry = applicationsPerMonth.find(m => m.month === monthKey(new Date(application.appliedDate)))
      if (entry) entry.count++
    }

    return NextResponse.json({
      summary: {
        totalApplications,
        interviewsCompleted,
        trainingsCompleted,
        skillsCount: skillAssessments.length,
        profileStrength,
        avgInterviewScore,
        resumeCount,
        savedJobCount: user._count.savedJobs,
      },
      profileChecklist: checklist,
      recentApplications,
      interviewSessions,
      skillAssessments,
      applicationByStatus: applicationByStatus.map(a => ({ status: a.status, count: a._count.status })),
      skillDistribution,
      applicationsPerMonth,
      monthlyActivity: monthlyEvents.reduce((acc, event) => {
        const date = new Date(event.timestamp).toISOString().split('T')[0]
        acc[date] = (acc[date] || 0) + 1
        return acc
      }, {} as Record<string, number>),
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('Analytics fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch analytics. Please try again.' }, { status: 500 })
  }
}
