/**
 * Application by id
 *
 *   PATCH | PUT /api/applications/{id} { status }
 *
 * Auth: Bearer access token of a hiring role (HIRING_ROLES).
 */

import { NextRequest } from 'next/server'
import { changeApplicationStatus } from '@/lib/application-status'
import { HIRING_ROLES, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

async function update(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof Response) return auth

  const { id } = await context.params
  let body: Record<string, unknown> | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  return changeApplicationStatus(id, body?.status)
}

export const PATCH = update
export const PUT = update
