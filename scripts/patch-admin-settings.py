#!/usr/bin/env python3
"""Admin "System Settings": show the real settings store instead of controls that saved nothing.

- renderSettings() keeps the Data Refresh tab; the mock General / Email / Security tabs are replaced
  by the Email & Google settings screen (stored in the site settings table).
- The local state behind those mock tabs is removed with them.
- Appends the new environment variables to .env.example and writes the release notes.
Run once: python3 scripts/patch-admin-settings.py
"""

import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[1]
path = root / 'src/components/portal/AdminDashboard.tsx'
text = path.read_text(encoding='utf-8')

NEW_HEAD = r'''  const renderSettings = () => (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0f172a]">System Settings</h2>
        <p className="text-sm text-[#66789C]">Email delivery, Google Analytics and production data.</p>
      </div>

      <Tabs defaultValue="email" className="space-y-4">
        <TabsList className="bg-[#F3F4F6] h-9">
          <TabsTrigger value="email" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <MailCheck className="h-3.5 w-3.5 mr-1" /> Email &amp; Google
          </TabsTrigger>
          {user?.role === 'SUPER_ADMIN' && (
            <TabsTrigger value="data-refresh" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
              <RefreshCw className="h-3.5 w-3.5 mr-1" /> Data Refresh
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="email">
          <EmailSettingsView />
        </TabsContent>

'''

changed = False
if 'System Settings</h2>' in text and 'Email &amp; Google' not in text:
    start = text.rfind('\n', 0, text.index('const renderSettings = () => (')) + 1
    marker = text.rfind('\n', 0, text.index('{/* Data Refresh')) + 1
    assert 0 < start < marker, (start, marker)
    text = text[:start] + NEW_HEAD + text[marker:]

    state_start = re.search(r'  // ─── System Settings State[^\n]*\n', text)
    state_end = re.search(r'  // ─── Audit Log State[^\n]*\n', text)
    assert state_start and state_end and state_start.start() < state_end.start()
    text = text[:state_start.start()] + text[state_end.start():]
    path.write_text(text, encoding='utf-8')
    changed = True

env_path = root / '.env.example'
env_text = env_path.read_text(encoding='utf-8')
ENV_BLOCK = '''
# ─── Site settings (optional — the admin screens under /admin/email store these in the database,
# which wins over these variables) ───────────────────────────────────────────
NEXT_PUBLIC_APP_URL=https://3boxesjobs.com
SETTINGS_ENCRYPTION_KEY=
SUPPORT_EMAIL=
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM_NAME=3 Boxes Jobs
SMTP_FROM_EMAIL=noreply@3boxeshrms.com
SMTP_REPLY_TO=
EMAIL_REQUIRE_VERIFIED=false
NEXT_PUBLIC_GA_MEASUREMENT_ID=
GA4_PROPERTY_ID=
GA4_SERVICE_ACCOUNT_JSON=
NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION=
'''
if 'SMTP_FROM_EMAIL' not in env_text:
    env_path.write_text(env_text.rstrip('\n') + '\n' + ENV_BLOCK, encoding='utf-8')
    changed = True

