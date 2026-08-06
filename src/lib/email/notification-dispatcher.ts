/**
 * Notification Dispatcher — 3 Boxes Jobs
 *
 * Unified dispatcher that creates in-app (Prisma Notification) AND
 * email notifications. Checks user notification preferences before
 * sending emails. Supports queue-based bulk dispatching.
 */

import { db } from '@/lib/db'
import { sendTemplateEmail, sendEmail, isResendConfigured } from './sender'
import type { TemplateName } from './templates'

// ─── Notification Preferences ─────────────────────────────────────

export interface NotificationPreferences {
  applicationUpdates: boolean
  interviewReminders: boolean
  jobAlerts: boolean
  marketing: boolean
  weeklyDigest: boolean
  emailNotifications: boolean
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  applicationUpdates: true,
  interviewReminders: true,
  jobAlerts: true,
  marketing: true,
  weeklyDigest: true,
  emailNotifications: true,
}

/**
 * Parse user's notification preferences from the JSON string field.
 * Returns defaults if not set.
 */
export function parseNotificationPreferences(prefsJson: string | null | undefined): NotificationPreferences {
  if (!prefsJson) return { ...DEFAULT_NOTIFICATION_PREFERENCES }
  try {
    const parsed = JSON.parse(prefsJson)
    return {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      ...parsed,
    }
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES }
  }
}

/**
 * Map template names to preference categories.
 */
function getPreferenceCategory(templateName?: TemplateName): keyof NotificationPreferences | null {
  if (!templateName) return null

  const mapping: Record<TemplateName, keyof NotificationPreferences> = {
    applicationReceived: 'applicationUpdates',
    applicationStatusUpdate: 'applicationUpdates',
    interviewScheduled: 'interviewReminders',
    interviewReminder: 'interviewReminders',
    offerLetter: 'applicationUpdates',
    jobAlert: 'jobAlerts',
    welcomeCandidate: 'marketing',
    welcomeRecruiter: 'marketing',
    welcomeCompany: 'marketing',
    passwordReset: 'emailNotifications', // always send security emails
    emailVerification: 'emailNotifications', // always send security emails
    referralInvite: 'marketing',
  }

  return mapping[templateName]
}

/**
 * Check if a user should receive an email for a given template.
 * Security emails (password reset, verification) are always allowed.
 */
function shouldSendEmail(
  prefs: NotificationPreferences,
  templateName?: TemplateName
): boolean {
  // Security emails are always sent
  if (templateName === 'passwordReset' || templateName === 'emailVerification') {
    return true
  }

  // If user has disabled all email notifications
  if (!prefs.emailNotifications) return false

  // If no template, just check the global email flag
  if (!templateName) return prefs.emailNotifications

  // Check the specific category
  const category = getPreferenceCategory(templateName)
  if (!category) return prefs.emailNotifications

  return prefs[category]
}

// ─── Dispatch Types ───────────────────────────────────────────────

export interface DispatchNotificationInput {
  userId: string
  type: string // info, success, warning, error
  title: string
  message: string
  link?: string
  emailTemplate?: TemplateName
  emailData?: Record<string, unknown>
  sendInApp?: boolean // default true
  sendEmail?: boolean // default true (if template provided)
}

export interface DispatchResult {
  notificationId?: string
  emailSent: boolean
  emailError?: string
}

// ─── Single Notification Dispatch ─────────────────────────────────

/**
 * Dispatch a notification: creates in-app notification AND sends email
 * if the user's preferences allow it.
 */
export async function dispatchNotification(input: DispatchNotificationInput): Promise<DispatchResult> {
  const result: DispatchResult = { emailSent: false }

  // ─── In-App Notification ──────────────────────────────────────
  if (input.sendInApp !== false) {
    try {
      const notification = await db.notification.create({
        data: {
          userId: input.userId,
          title: input.title,
          message: input.message,
          type: input.type,
          link: input.link || null,
          isRead: false,
        },
      })
      result.notificationId = notification.id
    } catch (err) {
      console.error('[dispatcher] Failed to create in-app notification:', err)
      // Continue — email can still be sent even if in-app fails
    }
  }

  // ─── Email Notification ──────────────────────────────────────
  if (input.sendEmail !== false && input.emailTemplate) {
    try {
      // Check if Resend is configured
      if (!isResendConfigured()) {
        console.warn('[dispatcher] RESEND_API_KEY not configured, skipping email')
        return result
      }

      // Get user email and preferences
      const user = await db.user.findUnique({
        where: { id: input.userId },
        select: { email: true, emailVerified: true, notificationPreferences: true },
      })

      if (!user || !user.emailVerified) {
        console.warn(`[dispatcher] User ${input.userId} not found or email not verified, skipping email`)
        return result
      }

      const prefs = parseNotificationPreferences(user.notificationPreferences)

      if (!shouldSendEmail(prefs, input.emailTemplate)) {
        console.log(`[dispatcher] User ${input.userId} has disabled "${input.emailTemplate}" emails, skipping`)
        return result
      }

      // Send the template email
      const emailResult = await sendTemplateEmail({
        to: user.email,
        templateName: input.emailTemplate,
        data: input.emailData || {},
      })

      result.emailSent = emailResult.success
      if (!emailResult.success) {
        result.emailError = emailResult.error
      }
    } catch (err) {
      console.error('[dispatcher] Failed to send email notification:', err)
      result.emailError = err instanceof Error ? err.message : String(err)
    }
  }

  return result
}

