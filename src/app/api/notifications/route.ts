import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'

export async function GET(request: NextRequest) {
  try {
    const userId = request.nextUrl.searchParams.get('userId')
    if (!userId) return NextResponse.json({ error: 'User ID required' }, { status: 400 })

    const result = await dbAdapter.getNotifications(userId)
    return NextResponse.json(result)
  } catch (error) {
    console.error('Notifications fetch error:', error)
    return NextResponse.json({ notifications: [], unreadCount: 0 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { notificationId, markAllRead, userId } = await request.json()

    const result = await dbAdapter.markNotificationRead(notificationId, markAllRead, userId)
    return NextResponse.json(result)
  } catch (error) {
    console.error('Notification update error:', error)
    return NextResponse.json({ error: 'Failed to update notifications' }, { status: 500 })
  }
}
