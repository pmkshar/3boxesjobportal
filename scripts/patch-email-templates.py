#!/usr/bin/env python3
"""One-off source patch: email templates for the URL-routed portals.

- footer "preferences" link now points at the role's /<portal>/notifications page
  (the old /unsubscribe and /notification-preferences URLs never existed)
- dead /dashboard/... and /ai-interview links replaced by the real portal URLs
- every user-supplied value interpolated into email HTML is escaped
- new templates: newApplication, announcement, newRegistration, newJobPosted, companyVerification
"""
import re
import sys

PATH = 'src/lib/email/templates.ts'
src = open(PATH, encoding='utf-8').read()


def must_replace(old, new, count=1):
    global src
    found = src.count(old)
    if found != count:
        sys.exit(f'FAILED: expected {count} occurrence(s) of {old[:70]!r}, found {found}')
    src = src.replace(old, new)


def must_sub(pattern, repl, count, flags=0):
    global src
    new, n = re.subn(pattern, repl, src, flags=flags)
    if n != count:
        sys.exit(f'FAILED: expected {count} match(es) for {pattern!r}, found {n}')
    src = new


# 1. HTML escaping helper (placed after contentCard) + ctaButton escapes its arguments
must_replace(
    """    <a href="${url}" style="background: ${BRAND.accent}; color: ${BRAND.white}; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">${text}</a>""",
    """    <a href="${esc(url)}" style="background: ${BRAND.accent}; color: ${BRAND.white}; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">${esc(text)}</a>""",
)
must_replace(
    """function supportLine(): string {""",
    """/** Escapes user-supplied text before it is placed into email HTML (names, job titles, messages). */
export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** Keeps line breaks in free-text messages after escaping. */
function escParagraphs(value: unknown): string {
  return esc(value)
    .split(/\\r?\\n\\s*\\r?\\n/)
    .map(p => `<p style="color: ${BRAND.textDark}; line-height: 1.6;">${p.replace(/\\r?\\n/g, '<br>')}</p>`)
    .join('\\n      ')
}

/** Notification-preferences page of the recipient's portal (used as the email "unsubscribe" link). */
function preferencesLink(portal: 'candidate' | 'employer' | 'recruiter'): string {
  return `${BRAND.website}/login?next=/${portal}/notifications`
}

function supportLine(): string {""",
)

# 2. footer(): single "Notification preferences" link
must_replace(
    """    ? `<p style="margin: 4px 0;"><a href="${unsubscribeLink}" style="color: ${BRAND.primary}; text-decoration: underline;">Unsubscribe</a> &middot; <a href="${BRAND.website}/notification-preferences" style="color: ${BRAND.primary}; text-decoration: underline;">Manage preferences</a></p>`""",
    """    ? `<p style="margin: 4px 0;">You receive these emails because notifications are on for your account. <a href="${unsubscribeLink}" style="color: ${BRAND.primary}; text-decoration: underline;">Manage notification preferences</a></p>`""",
)

PORTAL_BY_TEMPLATE = {
    'applicationReceived': 'candidate', 'applicationStatusUpdate': 'candidate',
    'interviewScheduled': 'candidate', 'interviewReminder': 'candidate',
    'offerLetter': 'candidate', 'jobAlert': 'candidate', 'welcomeCandidate': 'candidate',
    'welcomeRecruiter': 'recruiter', 'welcomeCompany': 'employer', 'onboardingInvite': 'candidate',
    'referralInvite': 'candidate',
}
for template, portal in PORTAL_BY_TEMPLATE.items():
    must_replace(
        "footer(`${BRAND.website}/unsubscribe?template=%s`)" % template,
        "footer(preferencesLink('%s'))" % portal,
    )

# 3. dead links
must_replace("ctaButton('Track Your Application', `${BRAND.website}/dashboard/applications`)",
             "ctaButton('Track Your Application', `${BRAND.website}/candidate/applications`)")
must_replace("ctaButton('Practice with AI Mock Interview', `${BRAND.website}/ai-interview`)",
             "ctaButton('Practice with AI Mock Interview', `${BRAND.website}/candidate/interview`)")
must_replace("ctaButton('Go to Your Dashboard', `${BRAND.website}/dashboard`)}\n      ${supportLine()}\n    `)}\n    ${footer(preferencesLink('recruiter'))}",
             "ctaButton('Go to Your Portal', `${BRAND.website}/recruiter`)}\n      ${supportLine()}\n    `)}\n    ${footer(preferencesLink('recruiter'))}")
must_replace("ctaButton('Go to Your Dashboard', `${BRAND.website}/dashboard`)}\n      <p style=\"color: ${BRAND.textMuted}; font-size: 14px; border-top",
             "ctaButton('Go to Your Portal', `${BRAND.website}/employer`)}\n      <p style=\"color: ${BRAND.textMuted}; font-size: 14px; border-top")
