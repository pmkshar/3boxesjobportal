import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const result = await dbAdapter.getJobById(id)

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 404 })
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('Job fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch job details. Please try again.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const body = await request.json()

    const result = await dbAdapter.updateJob(id, body)

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 503 })
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('Job update error:', error)
    return NextResponse.json({ error: 'Failed to update job. Please try again.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    const result = await dbAdapter.deleteJob(id)

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 503 })
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('Job delete error:', error)
    return NextResponse.json({ error: 'Failed to delete job. Please try again.' }, { status: 500 })
  }
}
