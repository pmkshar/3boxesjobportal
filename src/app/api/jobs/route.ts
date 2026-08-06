import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'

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
  try {
    const body = await request.json()
    const { corporateId, title, description } = body

    if (!corporateId || !title || !description) {
      return NextResponse.json({ error: 'Corporate ID, title, and description are required' }, { status: 400 })
    }

    const result = await dbAdapter.createJob({
      corporateId,
      title,
      description,
      requirements: body.requirements,
      responsibilities: body.responsibilities,
      salaryMin: body.salaryMin,
      salaryMax: body.salaryMax,
      jobType: body.jobType,
      experienceMin: body.experienceMin,
      experienceMax: body.experienceMax,
      location: body.location,
      isRemote: body.isRemote,
      skills: body.skills,
      benefits: body.benefits,
      openings: body.openings,
      closingDate: body.closingDate,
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
