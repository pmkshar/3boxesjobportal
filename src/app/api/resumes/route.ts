import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'

export async function GET(request: NextRequest) {
  try {
    const userId = request.nextUrl.searchParams.get('userId')
    if (!userId) return NextResponse.json({ error: 'User ID required' }, { status: 400 })

    const result = await dbAdapter.getResumes(userId)
    return NextResponse.json(result)
  } catch (error) {
    console.error('Resumes fetch error:', error)
    return NextResponse.json({ resumes: [], error: 'Failed to fetch resumes' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { userId, title } = body
    if (!userId || !title) return NextResponse.json({ error: 'User ID and title are required' }, { status: 400 })

    const result = await dbAdapter.createResume(body)

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 500 })
    }

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('Resume create error:', error)
    return NextResponse.json({ error: 'Failed to create resume. Please try again.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { id } = body
    if (!id) return NextResponse.json({ error: 'Resume ID required' }, { status: 400 })

    const result = await dbAdapter.updateResume(id, body)
    return NextResponse.json(result)
  } catch (error) {
    console.error('Resume update error:', error)
    return NextResponse.json({ error: 'Failed to update resume. Please try again.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAuth(request)
    if (auth instanceof NextResponse) return auth
    const body = await request.json().catch(() => ({}))
    const id = typeof body?.id === 'string' ? body.id : ''
    if (!id) return NextResponse.json({ error: 'Resume ID required' }, { status: 400 })

    const resume = await db.resume.findUnique({ where: { id } })
    if (!resume || resume.userId !== auth.userId) {
      return NextResponse.json({ error: 'Resume not found' }, { status: 404 })
    }
    await db.resume.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Resume delete error:', error)
    return NextResponse.json({ error: 'Failed to delete resume' }, { status: 500 })
  }
}