# invites: the login page is where a temporary password is used; there is no /change-password page
must_replace("ctaButton('Change Password & Get Started', `${loginUrl}/change-password`)",
             "ctaButton('Sign In & Get Started', `${loginUrl}`)")
must_sub(r"const loginUrl = data\.loginUrl \|\| BRAND\.website", "const loginUrl = data.loginUrl || `${BRAND.website}/login`", 3)

# 4. escape user-supplied values inside the HTML template literals
function_pattern = re.compile(
    r"(export function (\w+)\(data: \w+\): \{ subject: string; html: string \} \{.*?\n\}\n)",
    re.S,
)
SKIP = {'data.jobs'}
escaped_total = 0


def escape_block(block):
    global escaped_total
    # Only the HTML literal is touched; `subject` lines and plain JS logic keep raw values.
    start = block.find('const html = wrapper(`')
    if start < 0:
        return block
    head, body = block[:start], block[start:]

    def repl(m):
        global escaped_total
        expr = m.group(1)
        # Values passed as function arguments (e.g. ctaButton('Open', data.link)) are escaped by the callee.
        if expr in SKIP or expr.endswith('.length') or body[m.end():m.end() + 2] == ')}':
            return m.group(0)
        escaped_total += 1
        return '${esc(%s)}' % expr

    body = re.sub(r"\$\{(data\.[A-Za-z_]+)\}", repl, body)
    return head + body


functions = list(function_pattern.finditer(src))
if len(functions) < 12:
    sys.exit('FAILED: could not find the template functions')
for m in reversed(functions):
    src = src[:m.start(1)] + escape_block(m.group(1)) + src[m.end(1):]
if escaped_total < 40:
    sys.exit(f'FAILED: only {escaped_total} interpolations escaped')

# free text keeps its paragraphs
must_replace("${data.customMessage}", "${escParagraphs(data.customMessage)}")

# credential blocks are assembled before the HTML literal (onboardingInvite's block is inside it and already escaped)
must_replace("${data.email}", "${esc(data.email)}", 2)
must_replace("${data.tempPassword}", "${esc(data.tempPassword)}", 2)
must_sub(r'href="\$\{loginUrl\}"', 'href="${esc(loginUrl)}"', 3)
must_sub(r'\$\{loginUrl\.replace\(\'https://\', \'\'\)\}', "${esc(loginUrl).replace('https://', '')}", 3)
must_replace("|| data.previousStatus}", "|| esc(data.previousStatus)}")

leftovers = [
    line.strip()[:140]
    for line in src.splitlines()
    if re.search(r'\$\{(?!esc\()data\.[A-Za-z_]+\}', line)
    and not line.strip().startswith(('const subject', 'const urgencyText', '? `', ': `'))
    and '${data.jobs.' not in line
]
if leftovers:
    sys.exit('FAILED: unescaped interpolations remain:\n  ' + '\n  '.join(leftovers))

# jobAlert rows are built outside the HTML literal
must_replace("""        <a href="${job.jobLink}" style="color: ${BRAND.primary}; font-weight: 600; text-decoration: none;">${job.title}</a>
        <p style="margin: 4px 0 0; color: ${BRAND.textMuted}; font-size: 13px;">${job.companyName} &middot; ${job.location}${job.salary ? ` &middot; ${job.salary}` : ''}</p>""",
             """        <a href="${esc(job.jobLink)}" style="color: ${BRAND.primary}; font-weight: 600; text-decoration: none;">${esc(job.title)}</a>
        <p style="margin: 4px 0 0; color: ${BRAND.textMuted}; font-size: 13px;">${esc(job.companyName)} &middot; ${esc(job.location)}${job.salary ? ` &middot; ${esc(job.salary)}` : ''}</p>""")

