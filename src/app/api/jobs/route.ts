/**
 * Jobs API
 *
 *   GET  /api/jobs?search=&jobType=&location=&page=&limit=   public job search
 *   POST /api/jobs { title, description, … }                 publish a job (HIRING_ROLES)
 *
 * Posting needs a signed-in hiring user. An employer can only post for its own company
 * profile (taken from the token, never trusted from the body).
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { HIRING_ROLES, requireAuth } from '@/lib/auth-helpers'
import { readJobFields, resolveCompanyForNewJob } from '@/lib/job-input'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const result = await dbAdapter.getJobs({
      search: searchParams.get('search') || '',
      jobType: searchParams.get('jobType') || '',
      location: searchParams.get('location') || '',
      experienceMin: searchParams.get('experienceMin') || undefined,
      isRemote: searchParams.get('isRemote') || '',
      skills: searchParams.get('skills') || '',
      page: parseInt(searchParams.get('page') || '1'),
      limit: parseInt(searchParams.get('limit') || '10'),
    })

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 500 })
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('Jobs fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch jobs. Please try again.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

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
