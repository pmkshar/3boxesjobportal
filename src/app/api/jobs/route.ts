/**
 * Jobs API
 *
 *   GET  /api/jobs?search=&jobType=&location=&experienceMin=&isRemote=&skills=&page=&limit=
 *        Public job search. Only ACTIVE jobs are returned.
 *        &corporateId=   jobs of one company (public company page)
 *        &scope=mine     the signed-in employer's own listings, in every status
 *        &status=        one status or `all` — hiring roles and administrators only
 *   POST /api/jobs { title, description, … }                 publish a job (HIRING_ROLES)
 *
 * Posting needs a signed-in hiring user. An employer can only post for its own company
 * profile (taken from the token, never trusted from the body).
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { ADMIN_ROLES, HIRING_ROLES, forbidden, getAuthUser, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { JOB_STATUSES, readJobFields, resolveCompanyForNewJob } from '@/lib/job-input'
import { companyApprovalGate, getContactVerification } from '@/lib/company-verification'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const viewer = await getAuthUser(request)
    const isHiring = viewer ? (HIRING_ROLES as readonly string[]).includes(viewer.role) : false

    // `status` is honoured for hiring roles only; the public search always shows open jobs.
    let status: string | undefined
    const requestedStatus = (searchParams.get('status') || '').trim().toUpperCase()
    if (requestedStatus && requestedStatus !== 'ACTIVE') {
      if (!isHiring) return forbidden('Job status filters are available to hiring users only')
      if (requestedStatus !== 'ALL' && !(JOB_STATUSES as readonly string[]).includes(requestedStatus)) {
        return NextResponse.json({ error: `status must be one of: all, ${JOB_STATUSES.join(', ')}` }, { status: 400 })
      }
      status = requestedStatus === 'ALL' ? 'all' : requestedStatus
    }

    // `scope=mine` is the employer's own listing page, scoped from the token:
    //  - CORPORATE sees every listing of the company ("Company Jobs");
    //  - RECRUITER sees only the listings they posted ("My Jobs").
    let employerUserId: string | undefined
    let posterUserId: string | undefined
    if (searchParams.get('scope') === 'mine') {
      if (!viewer) return forbidden('Please sign in to see your own job listings')
      if (viewer.role === 'CORPORATE') {
        employerUserId = viewer.userId
      } else if (viewer.role === 'RECRUITER') {
        posterUserId = viewer.userId
      } else {
        return forbidden('Only company or recruiter accounts own job listings')
      }
      if (!status) status = 'all'
    }

    const result = await dbAdapter.getJobs({
      search: searchParams.get('search') || '',
      jobType: searchParams.get('jobType') || '',
      location: searchParams.get('location') || '',
      country: searchParams.get('country')?.trim().toUpperCase() || undefined,
      experienceMin: searchParams.get('experienceMin') || undefined,
      isRemote: searchParams.get('isRemote') || '',
      skills: searchParams.get('skills') || '',
      categories: (searchParams.get('category') || '').split(',').map((c) => c.trim()).filter(Boolean),
      corporateId: searchParams.get('corporateId')?.trim() || undefined,
      employerUserId,
      posterUserId,
      status,
      page: parseInt(searchParams.get('page') || '1'),
      limit: parseInt(searchParams.get('limit') || '10'),
    })

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 500 })
    }

    return NextResponse.json(result, { headers: NO_STORE })
  } catch (error) {
    console.error('Jobs fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch jobs. Please try again.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  // Compliance gates: approved company documents first, then verified
  // e-mail + phone (OTP) — both mandatory before a job can be published.
  const approvalGate = await companyApprovalGate(auth)
  if (approvalGate) return approvalGate
  if (auth.role === 'CORPORATE') {
    const contact = await getContactVerification(auth.userId)
    if (contact.missing.length > 0) {
      return NextResponse.json({
        error: `Verify your ${contact.missing.join(' and ')} by OTP before posting a job`,
        code: 'CONTACT_NOT_VERIFIED',
        missing: contact.missing,
      }, { status: 403 })
    }
  }

  let body: Record<string, unknown> | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })

  const fields = readJobFields(body)
  if ('response' in fields) return fields.response
  const data = fields.data
  if (!data.title || !data.description) {
    return NextResponse.json({ error: 'title and description are required' }, { status: 400 })
  }

  const company = await resolveCompanyForNewJob(auth, body.corporateId)
  if ('response' in company) return company.response

  const text = (key: string) => (typeof data[key] === 'string' ? (data[key] as string) : undefined)
  const number = (key: string) => (typeof data[key] === 'number' ? (data[key] as number) : undefined)

  try {
    const result = await dbAdapter.createJob({
      corporateId: company.corporateId,
      title: String(data.title),
      description: String(data.description),
      requirements: text('requirements'),
      responsibilities: text('responsibilities'),
      salaryMin: number('salaryMin'),
      salaryMax: number('salaryMax'),
      jobType: text('jobType'),
      experienceMin: number('experienceMin'),
      experienceMax: number('experienceMax'),
      location: text('location'),
      isRemote: data.isRemote === true,
      skills: text('skills'),
      benefits: text('benefits'),
      openings: number('openings'),
      closingDate: data.closingDate instanceof Date ? data.closingDate.toISOString() : undefined,
      postedById: auth.userId,
    })

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 503 })
    }

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('Job create error:', error)
    return NextResponse.json({ error: 'Failed to create job. Please try again.' }, { status: 500 })
  }
}

/**
 * DELETE /api/jobs?id=... — remove a job posting entirely (admin only).
 * Applications, saved-jobs and related rows cascade with the job record.
 */
export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const id = (request.nextUrl.searchParams.get('id') || '').trim()
  if (!id) {
    return NextResponse.json({ error: 'Job id is required' }, { status: 400 })
  }
  try {
    const existing = await db.job.findUnique({ where: { id }, select: { id: true, title: true } })
    if (!existing) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 })
    }
    await db.job.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[jobs] delete failed:', error)
    return NextResponse.json({ error: 'Could not delete the job - it may still have linked records' }, { status: 500 })
  }
}
