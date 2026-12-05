/**
 * Enquiries from the public Contact page.
 *
 *   POST /api/enquiries   { name, email, phone?, subject?, message }  — public
 *   GET  /api/enquiries   (admin) — list newest first
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const name = clean(body?.name, 120)
  const email = clean(body?.email, 160)
  const phone = clean(body?.phone, 40) || null
  const subject = clean(body?.subject, 160) || null
  const message = clean(body?.message, 4000)

  if (!name || !message) {
    return NextResponse.json({ error: 'Please tell us your name and your message' }, { status: 400, headers: NO_STORE })
  }
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid e-mail address so we can reply' }, { status: 400, headers: NO_STORE })
  }

  try {
    const enquiry = await db.enquiry.create({ data: { name, email, phone, subject, message } })
    return NextResponse.json({ ok: true, id: enquiry.id }, { status: 201, headers: NO_STORE })
  } catch (error) {
    console.error('[enquiries] create failed:', error)
    return NextResponse.json({ error: 'Could not send your enquiry — try again in a moment' }, { status: 500, headers: NO_STORE })
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  try {
    const enquiries = await db.enquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })
    return NextResponse.json({ enquiries }, { headers: NO_STORE })
  } catch {
    return NextResponse.json({ enquiries: [] }, { status: 500, headers: NO_STORE })
  }
}
