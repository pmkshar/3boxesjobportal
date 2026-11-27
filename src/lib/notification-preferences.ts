/**
 * Notification preferences — client-safe (no server-only imports).
 *
 * Shared by the email dispatcher (server) and the notification screens (client).
 */

export interface NotificationPreferences {
  applicationUpdates: boolean
  interviewReminders: boolean
  jobAlerts: boolean
  announcements: boolean
  weeklyDigest: boolean
  marketing: boolean
  /** Master switch: when off, no email is sent at all. */
  emailNotifications: boolean
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  applicationUpdates: true,
  interviewReminders: true,
  jobAlerts: true,
  announcements: true,
  weeklyDigest: true,
  marketing: true,
  emailNotifications: true,
}

/** Labels and explanations shown on the notification-preferences screen. */
export const PREFERENCE_LABELS: Array<{ key: keyof NotificationPreferences; label: string; description: string }> = [
  { key: 'applicationUpdates', label: 'Application updates', description: 'Confirmations when you apply and every status change on your applications.' },
  { key: 'interviewReminders', label: 'Interviews & offers', description: 'Interview invitations, reminders and offer letters.' },
  { key: 'jobAlerts', label: 'Job alerts', description: 'New jobs that match your profile.' },
  { key: 'announcements', label: 'Platform announcements', description: 'Important updates and notices from the 3 Boxes Jobs team.' },
  { key: 'weeklyDigest', label: 'Weekly digest', description: 'A weekly summary of your activity and recommendations.' },
  { key: 'marketing', label: 'Product news & offers', description: 'New features, tips and promotional offers (not required for using the portal).' },
]

/** Preference keys a client is allowed to send. */
export const PREFERENCE_KEYS = Object.keys(DEFAULT_NOTIFICATION_PREFERENCES) as Array<keyof NotificationPreferences>

/**
 * Parse user's notification preferences from the JSON string field.
 * Returns defaults for anything missing or malformed; only booleans are accepted.
 */
export function parseNotificationPreferences(prefsJson: string | null | undefined): NotificationPreferences {
  const defaults: NotificationPreferences = { ...DEFAULT_NOTIFICATION_PREFERENCES }
  if (!prefsJson) return defaults
  try {
    const parsed = JSON.parse(prefsJson)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults
    for (const key of PREFERENCE_KEYS) {
      if (typeof parsed[key] === 'boolean') defaults[key] = parsed[key]
    }
    return defaults
  } catch {
    return defaults
  }
}
