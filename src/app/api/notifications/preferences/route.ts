import { NextRequest, NextResponse } from 'next/server'

/**
 * Notification Preferences API
 *
 * GET  /api/notifications/preferences?userId=xxx — Get user's notification preferences
 * PUT  /api/notifications/preferences — Update user's notification preferences
 */

export const dynamic = 'force-dynamic'

import { db } from '@/lib/db'
import {
  parseNotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from '@/lib/email/notification-dispatcher'

export async function GET(request: NextRequest) {
  try {
    const userId = request.nextUrl.searchParams.get('userId')
    if (!userId) {
      return NextResponse.json({ error: 'userId query parameter required' }, { status: 400 })
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: { notificationPreferences: true },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const prefs = parseNotificationPreferences(user.notificationPreferences)
    return NextResponse.json({ preferences: prefs })
  } catch (error) {
    console.error('Notification preferences GET error:', error)
    return NextResponse.json({ error: 'Failed to fetch notification preferences' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json()
    const { userId, preferences } = body as {
      userId: string
      preferences: Partial<NotificationPreferences>
    }

    if (!userId) {
      return NextResponse.json({ error: 'userId is required' }, { status: 400 })
    }

    if (!preferences || typeof preferences !== 'object') {
      return NextResponse.json({ error: 'preferences object is required' }, { status: 400 })
    }

    // Validate preference keys
    const validKeys = Object.keys(DEFAULT_NOTIFICATION_PREFERENCES) as Array<keyof NotificationPreferences>
    const invalidKeys = Object.keys(preferences).filter(k => !validKeys.includes(k as keyof NotificationPreferences))
    if (invalidKeys.length > 0) {
      return NextResponse.json({
        error: `Invalid preference keys: ${invalidKeys.join(', ')}`,
        validKeys,
      }, { status: 400 })
    }

    // Validate preference values (all must be boolean)
    for (const [key, value] of Object.entries(preferences)) {
      if (typeof value !== 'boolean') {
        return NextResponse.json({
          error: `Preference "${key}" must be a boolean, got ${typeof value}`,
        }, { status: 400 })
      }
    }

    // Get current preferences and merge
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { notificationPreferences: true },
    })

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const currentPrefs = parseNotificationPreferences(user.notificationPreferences)
    const updatedPrefs: NotificationPreferences = { ...currentPrefs, ...preferences }

    // Save back as JSON string
    await db.user.update({
      where: { id: userId },
      data: { notificationPreferences: JSON.stringify(updatedPrefs) },
    })

    return NextResponse.json({ preferences: updatedPrefs })
  } catch (error) {
    console.error('Notification preferences PUT error:', error)
    return NextResponse.json({ error: 'Failed to update notification preferences' }, { status: 500 })
  }
}