NOTES = '''# 3 Boxes Jobs — release notes 2026-11-27

Repository: https://github.com/pmkshar/3boxesjobportal · Website: https://3boxesjobs.com

## What changed

**Addresses of every page (browser URL navigation)**
- Each signed-in area has its own address and every sidebar section is a part of it:
  `/admin`, `/admin/users`, `/admin/analytics`, `/admin/email`, `/admin/notifications`,
  `/candidate/jobs`, `/candidate/schedule`, `/employer/offers`, `/recruiter/search`, and so on.
- After signing in, an administrator lands on `/admin` (job seekers on `/candidate`, employers on `/employer`,
  recruiters on `/recruiter`). Sections can be bookmarked, shared and reached with the back and forward buttons.
- Direct links work: an unknown section shows a real 404 page; a signed-out visitor is sent to `/login?next=…`
  and returns to the page asked for; someone opening another role's area is sent to their own portal.
- Login and registration are pages (`/login`, `/register`).

**Way back to the public website from the admin application**
- The logo in the header opens the home page; a "Website" button sits next to the notification bell;
  the profile menu has "Home Page"; the sidebar has a link to the front end as well.

**Notification bell and notification centre (all four portals)**
- Bell icon with unread count in every header, latest alerts in a drop-down, "View all notifications" page
  (`/admin/notifications`, `/candidate/notifications`, …), toast message when a new alert arrives.
- Alerts are created for: application received (company), application confirmation and every status change
  (candidate), interview scheduled / rescheduled / cancelled, offer extended and offer answered,
  job posted (company + administrators), new registration (administrators), company verified / rejected / more info requested.
- Every user can switch email categories on or off ("Email preferences" tab).
- Administrators can send an announcement to all users, job seekers, employers or recruiters (in-app, optionally also email).
- Job seekers get a new section "Interviews & Offers" (`/candidate/schedule`) with the interview date, meeting link
  and the buttons to accept or reject an offer.

**Email (SMTP)**
- Outgoing email is sent through the mail server saved in Admin → Email & SMTP (`/admin/email`):
  server, port, encryption, username, password, sender name and **sender address** (default
  `3 Boxes Jobs <noreply@3boxeshrms.com>`), reply-to address, "verified addresses only" switch.
  The sender address can be changed there at any time — no redeploy.
- "Save & send test email" checks the connection and delivers one message.
- Secrets are encrypted in the database and never shown again in the browser.
- The same screen holds the Google Analytics Measurement ID, GA4 property ID, service-account key and the
  Google site-verification code.

**Analytics page (`/admin/analytics`)**
- Applications, new users, jobs posted and interviews per day with the change against the previous period;
  totals, applications and offers by status, most applied jobs, recorded events.
- Google Analytics: the tag is added to every public page once the Measurement ID is saved; the page reads
  active users, sessions, page views and traffic sources once the GA4 property ID and a service-account key are saved.

**SEO**
- Titles, descriptions, canonical addresses and Open Graph tags on the public pages, share image `/og-image.png`,
  `sitemap.xml` (public pages + every active job), `robots.txt` that keeps the portals and the API out of the index,
  and a public job page for every job: `/jobs/<id>` with JobPosting structured data.

**Security fixes made along the way**
- The notification, application, interview, offer, user-list and several admin endpoints accepted requests
  without a valid login. They now require the access token and check the role, and employers only see
  their own company's jobs, applications, interviews and offers.

## What you need to provide (the portal cannot guess these)

1. **SMTP details** for the mailbox `noreply@3boxeshrms.com`: server, port, username, password (or app password).
   Enter them under Admin → Email & SMTP and press "Save & send test email".
2. **Mail-domain records** at the DNS of 3boxeshrms.com: SPF, DKIM and (recommended) DMARC, otherwise mails from
   `noreply@3boxeshrms.com` may land in spam. Your email provider gives the exact values.
3. **Google Analytics 4 Measurement ID** (G-…): Google Analytics → Admin → Data streams.
4. For Google Analytics figures on the Analytics page: a Google Cloud service account with the
   **Google Analytics Data API** enabled, added to the GA4 property as Viewer, plus the numeric property ID.
5. **Google Search Console**: verify the site, then paste the verification code under Email & Google and submit
   `https://3boxesjobs.com/sitemap.xml`.

## Good to know

- The GitHub personal access token was pasted into the chat. Revoke it on GitHub (Settings → Developer settings →
  Personal access tokens) once the deployment is confirmed, and create a new one when needed.
- Email is sent only to users whose email notifications are on (default: on). The "verified addresses only" switch is off by default.
- The Google login buttons on the login page do not yet sign users into the portal store; use email and password for now.
- Interview meeting links are entered by the scheduler (Zoom, Google Meet, Teams or in-person).
'''

notes_dir = root / 'download'
notes_dir.mkdir(exist_ok=True)
(notes_dir / 'release-notes-2026-11-27.md').write_text(NOTES, encoding='utf-8')

worklog = root / 'worklog.md'
if worklog.exists() and 'release-notes-2026-11-27' not in worklog.read_text(encoding='utf-8'):
    with worklog.open('a', encoding='utf-8') as handle:
        handle.write('\n\n## 2026-11-27 — URL navigation, notifications, SMTP settings, analytics, SEO\n\n')
        handle.write('See `download/release-notes-2026-11-27.md` for the full list of changes and the open inputs.\n')
    changed = True

print('patch-admin-settings:', 'updated' if changed else 'already applied')
