# Front-end & Back-end Dummy-Data Audit — 2026-11-29

Scope: audit the whole portal (front end + API), remove all dummy/demo data so the production portal only ever shows live data. Status: code cleanup COMPLETE, type-checked (61 → 8 errors), production build PASSED, committed and pushed to `main` (Vercel deploy follows automatically). Production DB record cleanup = NOT done yet (see below).

## Removed entirely

1. **Demo login credentials UI** — `src/lib/demo-credentials.ts` deleted; demo quick-fill banners removed from AuthDialog, AuthPage, IntegratedLoginPage, LandingPage, PortalFooter. No more "Password: demo123" anywhere.
2. **In-memory demo database** — `src/lib/memory-store.ts` (2,018 lines) deleted.
3. **AI Interview route** (`/api/ai-interview`) — rewritten Prisma-only: removed `memoryStore.isDbAvailable()` gates, removed `ensureSeedData()` calls (that function no longer existed — the feature was broken), removed all "demo mode" fabricated responses (`demo-*` session ids). Now real 503 on DB failure.
4. **Seed / data-injection routes deleted**: `/api/seed`, `/api/seed-candidates` (created fake candidates with `Welcome@123`), `/api/seed-production`, `/api/sync-live-data`, `/api/live-dataset` (served the scrape dataset publicly). No back door can fabricate users/jobs anymore.
5. **fix-schema demo-user upsert** (`/api/admin/fix-schema`) — was upserting 7 demo users and resetting their passwords (incl. the real admin's) to `demo123` on every run. Removed; endpoint now heals schema only.

## Replaced with live data

6. **Landing page stats bar** — was `10,000+ jobs / 5,000+ companies / 50,000+ candidates / 1,000+ interviews` (fabricated). Now real counts from `/api/data-refresh` (added an `aiInterviews` count), bar hidden until loaded.
7. **Landing page + HomePage "Companies that hire through us" marquees** — were hard-coded TCS/Google/Amazon/Microsoft endorsements. Now the real employers behind live listings, section hidden when there are none.
8. **Landing page testimonials** — fake personas (Priya M. @ Google etc.) removed.
9. **Landing page job detail sidebar** — Company Info widget hard-coded "Technology / 1,000-5,000 / Founded 2010 / +91 123… / hr@company.com"; now real corporate industry/size/location/website. "Expiration: 30 days left" → computed from `closingDate`.
10. **IntegratedLoginPage stats** — was `50K+ / 10K+ / 2M+ / 95% match rate`; now real counts, grid 4→3.
11. **HomePage phone mock-up** — "Hello, Priya!" + fake Google/Amazon job cards → generic copy, no fake salaries.
12. **Recruiter pipeline** — was 45/32/18/12/5/3 with fake names; now real application counts by status from `/api/applications`.
13. **Recruiter interviews list** — was 3 fake rows (Sanjay Patel @ TechCorp…); now real interviews from `/api/interviews`.
14. **Recruiter analytics** — was "150 placements / 12 this month / 14 days / 85% accept rate"; now placements (profile), pipeline applications, upcoming interviews.
15. **JobSeeker dashboard cards** — removed fake "Profile Viewed 165 / New Messages 23 / Articles 8 / CV 2" and every fake `+25%` trend badge; cards now real counts (applications, interviews, trainings, saved jobs, CVs, skills) from `/api/analytics`.
16. **Corporate dashboard** — fake `+12% / +8% / +25% / -3%` trends removed; cards labelled "live count from your company account".
17. **ApplicationTracker** — 10 demo applications (Google/Stripe/Meta…) deleted; personal tracker starts empty.
18. **CandidateBuddy** — dead `generateSimulatedJobs()` (15 fake jobs, fake companies, fake URLs, random match scores) deleted; live search from real `/api/jobs` remains.
19. **InterviewScheduler** — removed fabricated Google Meet links (random `meet.google.com/xxx` URLs saved to real interviews) and Zoom/Teams placeholder URLs; scheduler must paste the real meeting URL, validated before save.
20. **Training completion** — client sent fabricated `score: 85` (API ignored it) while the toast claimed "skills auto-updated". Score removed; skill auto-update now really implemented server-side (course skills merged into the candidate profile on completion).

## Fabricated numbers made honest

21. **Admin revenue report** — was `offers × ₹2,500 + applications × ₹50` (invented money). Now real subscription revenue from `Subscription` + `SubscriptionPlan.price` (₹0 until real paid subscriptions exist); applications/offers stay as real counts.
22. **OTP route** — dev-only code logging kept; noted (not a data issue): SMS delivery is still an unconfigured TODO — phone-OTP login cannot complete in production until an SMS provider is added.

## Type-check & build

- `tsc --noEmit`: **61 errors → 8** (only 2 inside `src/`; the rest are in non-deployed `scripts/`, `examples/`, `skills/` folders). Fixed: otplib API misuse (2FA verify/URI — was broken at runtime), `setMonths` typo (analytics 6-month window was silently wrong), NextAuth session/JWT typings (new `src/types/next-auth.d.ts`), crypto.randomInt, SoftwareFeedbackPopup saving-state, fake Google-Meet typing issues, etc.
- `npm run build`: **passes**.

## NOT done (next step)

- **Production database record cleanup**: deleting the demo/test users (`seeker@…`, `recruiter@…`, `hrmanager@…`, `interviewer@…`, seeded scrape rows, `Welcome@123` candidates) and resetting fabricated fields in the live Neon DB. The code can no longer recreate them, but existing rows in Neon must be deleted by a read-only inventory + backup + delete pass. All inventory/backup scripts exist under `scripts/` (`inspect-production-data.py`, `summarize-inventory.py`).
- Browser smoke-test of key pages after deploy (build + local verification done).

All work is committed on `main` and pushed — Vercel deploys automatically.
