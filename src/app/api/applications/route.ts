import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'

export async function GET(request: NextRequest) {
  try {
    const userId = request.nextUrl.searchParams.get('userId')
    const jobId = request.nextUrl.searchParams.get('jobId')

    if (!userId && !jobId) {
      return NextResponse.json({ error: 'User ID or Job ID required' }, { status: 400 })
    }

    const result = await dbAdapter.getApplications(userId || undefined, jobId || undefined)
    return NextResponse.json(result)
  } catch (error) {
    console.error('Applications fetch error:', error)
    return NextResponse.json({ applications: [], error: 'Failed to fetch applications' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const { jobId, userId, resumeId, coverLetter } = await request.json()

    if (!jobId || !userId) {
      return NextResponse.json({ error: 'Job ID and User ID are required' }, { status: 400 })
    }

    const result = await dbAdapter.createApplication({ jobId, userId, resumeId, coverLetter })

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 409 })
    }

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('Application create error:', error)
    return NextResponse.json({ error: 'Failed to submit application. Please try again.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { id, status } = await request.json()
    if (!id || !status) return NextResponse.json({ error: 'Application ID and status are required' }, { status: 400 })

    const result = await dbAdapter.updateApplication(id, { status })
    return NextResponse.json(result)
  } catch (error) {
    console.error('Application update error:', error)
    return NextResponse.json({ error: 'Failed to update application. Please try again.' }, { status: 500 })
  }
}
