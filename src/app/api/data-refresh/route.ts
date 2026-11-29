/**
 * Platform statistics (admin dashboard, home page, company page)
 *
 *   GET /api/data-refresh
 *
 * Every figure is counted from the database at the time of the call. The former POST
 * handler (which re-activated expired jobs with made-up closing dates and created
 * employer accounts with a default password) has been retired: listings change only
 * through the employer portal, so there is nothing to "refresh".
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET() {
  try {
    const now = new Date()
    const [
      users,
      candidates,
      employers,
      companyProfiles,
      companiesWithJobs,
      jobs,
      activeJobs,
      closedJobs,
      staleJobs,
      trainingCourses,
      applications,
      aiInterviews,
    ] = await Promise.all([
      db.user.count(),
      db.user.count({ where: { role: 'JOB_SEEKER' } }),
      db.user.count({ where: { role: 'CORPORATE' } }),
      db.corporateProfile.count(),
      db.job.groupBy({ by: ['corporateId'], where: { status: 'ACTIVE' }, _count: { _all: true } }).then(groups => groups.length),
      db.job.count(),
      db.job.count({ where: { status: 'ACTIVE' } }),
      db.job.count({ where: { status: { in: ['CLOSED', 'ARCHIVED'] } } }),
      db.job.count({ where: { status: 'ACTIVE', closingDate: { lt: now } } }),
      db.trainingCourse.count({ where: { isActive: true } }),
      db.application.count(),
      db.aiInterviewSession.count(),
    ])

    return NextResponse.json({
      environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
      database: process.env.DATABASE_URL?.startsWith('postgresql') ? 'PostgreSQL' : 'SQLite',
      stats: {
        users,
        candidates,
        employers,
        companyProfiles,
        companies: companiesWithJobs,
        jobs,
        activeJobs,
        closedJobs,
        trainingCourses,
        applications,
        aiInterviews,
      },
      health: { staleJobs, needsRefresh: staleJobs > 0 },
      lastChecked: now.toISOString(),
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('Platform statistics error:', error)
    return NextResponse.json({ error: 'Failed to load platform statistics. Please try again.' }, { status: 500 })
  }
}

export async function POST() {
  return NextResponse.json(
    { error: 'Listing import is retired. These statistics are read live from the database and need no refresh.' },
    { status: 410 }
  )
}
