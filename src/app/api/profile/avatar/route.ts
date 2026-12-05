/**
 * Profile photo (avatar) update.
 *
 *   POST /api/profile/avatar   { dataUrl: "data:image/jpeg;base64,..." }
 *
 * The mobile app picks a photo, downsizes it on-device (≤ 512 px, JPEG),
 * and sends it as a small data URI which is stored on the user record —
 * serverless-safe (no filesystem writes). Auth required. Body ≤ 400 KB.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const MAX_DATA_URL_CHARS = 400_000 // ≈ 300 KB binary
const ALLOWED = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl.trim() : ''

  if (!dataUrl) {
    return NextResponse.json({ error: 'The photo data is missing' }, { status: 400, headers: NO_STORE })
  }
  if (!ALLOWED.test(dataUrl)) {
    return NextResponse.json({ error: 'Only PNG, JPEG or WebP photos are supported' }, { status: 415, headers: NO_STORE })
  }
  if (dataUrl.length > MAX_DATA_URL_CHARS) {
    return NextResponse.json({ error: 'The photo is too large — pick a smaller image' }, { status: 413, headers: NO_STORE })
  }

  try {
    const user = await db.user.update({
      where: { id: auth.userId },
      data: { avatar: dataUrl },
      select: { id: true, avatar: true },
    })
    return NextResponse.json({ ok: true, avatar: user.avatar }, { headers: NO_STORE })
  } catch (error) {
    console.error('[profile/avatar] Failed:', error)
    return NextResponse.json({ error: 'Could not save the photo — try again' }, { status: 500, headers: NO_STORE })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  try {
    await db.user.update({ where: { id: auth.userId }, data: { avatar: null } })
    return NextResponse.json({ ok: true }, { headers: NO_STORE })
  } catch {
    return NextResponse.json({ error: 'Could not remove the photo' }, { status: 500, headers: NO_STORE })
  }
}
