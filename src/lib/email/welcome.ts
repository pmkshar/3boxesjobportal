/**
 * Welcome email — sent automatically whenever a new user is created, for every role
 * (admin-created portal users, candidates, corporates, recruiters, self-registrations).
 *
 * Admin-created accounts get a generated temporary password in the email; self-registered
 * users are reminded to use the password they chose. Delivery failures are logged and
 * returned — they must never fail the user creation itself.
 */

import { sendTemplateEmail, type SendEmailResult } from './sender'

export interface WelcomeEmailUser {
  id?: string
  name: string
  email: string
  role: string
}

export async function sendWelcomeEmail(
  user: WelcomeEmailUser,
  options: { tempPassword?: string; loginUrl?: string; selfRegistered?: boolean } = {},
): Promise<SendEmailResult> {
  const result = await sendTemplateEmail({
    to: user.email,
    templateName: 'welcomeCard',
    data: {
      name: user.name,
      email: user.email,
      role: user.role,
      tempPassword: options.tempPassword,
      loginUrl: options.loginUrl,
      selfRegistered: options.selfRegistered ?? !options.tempPassword,
    },
  })
  if (!result.success) {
    console.error(`[welcome-email] Could not send welcome email to ${user.email}:`, result.error)
  }
  return result
}

/** Fire-and-forget variant for flows that must not wait for the SMTP round trip. */
export function sendWelcomeEmailQuietly(user: WelcomeEmailUser, options: Parameters<typeof sendWelcomeEmail>[1] = {}): void {
  void sendWelcomeEmail(user, options).catch((error: unknown) => {
    console.error(`[welcome-email] Unexpected error while welcoming ${user.email}:`, error)
  })
}
