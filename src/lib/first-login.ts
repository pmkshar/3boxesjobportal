/**
 * First sign-in of an invited user.
 *
 * An account that was never opened has lastLoginAt = NULL. `claimFirstSignIn` turns that into a
 * single atomic UPDATE … WHERE "lastLoginAt" IS NULL, so two parallel sign-ins of the same
 * account cannot both win: only the request whose update changes one row treats the session as
 * the first. The claim also writes lastLoginAt, so callers must claim BEFORE any other write.
 *
 * The administrator hears about it three ways: an in-app notification, an entry in the audit
 * trail, and an e-mail to the support mailbox (Admin → Site Settings, support@3boxesjobs.com).
 * Only accounts that received an invitation e-mail are reported.
 */

import { after } from 'next/server'
import { db } from '@/lib/db'
import { audit } from '@/lib/audit'
import { formatIst, sendAdminAlert } from '@/lib/email/admin-alerts'
import { formatGeoLabel, resolveLoginGeo } from '@/lib/ip-geo'
import { notifyAdmins } from '@/lib/notify'
import { getRoleLabel } from '@/lib/routes'

export type SignInMethod = 'password' | '2fa' | 'otp' | 'google' | 'mobile'

const METHOD_LABELS: Record<SignInMethod, string> = {
  password: 'E-mail and password',
  '2fa': 'E-mail, password and 2FA code',
  otp: 'Phone number and OTP',
  google: 'Google, Microsoft or LinkedIn sign-in',
  mobile: 'Google sign-in (mobile app)',
}

/** Admin section that lists invitations; it sits at the site root like every admin section. */
const INVITE_PATH = '/invite'

/** The only request values the alert needs; copied off the request before it goes out of scope. */
const GEO_HEADERS = [
  'user-agent',
  'x-forwarded-for',
  'x-real-ip',
  'x-vercel-forwarded-for',
  'x-vercel-ip-city',
  'x-vercel-ip-country-region',
  'x-vercel-ip-country',
] as const

/** True when this request is the account's first sign-in. Never throws. */
export async function claimFirstSignIn(userId: string): Promise<boolean> {
  try {
    const claimed = await db.user.updateMany({
      where: { id: userId, lastLoginAt: null },
      data: { lastLoginAt: new Date() },
    })
    return claimed.count === 1
  } catch (error) {
    console.error('[first-login] Could not record the sign-in:', error)
    return false
  }
}

/**
 * Tells the administrator that an invited user has just signed in for the first time.
 * All the work runs after the response has been sent, so the sign-in stays fast.
 */
export function notifyFirstSignIn(userId: string, method: SignInMethod, request: Request | null): void {
  const headers = new Headers()
  if (request) {
    for (const name of GEO_HEADERS) {
      const value = request.headers.get(name)
      if (value) headers.set(name, value)
    }
  }
  const work = () => firstSignInAlert(userId, method, headers).catch((error) => console.error('[first-login] Alert failed:', error))
  try {
    after(work)
  } catch {
    void work()
  }
}

async function firstSignInAlert(userId: string, method: SignInMethod, headers: Headers): Promise<void> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      password: true,
      invitationSent: true,
      invitedAt: true,
      mustChangePassword: true,
      corporateProfile: { select: { companyName: true } },
    },
  })
  if (!user) return
  // Self-registered accounts are not invitations — nothing to report.
  if (!user.invitationSent && !user.invitedAt) return

  const roleLabel = getRoleLabel(user.role)
  const company = user.corporateProfile?.companyName || null
  const displayName = company ? `${user.name} (${company})` : user.name
  const accountType = company ? `${roleLabel} — ${company}` : roleLabel

  let passwordState = 'No password — signs in with a linked account (Google, Microsoft or LinkedIn)'
  if (user.password) {
    const usedPassword = method === 'password' || method === '2fa'
    passwordState = user.mustChangePassword
      ? `Still the invitation password — ${usedPassword ? 'the user is asked to change it at this sign-in' : 'not used for this sign-in'}`
      : 'Already changed by the user'
  }

  // Recorded at once — it must not wait for the location lookup below.
  audit({
    actorEmail: user.email,
    actorName: user.name,
    actorRole: user.role,
    action: 'FIRST_LOGIN',
    entityType: 'session',
    entityId: user.id,
    entityLabel: `First sign-in after invitation (${METHOD_LABELS[method]})`,
    ip: headers.get('x-real-ip') || headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-vercel-forwarded-for') || null,
    userAgent: headers.get('user-agent')?.slice(0, 400) || null,
  })

  await notifyAdmins({
    type: 'success',
    title: `First sign-in: ${displayName}`,
    message: `${user.email} (${roleLabel}) signed in for the first time since the invitation was sent.`,
    link: INVITE_PATH,
  })

  // Location and device come from the connection headers copied off the request.
  const geo = await resolveLoginGeo(new Request('https://3boxesjobs.com/', { headers }))
  const device = [geo.device, geo.browser, geo.os].filter(Boolean).join(' · ') || 'Not detected'

  await sendAdminAlert({
    subject: `First sign-in after invitation: ${displayName}`,
    heading: 'An invited user signed in for the first time',
    intro: `${displayName} has just signed in to 3 Boxes Jobs for the first time since the invitation e-mail was sent.`,
    rows: [
      { label: 'Name', value: user.name },
      { label: 'E-mail', value: user.email },
      { label: 'Account type', value: accountType },
      { label: 'Signed in', value: formatIst() },
      { label: 'How', value: METHOD_LABELS[method] },
      { label: 'Invited on', value: user.invitedAt ? formatIst(user.invitedAt) : 'Date not recorded' },
      { label: 'Password', value: passwordState },
      { label: 'Location', value: formatGeoLabel(geo) },
      { label: 'Device', value: device },
    ],
    note: 'Sent automatically to the support e-mail address saved in Site Settings.',
    link: { label: 'Open Invite & Onboard', path: INVITE_PATH },
  })
}
