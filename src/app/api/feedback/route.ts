/**
 * Software Feedback API — the post-login "How is your experience?" popup and the first-login check-in.
 *
 *   GET  /api/feedback           the signed-in user's answer status (drives the popup: shown
 *                                only while no answer is recorded)
 *   POST /api/feedback           { liked: boolean, comment?: string, source?: 'first-login' | 'popup' }
 *                                — upserts their answer; a "No" answer is expected to carry a
 *                                comment
 *
 * One row per user: answering again updates the existing answer. Auth: Bearer access token;
 * every query is scoped to the token's user.
 *
 * When the answer reports a problem (a "No", or any written comment) the administrator is
 * e-mailed as well, so issues reach the support mailbox instead of waiting to be read in
 * Admin → Software Feedback.
 */

import { after } from 'next/server'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { withSoftwareFeedbackTable } from '@/lib/db-selfheal'
import { requireAuth } from '@/lib/auth-helpers'
import { auditIpFromRequest } from '@/lib/audit'
import { formatIst, sendAdminAlert } from '@/lib/email/admin-alerts'
import { getRoleLabel } from '@/lib/routes'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

type FeedbackSource = 'first-login' | 'popup'

/** At most one feedback e-mail per user per ten minutes. */
const FEEDBACK_MAIL_INTERVAL_MS = 10 * 60 * 1000
const feedbackMailSentAt = new Map<string, number>()

/** E-mails the support mailbox about a feedback answer that reports a problem. Never throws. */
function notifyAdminOfFeedback(params: { userId: string; liked: boolean; comment: string; source: FeedbackSource; request: Request }): void {
  const lastSent = feedbackMailSentAt.get(params.userId) || 0
  if (Date.now() - lastSent < FEEDBACK_MAIL_INTERVAL_MS) return
  feedbackMailSentAt.set(params.userId, Date.now())

  // Copied off the request now — the request itself is gone once the response has been sent.
  const ip = auditIpFromRequest(params.request)
  const userAgent = params.request.headers.get('user-agent')

  const work = () => (async () => {
    const user = await db.user.findUnique({
      where: { id: params.userId },
      select: { name: true, email: true, role: true },
    })
    if (!user) return

    const firstLogin = params.source === 'first-login'
    await sendAdminAlert({
      subject: params.liked ? `Portal feedback from ${user.name}` : `Portal issue reported by ${user.name}`,
      heading: params.liked ? 'A user left feedback with a comment' : 'A user is facing a problem with the portal',
      intro: firstLogin
        ? `${user.name} signed in for the first time and ${params.liked ? 'left a comment' : 'said that something is not working'}.`
        : `${user.name} answered “How is your experience using the software?” with ${params.liked ? '“Yes, it’s good” and added a comment' : '“No, needs work”'}.`,
      rows: [
        { label: 'Name', value: user.name },
        { label: 'E-mail', value: user.email },
        { label: 'Account type', value: getRoleLabel(user.role) },
        { label: 'Asked at', value: formatIst() },
        { label: 'Where', value: firstLogin ? 'First-login check-in' : '“How is your experience?” popup' },
        { label: 'Their answer', value: params.liked ? 'Yes, it is good' : 'No, it needs work' },
        ...(ip ? [{ label: 'IP address', value: ip }] : []),
        ...(userAgent ? [{ label: 'Browser', value: userAgent.slice(0, 200) }] : []),
      ],
      quote: params.comment ? { title: 'What they wrote', body: params.comment } : undefined,
      note: 'Every answer is also stored in Admin → Software Feedback.',
      link: { label: 'Open Software Feedback', path: '/feedback' },
    })
  })().catch((error) => console.error('[api/feedback] Admin alert failed:', error))

  try {
    after(work)
  } catch {
    void work()
  }
}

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

  let body: { liked?: unknown; comment?: unknown; source?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400, headers: NO_STORE })
  }

  if (typeof body.liked !== 'boolean') {
    return NextResponse.json({ error: 'Please choose Yes or No.' }, { status: 400, headers: NO_STORE })
  }

  const source: FeedbackSource = body.source === 'first-login' ? 'first-login' : 'popup'
  const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 2000) : ''

  try {
    const saved = await withSoftwareFeedbackTable(() =>
      db.softwareFeedback.upsert({
        where: { userId: auth.userId },
        create: { userId: auth.userId, liked: body.liked as boolean, comment: comment || null },
        update: { liked: body.liked as boolean, comment: comment || null },
      }),
    )

    // A reported problem — a "No", or any written comment — goes to the support mailbox.
    if (!saved.liked || saved.comment) {
      notifyAdminOfFeedback({ userId: auth.userId, liked: saved.liked, comment: saved.comment || '', source, request })
    }
    return NextResponse.json(
      { saved: true, feedback: { liked: saved.liked, comment: saved.comment, updatedAt: saved.updatedAt } },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error('[api/feedback] Save failed:', error)
    return NextResponse.json({ error: 'Could not save your feedback. Please try again.' }, { status: 500, headers: NO_STORE })
  }
}
