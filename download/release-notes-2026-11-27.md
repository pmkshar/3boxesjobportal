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
