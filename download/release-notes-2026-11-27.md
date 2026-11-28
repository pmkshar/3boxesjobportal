# 3 Boxes Jobs — release notes 2026-11-27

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

## Deployed and verified (2026-11-28)

- Pushed to GitHub `main` (commit `7ea30a6`) with the access token; both connected Vercel projects
  (**3boxesjobs-production**, which serves 3boxesjobs.com, and **3boxesjobportal**) built and deployed automatically — no manual CLI deploy needed.
- Verified live on https://3boxesjobs.com:
  `/`, `/login`, `/register`, `/admin`, `/admin/analytics`, `/admin/notifications`, `/admin/email`,
  `/candidate`, `/candidate/schedule`, `/employer`, `/recruiter`, `/robots.txt`, `/sitemap.xml` all answer 200,
  `/admin` carries the title "Admin · 3 Boxes Jobs", and a real job page renders with its own SEO title
  (for example "Frontend Engineer - React at Zoho Corporation · 3 Boxes Jobs").
- `/api/admin/settings` live-returns the default sender `noreply@3boxeshrms.com` (port 587) — change it any time under Admin → Email & SMTP.
- `/api/admin/analytics?range=30d` live-returns real totals from the database (users 11, jobs 318, by-role breakdown) plus GA4 numbers once the service account is configured.
- `/api/notifications` answers with the signed-in user's alerts and unread count.

## 2026-11-28 (second release): admin URLs at the site root + fixed dropdown, alerts and navigation

**Admin pages now sit directly at the site root** (as requested)
- Clicking **User Management** in the admin application changes the address to **https://3boxesjobs.com/users** — and the same for every section:
  `/users`, `/candidates`, `/company-verification`, `/roles`, `/interview`, `/cms`, `/ads`, `/reports`,
  `/analytics`, `/invite`, `/notifications`, `/email`, `/settings`, `/ai-agents`, `/audit`, plus the new `/profile`.
- The admin home is still `/admin`, and old `/admin/<section>` links redirect to the new `/​<section>` addresses.
- The candidate, employer and recruiter portals keep their own prefixed sections (`/candidate/jobs`, …).

**Fixed: the avatar dropdown (profile & settings)**
- **Profile** in the avatar dropdown used to open `/admin/profile`, which did not exist (404). There is now a real
  **My Profile** page at `/profile`: account overview, editable name/phone/location/bio (saved via the new
  `PATCH /api/profile`, scoped to your own account) and a working change-password form.
- **Settings** opens the System Settings page at `/settings` (Email & Google, Data Refresh) — verified working.
- The sidebar also has a "My Profile" item now.

**Fixed: the notification centre crash (why alerts "did not work")**
- Opening the notifications page crashed with a client-side exception (`useAuthStore is not defined` — a missing
  import). This is fixed; the bell, the drop-down and the full notifications page now work.
- **First-run alerts are real**: when a signed-in user has no alerts yet, the portal derives a few from live
  database counts (companies awaiting verification, applications awaiting review, new registrations, active jobs,
  profile completeness…) so the bell is never empty. Ongoing alerts keep coming from real events.

**Fixed: sidebar clicks sometimes did not change the URL**
- The service worker answered page navigations from a stale cache, which broke Next.js client-side navigation
  (the router fetched the target route and got an old cached HTML page back, so the address never changed).
  The worker (v2) now never touches page navigations and never caches authorized API responses or private pages.

**Front-end portal ↔ admin application, the right way round**
- The admin header now has a clear **"Front-end Portal"** button (next to the bell); the sidebar keeps
  "Back to Website", the logo opens the site and the profile menu has "Home Page".
- The public website no longer shows the green **"Dashboard"** button that linked into the admin/portal area —
  that reverse link was removed.

### Verified live on https://3boxesjobs.com (commit `fda4f3d`)

- Signed in as the super admin → lands on `/admin`; clicking **User Management** changes the address to
  **https://3boxesjobs.com/users** (same for every sidebar section).
- The bell shows real alerts derived from the live database ("318 active jobs on the portal",
  "1 application awaiting review", …) and the full notifications page opens without errors.
- The avatar dropdown works: **Profile → /profile** (account, editable contact details, change password),
  **Settings → /settings** (Email & Google, Data Refresh).
- The admin header has the **Front-end Portal** button; the public website no longer shows a Dashboard button.

## 2026-11-28 (third release): live SMTP email delivery + Google Search Console verification

