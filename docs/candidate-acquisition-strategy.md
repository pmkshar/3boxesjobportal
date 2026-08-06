# Candidate Acquisition & Onboarding Strategy
## 3 Boxes Jobs — Live Data Acquisition Plan

---

## 1. Live Candidate Data Sources

### Primary Sources (Free / Low-Cost)

| Source | Type | Data Available | Rate Limit |
|--------|------|---------------|------------|
| **LinkedIn Public Profiles** | Social | Name, title, company, skills, location | Manual/Scraping (limited) |
| **Naukri.com Resume Database** | Job Board | Full resumes, contact info, salary | Employer access required |
| **Indeed Resume Search** | Job Board | Resumes, skills, experience | Free tier available |
| **GitHub Developer Profiles** | Developer | Tech stack, repos, contributions | API (5,000/hr) |
| **AngelList/Wellfound** | Startup | Candidates, startups, roles | API available |
| **College Placement Cells** | Academic | Fresh grad resumes, emails | Partnership needed |
| **HackerRank/LeetCode** | Coding | Developer skill scores, rankings | Public profiles |

### Secondary Sources (Data Partnerships)

| Source | Type | Method |
|--------|------|--------|
| **Shine.com** | Job Board | Resume database access |
| **iimjobs.com** | Premium | MBA/Management profiles |
| **Freshersworld** | Entry-Level | Fresh graduate resumes |
| **Internshala** | Internships | Student intern profiles |

---

## 2. Automated Data Acquisition Pipeline

### Phase 1: Web Scraping (Week 1-2)
```mermaid
graph LR
    A[Company Career Pages] --> B[Job Scraper]
    C[LinkedIn Public] --> B
    D[Github API] --> B
    B --> E[Data Normalizer]
    E --> F[Live Dataset JSON]
    F --> G[Neon PostgreSQL]
```

**Implementation:**
- Use `z-ai-web-dev-sdk` web search to discover company career pages
- Scrape job listings, contact emails, phone numbers from each page
- Normalize and deduplicate against existing data
- Auto-seed via `/api/data-refresh` endpoint

### Phase 2: Resume Parsing (Week 2-3)
- Accept resume uploads (DOCX/PDF) via `/api/agents/upload-resumes`
- Extract: name, email, phone, skills, experience, education
- Auto-create JOB_SEEKER profiles with parsed data
- Set `emailVerified: false` until candidate confirms

### Phase 3: Self-Registration Funnel (Ongoing)
- Landing page → Register → AI Resume Builder → Profile Complete → Match Jobs
- Email verification on signup
- Profile completion score drives matching quality

---

## 3. Candidate Onboarding Email Sequence

### Email 1: Welcome (Immediate)
- Subject: "Welcome to 3 Boxes Jobs!"
- Content: Platform overview, AI features, CTA to complete profile

### Email 2: Profile Completion (Day +1)
- Subject: "Your profile is 40% complete — finish it for 3x more matches"
- Content: Step-by-step profile completion guide

### Email 3: Job Matches (Day +3)
- Subject: "We found 12 jobs matching your skills!"
- Content: Top 5 matched jobs with apply links

### Email 4: AI Features (Day +7)
- Subject: "Try our AI Mock Interview — practice before your real one"
- Content: Feature spotlight on AI interview, resume builder

### Email 5: Weekly Digest (Recurring)
- Subject: "Your weekly job matches from 3 Boxes Jobs"
- Content: New jobs, saved job reminders, application status updates

---

## 4. Company Onboarding Email Sequence

### Email 1: Welcome (Immediate)
- Subject: "Welcome, [Company]! You're now on 3 Boxes Jobs"
- Content: Dashboard overview, how to post jobs, AI matching

### Email 2: First Job Post (Day +1)
- Subject: "Post your first job and let AI find your perfect candidate"
- Content: Step-by-step job posting guide, templates

### Email 3: Candidate Matches (Day +5)
- Subject: "50 candidates match your job requirements"
- Content: Top matched candidates with skill scores

### Email 4: Feature Deep-Dive (Day +10)
- Subject: "How [Company] uses AI to hire 3x faster"
- Content: Case study, advanced features, analytics

---

## 5. Implementation Checklist

### Immediate (Deploy Now)
- [x] Update live-data-dataset.json with real contact emails/phones
- [x] Add 40+ SME Indian companies with jobs
- [x] Add contactEmail/contactPhone/applyUrl to Job model
- [x] Add contactEmail/contactPhone to CorporateProfile model
- [x] Create `/api/onboarding/send` email API with Resend
- [x] Update data-refresh to populate contact fields
- [ ] Set up RESEND_API_KEY in Vercel environment
- [ ] Verify domain onboarding@3boxesjobs.com in Resend

### Week 1
- [ ] Build LinkedIn profile scraper (respect robots.txt)
- [ ] Set up GitHub developer profile crawler
- [ ] Create email verification flow for candidates
- [ ] Build profile completion score system

### Week 2
- [ ] Implement resume bulk upload (CSV of candidates)
- [ ] Set up college placement cell partnerships
- [ ] Create email sequence automation (drip campaigns)
- [ ] Build candidate self-registration funnel

### Week 3
- [ ] Launch onboarding email blast to all existing users
- [ ] Monitor email deliverability (Resend dashboard)
- [ ] A/B test email subject lines and CTAs
- [ ] Set up weekly job match digest cron job

---

## 6. Technical Setup for Email Sending

### Resend Configuration
1. Sign up at https://resend.com (free tier: 100 emails/day)
2. Add and verify domain: `3boxesjobs.com`
3. Create API key at https://resend.com/api-keys
4. Add `RESEND_API_KEY` to Vercel environment variables:
   ```bash
   vercel env add RESEND_API_KEY production
   ```

### Sending Onboarding Emails
```bash
# Test email
curl -X POST https://3boxesjobs.com/api/onboarding/send \
  -H "Authorization: Bearer YOUR_VERCEL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"test","testEmail":"your@email.com"}'

# Send to all candidates
curl -X POST https://3boxesjobs.com/api/onboarding/send \
  -H "Authorization: Bearer YOUR_VERCEL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"candidates"}'

# Send to all companies
curl -X POST https://3boxesjobs.com/api/onboarding/send \
  -H "Authorization: Bearer YOUR_VERCEL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"companies"}'

# Send to everyone
curl -X POST https://3boxesjobs.com/api/onboarding/send \
  -H "Authorization: Bearer YOUR_VERCEL_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"mode":"all"}'
```

### Checking Status
```bash
curl https://3boxesjobs.com/api/onboarding/send \
  -H "Authorization: Bearer YOUR_VERCEL_TOKEN"
```
