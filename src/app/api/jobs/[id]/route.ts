/**
 * Job by id
 *
 *   GET                      /api/jobs/{id}              public job details
 *   PUT | PATCH | DELETE     /api/jobs/{id}              change / remove a job (HIRING_ROLES)
 *
 * An employer can only change or delete jobs of its own company. Updates accept the job
 * fields only — never the owner, the id or AI fields.
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { HIRING_ROLES, requireAuth } from '@/lib/auth-helpers'
import { canManageJob, readJobFields } from '@/lib/job-input'

export const dynamic = 'force-dynamic'

async function readBody(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json()
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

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

async function update(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  const { id } = await context.params
  const access = await canManageJob(auth, id)
  if (!access.ok) return access.response

  const body = await readBody(request)
  if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  const fields = readJobFields(body)
  if ('response' in fields) return fields.response
  if (Object.keys(fields.data).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }

  try {
    const result = await dbAdapter.updateJob(id, fields.data)
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 503 })
    }
    return NextResponse.json(result)
  } catch (error) {
    console.error('Job update error:', error)
    return NextResponse.json({ error: 'Failed to update job. Please try again.' }, { status: 500 })
  }
}

export const PUT = update
export const PATCH = update

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  const { id } = await params
  const access = await canManageJob(auth, id)
  if (!access.ok) return access.response

  try {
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
