/**
 * Software Feedback API — the post-login "How is your experience?" popup.
 *
 *   GET  /api/feedback           the signed-in user's answer status (drives the popup: shown
 *                                only while no answer is recorded)
 *   POST /api/feedback           { liked: boolean, comment?: string } — upserts their answer;
 *                                a "No" answer is expected to carry a comment
 *
 * One row per user: answering again updates the existing answer. Auth: Bearer access token;
 * every query is scoped to the token's user.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { withSoftwareFeedbackTable } from '@/lib/db-selfheal'
import { requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const feedback = await withSoftwareFeedbackTable(() =>
      db.softwareFeedback.findUnique({ where: { userId: auth.userId } }),
    )
    return NextResponse.json(
      {
        given: !!feedback,
        feedback: feedback
          ? { liked: feedback.liked, comment: feedback.comment, updatedAt: feedback.updatedAt }
          : null,
      },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error('[api/feedback] Database error:', error)
    // The popup simply stays hidden when status cannot be read — better silent than nagging.
    return NextResponse.json({ given: false, feedback: null, error: 'Feedback is temporarily unavailable.' }, { status: 503, headers: NO_STORE })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let body: { liked?: unknown; comment?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400, headers: NO_STORE })
  }

  if (typeof body.liked !== 'boolean') {
    return NextResponse.json({ error: 'Please choose Yes or No.' }, { status: 400, headers: NO_STORE })
  }

  const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 2000) : ''

  try {
    const saved = await withSoftwareFeedbackTable(() =>
      db.softwareFeedback.upsert({
        where: { userId: auth.userId },
        create: { userId: auth.userId, liked: body.liked as boolean, comment: comment || null },
        update: { liked: body.liked as boolean, comment: comment || null },
      }),
    )
    return NextResponse.json(
      { saved: true, feedback: { liked: saved.liked, comment: saved.comment, updatedAt: saved.updatedAt } },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error('[api/feedback] Save failed:', error)
    return NextResponse.json({ error: 'Could not save your feedback. Please try again.' }, { status: 500, headers: NO_STORE })
  }
}
