/**
 * Interview by id
 *
 *   GET          /api/interviews/{id}                     details (own interview, or hiring roles)
 *   PUT | PATCH  /api/interviews/{id} { status, feedback, rating, … }   change (HIRING_ROLES)
 *
 * Auth: Bearer access token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { HIRING_ROLES, forbidden, isHiringRole, requireAuth } from '@/lib/auth-helpers'
import { notFound, updateInterview } from '@/lib/interview-actions'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const { id } = await context.params
  try {
    const interview = await db.interview.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true, avatar: true, phone: true } },
        application: {
          include: {
            job: {
              select: {
                id: true,
                title: true,
                location: true,
                jobType: true,
                corporate: { select: { id: true, companyName: true, companyLogo: true } },
              },
            },
            resume: { select: { id: true, title: true, summary: true, skills: true } },
          },
        },
      },
    })
    if (!interview) return notFound('Interview not found')
    if (!isHiringRole(auth.role) && interview.userId !== auth.userId) {
      return forbidden('You can only view your own interviews')
    }

    const interviewer = interview.interviewerId
      ? await db.user.findUnique({
          where: { id: interview.interviewerId },
          select: { id: true, name: true, email: true, avatar: true },
        })
      : null

    return NextResponse.json({ interview, interviewer })
  } catch (error) {
    console.error('[api/interviews/[id]] Database error:', error)
    return NextResponse.json({ error: 'Interview details are temporarily unavailable' }, { status: 503 })
  }
}

async function change(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, HIRING_ROLES)
  if (auth instanceof NextResponse) return auth

  const { id } = await context.params
  let body: Record<string, unknown> | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  if (!body) return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  return updateInterview(auth, id, body)
}

export const PUT = change
export const PATCH = change