# 5. new templates
NEW_TEMPLATES = r"""
// ─── Activity & Administrative Templates ─────────────────────────

export interface NewApplicationData {
  candidateName: string
  jobTitle: string
  companyName: string
  matchScore?: number
  applicationLink: string
}

export interface AnnouncementData {
  name: string
  title: string
  message: string
  link?: string
  linkLabel?: string
}

export interface NewRegistrationData {
  name: string
  email: string
  role: string
  profileLink: string
}

export interface NewJobPostedData {
  jobTitle: string
  companyName: string
  postedBy: string
  jobLink: string
}

export interface CompanyVerificationData {
  contactName: string
  companyName: string
  approved: boolean
  note?: string
  portalUrl: string
}

export function newApplication(data: NewApplicationData): { subject: string; html: string } {
  const subject = `New Application: ${data.candidateName} for ${data.jobTitle}`
  const html = wrapper(`
    ${header('New Job Application')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hello ${esc(data.companyName)} team,</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;"><strong>${esc(data.candidateName)}</strong> has applied for <strong>${esc(data.jobTitle)}</strong>.</p>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 16px; margin: 16px 0;">
        <p style="margin: 0; color: ${BRAND.textMuted}; font-size: 13px;">AI match score</p>
        <p style="margin: 4px 0 0; color: ${BRAND.primary}; font-weight: 700; font-size: 20px;">${Number.isFinite(data.matchScore) ? `${data.matchScore}%` : 'Being calculated'}</p>
      </div>
      <p style="color: ${BRAND.textMuted}; line-height: 1.6; font-size: 14px;">Review the profile and update the application status to keep the candidate informed.</p>
      ${ctaButton('Review Application', data.applicationLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('employer'))}
  `)
  return { subject, html }
}

export function announcement(data: AnnouncementData): { subject: string; html: string } {
  const html = wrapper(`
    ${header('Announcement')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">${esc(data.title)}</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">Hello ${esc(data.name)},</p>
      ${escParagraphs(data.message)}
      ${data.link ? ctaButton(esc(data.linkLabel || 'Open'), data.link) : ''}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject: data.title, html }
}

export function newRegistration(data: NewRegistrationData): { subject: string; html: string } {
  const subject = `New Registration: ${data.name} (${data.role})`
  const html = wrapper(`
    ${header('New User Registration')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">A new user just joined</h2>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Name</td><td style="font-weight: 600;">${esc(data.name)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Email</td><td style="font-weight: 600;">${esc(data.email)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Registered as</td><td style="font-weight: 600;">${esc(data.role)}</td></tr>
        </table>
      </div>
      ${ctaButton('View User', data.profileLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function newJobPosted(data: NewJobPostedData): { subject: string; html: string } {
  const subject = `New Job Posted: ${data.jobTitle} at ${data.companyName}`
  const html = wrapper(`
    ${header('New Job Posting')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">A new job is live on the portal</h2>
      <div style="background: ${BRAND.bgLight}; border-radius: 8px; padding: 20px; margin: 16px 0;">
        <table style="width: 100%; color: ${BRAND.textDark}; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted}; width: 140px;">Job title</td><td style="font-weight: 600;">${esc(data.jobTitle)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Company</td><td style="font-weight: 600;">${esc(data.companyName)}</td></tr>
          <tr><td style="padding: 6px 0; color: ${BRAND.textMuted};">Posted by</td><td style="font-weight: 600;">${esc(data.postedBy)}</td></tr>
        </table>
      </div>
      ${ctaButton('Review Job', data.jobLink)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('candidate'))}
  `)
  return { subject, html }
}

export function companyVerification(data: CompanyVerificationData): { subject: string; html: string } {
  const subject = data.approved
    ? `Company Verified: ${data.companyName} on 3 Boxes Jobs`
    : `Company Verification Needs Attention: ${data.companyName}`
  const html = wrapper(`
    ${header(data.approved ? 'Company Verified' : 'Verification Update')}
    ${contentCard(`
      <h2 style="color: ${BRAND.primary}; margin-top: 0;">Hello ${esc(data.contactName)},</h2>
      <p style="color: ${BRAND.textDark}; line-height: 1.6;">${data.approved
        ? `Good news! <strong>${esc(data.companyName)}</strong> is now a <strong>verified company</strong> on 3 Boxes Jobs. A verified badge is shown next to your jobs and company profile.`
        : `We could not verify <strong>${esc(data.companyName)}</strong> yet. ${data.note ? esc(data.note) : 'Please check the company details in your profile (legal name, website and documents) and submit again.'}`}</p>
      ${ctaButton(data.approved ? 'Go to Your Portal' : 'Update Company Profile', data.portalUrl)}
      ${supportLine()}
    `)}
    ${footer(preferencesLink('employer'))}
  `)
  return { subject, html }
}

// ─── Template Registry ────────────────────────────────────────────
"""
must_replace("\n// ─── Template Registry ────────────────────────────────────────────\n", NEW_TEMPLATES)

must_replace("""  | 'referralInvite'
  | 'onboardingInvite'
""", """  | 'referralInvite'
  | 'onboardingInvite'
  | 'newApplication'
  | 'announcement'
  | 'newRegistration'
  | 'newJobPosted'
  | 'companyVerification'
""")
must_replace("""  referralInvite,
  onboardingInvite,
}""", """  referralInvite,
  onboardingInvite,
  newApplication,
  announcement,
  newRegistration,
  newJobPosted,
  companyVerification,
}""")

open(PATH, 'w', encoding='utf-8').write(src)
print(f'OK: templates patched, {escaped_total} interpolations escaped')
