/**
 * Admin — Jobs management (super admin approval queue + full listing).
 *
 *   GET  /api/admin/jobs?status=all|DRAFT|ACTIVE|PAUSED|CLOSED|ARCHIVED&search=&page=&limit=
 *
 * Employer / recruiter posts land in DRAFT (= pending approval, hidden from the
 * public portal); this endpoint is where the super admin reviews them. The
 * response also carries per-status counts for the filter chips.
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const JOB_STATUSES = ['DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED']

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const { searchParams } = new URL(request.url)
  const statusParam = (searchParams.get('status') || 'all').toUpperCase()
  const status = JOB_STATUSES.includes(statusParam) ? statusParam : undefined
  const search = (searchParams.get('search') || '').trim().slice(0, 120)
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 20, 1), 100)

  try {
    const where: Record<string, unknown> = {}
    if (status) where.status = status
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { location: { contains: search } },
        { corporate: { companyName: { contains: search } } },
      ]
    }

    const [total, counts, jobs] = await Promise.all([
      db.job.count({ where }),
      db.job.groupBy({ by: ['status'], _count: { _all: true } }),
      db.job.findMany({
        where,
        include: {
          corporate: { select: { id: true, companyName: true, companyLogo: true, isVerified: true } },
          postedBy: { select: { id: true, name: true, email: true, role: true } },
          _count: { select: { applications: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ])

    return NextResponse.json({
      jobs: jobs.map(({ _count, ...job }: any) => ({ ...job, applicationCount: _count?.applications ?? 0 })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      statusCounts: Object.fromEntries(counts.map(c => [c.status, c._count._all])),
    })
  } catch (error) {
    console.error('[admin/jobs] List failed:', error)
    return NextResponse.json({ error: 'Could not load the jobs' }, { status: 500 })
  }
}