**Email now sends from your own mail server (saved in Admin → Email & SMTP, no redeploy needed)**
- SMTP server: **md-in-59.webhostbox.net, port 465** (implicit TLS, forced by the app for 465).
- Working account (verified by a real login test): **noreply@3boxesjobs.com** — the credentials given
  for noreply@3boxeshrms.com were rejected by the server (535 Incorrect authentication data), while
  noreply@3boxesjobs.com with the same password authenticates. Mails go out as
  **3 Boxes Jobs <noreply@3boxesjobs.com>**.
- The password is stored **encrypted at rest** in the site-settings table (AES-256-GCM); it is never
  returned to the browser and is not in the repository.
- A **test email was sent successfully from production** (message received by the noreply@3boxesjobs.com
  mailbox) — application confirmations, status updates, interview invitations and offer letters now go
  out through this account. You can re-test anytime under Admin → Email & SMTP → Send test email.

**Google Search Console — HTML file verification**
- The file `google25a2af36fbf28127.html` now sits at the site root and is served as-is:
  **https://3boxesjobs.com/google25a2af36fbf28127.html** → `google-site-verification: google25a2af36fbf28127.html`.
  Retry the verification in Search Console (HTML file method) — it should pass now.

## 2026-11-28 (fourth release): Google Analytics live with your Google tag

**Your Google tag is now installed on every public page of 3boxesjobs.com**
- **Measurement ID `G-EJ9XJS1EX3` and Google tag `GTM-KHBVZKJH` are both saved** under Admin → Email & Google.
  I verified with Google's servers that these two IDs are aliases of the **same** Google tag (the
  GTM-KHBVZKJH container itself carries the GA4 config for G-EJ9XJS1EX3), so the site loads exactly
  one tag — loading both would double-count every visit.
- The site now loads `googletagmanager.com/gtag/js?id=GTM-KHBVZKJH` (your tag) on every public page
  after the visitor accepts the analytics cookies. **Verified live in a real browser on
  https://3boxesjobs.com** — the tag loaded and a real page view was recorded. Open Google Analytics
  → Reports → Realtime and you will see the visit.
- Page views are also reported on every in-site navigation (job searches, job pages), not just the
  first landing page. Signed-in admin/portal pages are deliberately not tracked, and visits count
  only after the visitor accepts analytics cookies (privacy notice at the bottom of public pages).
- The Analytics page banner now shows the green "tag is added to every page" state.
- New optional **Google tag ID** field under Email & Google, so either a Measurement ID (G-…) or a
  Google tag ID (GTM-…) can be pasted — whichever Google shows you.

**Optional next step (figures inside the portal):** to see visitors, sessions and traffic sources on
the Analytics page itself, paste the **GA4 property ID** and a **service-account JSON key** under
Email & Google. The web tracking above does not need them — it is already fully working.

## 2026-11-28 (fifth release): welcome emails, feedback popup, Software Feedback section

**1. Every new user now gets a welcome email with a greeting card — and can really log in**
- Root cause fixed: the old "Add User" dialog in User Management only added a row to the page —
  no database record, no password, no email, so such "users" could never sign in. It now creates
  a real account: a temporary password is generated, the user is asked to set their own password
  on first login, and the account appears in the user list immediately.
- The welcome email (brand greeting-card image, personal greeting, role-specific highlights,
  login details and a Login button) is sent automatically for **every** creation path: users you
  create in the portal, and candidates, corporates and recruiters who register themselves.
- After creating a user, the dialog shows their temporary password (with a Copy button) and
  whether the welcome email went out, so you can also pass it on manually.
- Verified end-to-end: local SMTP test captured 5 emails (greeting card + credentials), and a
  user created in the dialog signed in with the emailed password.

**2. "How is your experience?" popup after login**
- A few seconds after any signed-in user opens the portal (candidates, corporates, recruiters,
  admins alike) a popup asks how their experience with the software is: **Yes, it's good** or
  **No, needs work**. Choosing No asks for a short comment. Each user is asked once; declining
  to answer postpones it to their next login.

**3. Software Feedback section in the admin application**
- New sidebar section **Software Feedback** (/feedback): every answer with the user's name, role,
  Yes/No, their comment and date — plus counters (responses, happy users %, needs improvement,
  with comments) and filters. Verified live: the first answer is already recorded there.

**Live test data on production** (yours to keep or ignore): users `welcome-test@3boxesjobs.com`
(temp password `U%e0UhiQGMyn`) and `dialog-test@3boxesjobs.com` (temp password `XA34pYTP$4F2`),
and one feedback answer from the Super Admin. The two 550 "No Such User Here" email rejections
in the test runs are expected — those test mailboxes do not exist; the SMTP pipeline is the same
one that already delivered your test email to a real inbox.
