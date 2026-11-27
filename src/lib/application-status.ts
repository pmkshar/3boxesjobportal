/**
 * Application status rules shared by /api/applications and /api/applications/[id].
 *
 * Server-side only.
 */

import { NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'

/** Values of the Application.status column (see prisma/schema.prisma). */
export const APPLICATION_STATUSES = [
  'SCREENING',
  'SHORTLISTED',
  'INTERVIEW_SCHEDULED',
  'INTERVIEWED',
  'OFFERED',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
] as const

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

/** Normalises and validates a status sent by a client; null when it is not a known status. */
export function parseApplicationStatus(value: unknown): ApplicationStatus | null {
  const status = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return (APPLICATION_STATUSES as readonly string[]).includes(status) ? (status as ApplicationStatus) : null
}

/**
 * Moves an application to a new status. Callers must have checked that the signed-in user
 * is allowed to do this (HIRING_ROLES). The adapter writes the candidate's in-app alert and
 * queues the status-change email.
 */
export async function changeApplicationStatus(id: unknown, status: unknown): Promise<NextResponse> {
  const applicationId = typeof id === 'string' ? id.trim() : ''
  const nextStatus = parseApplicationStatus(status)

  if (!applicationId) {
    return NextResponse.json({ error: 'Application ID is required' }, { status: 400 })
  }
  if (!nextStatus) {
    return NextResponse.json(
      { error: `Invalid status. Must be one of: ${APPLICATION_STATUSES.join(', ')}` },
      { status: 400 }
    )
  }

  try {
    const result = await dbAdapter.updateApplication(applicationId, { status: nextStatus })
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 })
    }
    // Without a database the adapter answers with demo data; never report that as a real change.
    if (!result.application?.id) {
      return NextResponse.json(
        { error: 'Applications are temporarily unavailable. Please try again in a moment.' },
        { status: 503 }
      )
    }
    return NextResponse.json(result)
  } catch (error) {
    console.error('Application update error:', error)
    return NextResponse.json({ error: 'Failed to update application. Please try again.' }, { status: 500 })
  }
}
