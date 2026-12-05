/**
 * Saved jobs — backs the mobile app's Saved Jobs screen (and any web client).
 *
 *   GET    /api/saved-jobs          list the signed-in user's saved jobs
 *   POST   /api/saved-jobs { jobId }   save a job
 *   DELETE /api/saved-jobs { jobId }   remove a saved job
 *
 * Auth: any signed-in role.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'
import { dbAdapter } from '@/lib/db-adapter'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    const jobs = await dbAdapter.getSavedJobs(auth.userId)
    return NextResponse.json({ jobs }, { headers: NO_STORE })
  } catch {
    return NextResponse.json({ error: 'Could not load saved jobs.' }, { status: 500, headers: NO_STORE })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const body = await request.json().catch(() => ({}))
  const jobId = typeof body?.jobId === 'string' ? body.jobId : ''
  if (!jobId) return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
  const result = await dbAdapter.saveJob(auth.userId, jobId)
  if ('error' in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }
  return NextResponse.json(result, { headers: NO_STORE })
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const body = await request.json().catch(() => ({}))
  const jobId = typeof body?.jobId === 'string' ? body.jobId : ''
  if (!jobId) return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
  const result = await dbAdapter.unsaveJob(auth.userId, jobId)
  if ('error' in result && result.error) {
    return NextResponse.json({ error: result.error }, { status: result.status || 400 })
  }
  return NextResponse.json(result, { headers: NO_STORE })
}