// ─── Bulk Notification Queue ──────────────────────────────────────

export interface BulkDispatchInput {
  userIds: string[]
  type: string
  title: string
  message: string
  link?: string
  emailTemplate?: TemplateName
  emailData?: Record<string, unknown> | ((userId: string) => Record<string, unknown>)
  sendInApp?: boolean
  sendEmail?: boolean
}

export interface BulkDispatchResult {
  total: number
  inAppCreated: number
  emailsSent: number
  emailsSkipped: number
  emailsFailed: number
  errors: Array<{ userId: string; error: string }>
  durationMs: number
}

/**
 * Dispatch bulk notifications with rate limiting.
 * Processes notifications sequentially to avoid overwhelming the database
 * and email API.
 */
export async function dispatchBulkNotifications(input: BulkDispatchInput): Promise<BulkDispatchResult> {
  const startTime = Date.now()
  const result: BulkDispatchResult = {
    total: input.userIds.length,
    inAppCreated: 0,
    emailsSent: 0,
    emailsSkipped: 0,
    emailsFailed: 0,
    errors: [],
    durationMs: 0,
  }

  // Process in batches of 10 to avoid memory/DB pressure
  const BATCH_SIZE = 10
  for (let i = 0; i < input.userIds.length; i += BATCH_SIZE) {
    const batch = input.userIds.slice(i, i + BATCH_SIZE)

    const batchResults = await Promise.allSettled(
      batch.map(async (userId) => {
        const emailData = typeof input.emailData === 'function'
          ? input.emailData(userId)
          : input.emailData

        return dispatchNotification({
          userId,
          type: input.type,
          title: input.title,
          message: input.message,
          link: input.link,
          emailTemplate: input.emailTemplate,
          emailData,
          sendInApp: input.sendInApp,
          sendEmail: input.sendEmail,
        })
      })
    )

    for (let j = 0; j < batchResults.length; j++) {
      const batchResult = batchResults[j]
      const userId = batch[j]

      if (batchResult.status === 'fulfilled') {
        if (batchResult.value.notificationId) result.inAppCreated++
        if (batchResult.value.emailSent) result.emailsSent++
        else if (input.emailTemplate && input.sendEmail !== false) {
          if (batchResult.value.emailError) {
            result.emailsFailed++
            result.errors.push({ userId, error: batchResult.value.emailError })
          } else {
            result.emailsSkipped++
          }
        }
      } else {
        result.errors.push({ userId, error: batchResult.reason?.message || String(batchResult.reason) })
      }
    }

    // Small delay between batches
    if (i + BATCH_SIZE < input.userIds.length) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }

  result.durationMs = Date.now() - startTime
  return result
}

// ─── Queue Support ────────────────────────────────────────────────

interface NotificationQueueItem {
  id: string
  input: DispatchNotificationInput
  resolve: (result: DispatchResult) => void
  reject: (error: Error) => void
}

let queue: NotificationQueueItem[] = []
let isProcessing = false
let queueItemId = 0

/**
 * Queue a notification for async processing.
 * Useful for fire-and-forget notifications from API routes.
 */
export function queueNotification(input: DispatchNotificationInput): Promise<DispatchResult> {
  return new Promise((resolve, reject) => {
    queue.push({
      id: `notif-queue-${++queueItemId}`,
      input,
      resolve,
      reject,
    })
    processQueue()
  })
}

/**
 * Process the notification queue.
 * Runs sequentially to avoid overwhelming the system.
 */
async function processQueue(): Promise<void> {
  if (isProcessing || queue.length === 0) return
  isProcessing = true

  while (queue.length > 0) {
    const item = queue.shift()!
    try {
      const result = await dispatchNotification(item.input)
      item.resolve(result)
    } catch (err) {
      item.reject(err instanceof Error ? err : new Error(String(err)))
    }
  }

  isProcessing = false
}
