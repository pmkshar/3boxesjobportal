/**
 * Notification Preferences API
 *
 *   GET /api/notifications/preferences           → { preferences }
 *   PUT /api/notifications/preferences           body: { preferences: { applicationUpdates: false, … } }
 *
 * Auth: Bearer access token — preferences always belong to the signed-in user.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { withColumn } from '@/lib/db-selfheal'
import { requireAuth } from '@/lib/auth-helpers'
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  PREFERENCE_KEYS,
  parseNotificationPreferences,
  type NotificationPreferences,
} from '@/lib/email/notification-dispatcher'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

function load(userId: string) {
  return withColumn('User', 'notificationPreferences', 'TEXT', () =>
    db.user.findUnique({ where: { id: userId }, select: { notificationPreferences: true } })
  )
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  try {
    const user = await load(auth.userId)
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404, headers: NO_STORE })
    return NextResponse.json(
      { preferences: parseNotificationPreferences(user.notificationPreferences) },
      { headers: NO_STORE }
    )
  } catch (error) {
    console.error('[api/notifications/preferences] GET failed:', error)
    return NextResponse.json({ error: 'Could not load notification preferences' }, { status: 503, headers: NO_STORE })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let body: { preferences?: unknown } | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  const preferences = body?.preferences
  if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
    return NextResponse.json({ error: 'preferences object is required' }, { status: 400 })
  }

  const patch: Partial<NotificationPreferences> = {}
  for (const [key, value] of Object.entries(preferences as Record<string, unknown>)) {
    if (!(PREFERENCE_KEYS as string[]).includes(key)) {
      return NextResponse.json({ error: `Unknown preference "${key}"`, validKeys: PREFERENCE_KEYS }, { status: 400 })
    }
    if (typeof value !== 'boolean') {
      return NextResponse.json({ error: `Preference "${key}" must be true or false` }, { status: 400 })
    }
    patch[key as keyof NotificationPreferences] = value
  }

  try {
    const updated = await withColumn('User', 'notificationPreferences', 'TEXT', async () => {
      const user = await db.user.findUnique({ where: { id: auth.userId }, select: { notificationPreferences: true } })
      if (!user) return null
      const merged: NotificationPreferences = { ...DEFAULT_NOTIFICATION_PREFERENCES, ...parseNotificationPreferences(user.notificationPreferences), ...patch }
      await db.user.update({ where: { id: auth.userId }, data: { notificationPreferences: JSON.stringify(merged) } })
      return merged
    })
    if (!updated) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    return NextResponse.json({ preferences: updated }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/notifications/preferences] PUT failed:', error)
    return NextResponse.json({ error: 'Could not save notification preferences' }, { status: 503 })
  }
}
