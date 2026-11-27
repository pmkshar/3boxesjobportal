/**
 * Announcement API (administrators) — sends a message to a whole user group.
 *
 *   POST /api/notifications/announce
 *   { title, message, link?, type?, audience: 'all' | 'candidates' | 'employers' | 'recruiters', sendEmail? }
 *
 * The in-app notification is created for every active user of the audience in one query and is
 * returned with the response. Emails are sent after the response (capped at EMAIL_CAP recipients)
 * to users who have not switched announcements off.
 *
 * Auth: SUPER_ADMIN or ADMIN.
 */

import { NextRequest, NextResponse } from 'next/server'
import { after } from 'next/server'
import type { UserRole } from '@prisma/client'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { withColumn, withNotificationTable } from '@/lib/db-selfheal'
import { parseNotificationPreferences } from '@/lib/email/notification-dispatcher'
import { isEmailConfigured, sendEmail } from '@/lib/email/sender'
import { announcement } from '@/lib/email/templates'
import { getSettings } from '@/lib/settings'
import { getSiteUrl } from '@/lib/site'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const AUDIENCES: Record<string, UserRole[] | null> = {
  all: null,
  candidates: ['JOB_SEEKER'],
  employers: ['CORPORATE'],
  recruiters: ['RECRUITER'],
}
const TYPES = ['info', 'success', 'warning', 'error']
const EMAIL_CAP = 200

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown> | null = null
  try {
    body = await request.json()
  } catch {
    body = null
  }
  const title = String(body?.title ?? '').trim()
  const message = String(body?.message ?? '').trim()
  const link = String(body?.link ?? '').trim()
  const type = String(body?.type ?? 'info')
  const audience = String(body?.audience ?? 'all')
  const alsoEmail = body?.sendEmail === true

  if (title.length < 3 || title.length > 120) {
    return NextResponse.json({ error: 'Title must be between 3 and 120 characters' }, { status: 400 })
  }
  if (message.length < 3 || message.length > 2000) {
    return NextResponse.json({ error: 'Message must be between 3 and 2000 characters' }, { status: 400 })
  }
  if (!(audience in AUDIENCES)) {
    return NextResponse.json({ error: `audience must be one of: ${Object.keys(AUDIENCES).join(', ')}` }, { status: 400 })
  }
  if (!TYPES.includes(type)) {
    return NextResponse.json({ error: `type must be one of: ${TYPES.join(', ')}` }, { status: 400 })
  }
  if (link) {
    // Only pages of this site may be linked (no open redirects to other domains).
    const isRelative = link.startsWith('/') && !link.startsWith('//') && !link.startsWith('/\\')
    let isOwnSite = false
    try {
      isOwnSite = new URL(link).origin === getSiteUrl()
    } catch {
      isOwnSite = false
    }
    if (!isRelative && !isOwnSite) {
      return NextResponse.json({ error: 'Link must be a page of this site, e.g. /find-jobs' }, { status: 400 })
    }
  }

  try {
    const roles = AUDIENCES[audience]
    // notificationPreferences may not exist yet on an older database — created on first use.
    const recipients = await withColumn('User', 'notificationPreferences', 'TEXT', () =>
      db.user.findMany({
        where: { isActive: true, ...(roles ? { role: { in: roles } } : {}) },
        select: { id: true, email: true, name: true, role: true, emailVerified: true, notificationPreferences: true },
      })
    )
    if (recipients.length === 0) {
      return NextResponse.json({ error: 'There are no active users in this audience' }, { status: 400 })
    }

    const created = await withNotificationTable(() =>
      db.notification.createMany({
        data: recipients.map((r) => ({ userId: r.id, title, message, type, link: link || null })),
      })
    )

    let emailsQueued = 0
    let emailConfigured = false
    if (alsoEmail) {
      emailConfigured = await isEmailConfigured()
      if (emailConfigured) {
        const settings = await getSettings()
        const eligible = recipients
          .filter((r) => {
            if (!r.email) return false
            if (settings.emailRequireVerified && !r.emailVerified) return false
            const prefs = parseNotificationPreferences(r.notificationPreferences)
            return prefs.emailNotifications && prefs.announcements
          })
          .slice(0, EMAIL_CAP)
        emailsQueued = eligible.length
        const subject = `3 Boxes Jobs: ${title}`
        const absoluteLink = link ? (link.startsWith('/') ? `${getSiteUrl()}${link}` : link) : undefined
        after(async () => {
          for (const recipient of eligible) {
            const portal = recipient.role === 'CORPORATE' ? 'employer' : recipient.role === 'RECRUITER' ? 'recruiter' : 'candidate'
            const html = announcement({ name: recipient.name, title, message, link: absoluteLink, linkLabel: 'Open', portal }).html
            const result = await sendEmail({ to: recipient.email, subject, html })
            if (result.notConfigured) break
            await new Promise((resolve) => setTimeout(resolve, 150))
          }
        })
      }
    }

    return NextResponse.json({
      success: true,
      audience,
      recipients: recipients.length,
      created: created.count,
      emailsQueued,
      emailConfigured,
      emailCap: EMAIL_CAP,
    })
  } catch (error) {
    console.error('[api/notifications/announce] Failed:', error)
    return NextResponse.json({ error: 'The announcement could not be sent' }, { status: 503 })
  }
}
