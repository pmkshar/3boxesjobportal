/**
 * Admin Software Feedback API
 *
 *   GET /api/admin/feedback    every recorded answer (likes and improvement comments) with
 *                              user name, role and dates, plus summary counters for the
 *                              Software Feedback section of the admin application.
 *
 * Auth: Bearer access token, administrators only.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { withSoftwareFeedbackTable } from '@/lib/db-selfheal'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  if (!(ADMIN_ROLES as readonly string[]).includes(auth.role)) {
    return forbidden('Only administrators can read software feedback')
  }

  try {
    const rows = await withSoftwareFeedbackTable(() =>
      db.softwareFeedback.findMany({
        include: { user: { select: { id: true, name: true, email: true, role: true } } },
        orderBy: { updatedAt: 'desc' },
        take: 500,
      }),
    )

    const feedback = rows.map((row) => ({
      id: row.id,
      user: row.user
        ? { id: row.user.id, name: row.user.name, email: row.user.email, role: row.user.role }
        : null,
      liked: row.liked,
      comment: row.comment,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }))

    const liked = feedback.filter((row) => row.liked).length
    return NextResponse.json(
      {
        summary: {
          total: feedback.length,
          liked,
          needsImprovement: feedback.length - liked,
          withComment: feedback.filter((row) => row.comment && row.comment.trim()).length,
        },
        feedback,
      },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error('[api/admin/feedback] Database error:', error)
    return NextResponse.json({ error: 'Feedback is temporarily unavailable. Please try again in a moment.' }, { status: 503, headers: NO_STORE })
  }
}
