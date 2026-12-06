/**
 * Daily agent-team run: every agent performs its real checks against the
 * live portal, files proposals for anything it wants to change, and the
 * CEO (mahesh@marqaitech.com) gets one daily report. Proposals are applied
 * ONLY after approval — via the e-mail approve links or the admin UI.
 */

import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email/sender'
import {
  AGENT_BY_SLUG, AGENT_ROSTER, CEO_EMAIL, SITE_NAME, createProposal, ensureRoster, sendProposalEmail, siteUrl,
} from '@/lib/agent-team'

const MAX_PROPOSALS_PER_RUN = 5

// ─── Evergreen article backlog (SEO Content Writer) ───────────────
const ARTICLE_BACKLOG = [
  {
    slug: 'how-to-write-a-cv-that-passes-ats-screening-in-kenya-2025',
    title: 'How to Write a CV That Passes ATS Screening in Kenya (2025 Guide)',
    tags: 'CV, ATS, job search, Kenya',
    excerpt: 'Most Kenyan employers screen CVs with software before a human reads them. Here is how to format and write a CV that passes the first robot round.',
    body: `# How to Write a CV That Passes ATS Screening in Kenya (2025 Guide)

An applicant tracking system (ATS) reads your CV before any recruiter does. If the software cannot parse your file, you are rejected without a human ever seeing your name. This guide shows you exactly how to format a CV that survives that first round.

## Use a simple, parseable layout

ATS software reads text left to right, top to bottom. Fancy two-column templates, text boxes and graphics break that reading order. Use one column, standard section headings (Experience, Education, Skills), and a normal font such as Arial or Calibri at 10.5–12pt. Save as PDF unless the advert asks for DOCX.

## Match the keywords in the job advert

ATS scoring compares your CV against the advert. If the advert says "customer onboarding", do not write "client orientation". Use the employer's exact phrases for skills you genuinely have, in your Skills section and inside your experience bullets.

## Write bullets that carry evidence

Replace duties with outcomes. "Sold 120 accounts monthly, 18% above team average" beats "responsible for sales". Keep each bullet to one line, start with a verb, and quantify whatever you can: revenue, customers, accuracy, time saved.

## Kenya-specific details that matter

Include your phone in international format (+254…) and a professional email address. State your county and willingness to relocate — many ATS filters screen by location. List your degree exactly as the transcripts name it, because credential verification queries match on the exact name.

## Check your CV before you send it

Upload your CV to your 3 Boxes Jobs profile — the parser shows you exactly how software reads your file. If sections come back jumbled or missing, reformat and upload again. Recruiters search the platform by skills and titles, so a clean, keyword-matched CV gets found more often.`,
  },
  {
    slug: 'interview-questions-every-kenyan-employer-asks',
    title: '7 Interview Questions Every Kenyan Employer Asks — and How to Answer Them',
    tags: 'interviews, career advice',
    excerpt: 'From "tell me about yourself" to salary talk — model answers for the questions that show up in almost every Kenyan interview room.',
    body: `# 7 Interview Questions Every Kenyan Employer Asks — and How to Answer Them

Interview styles vary, but a small set of questions appears in nearly every room in Nairobi, Mombasa and Kisumu. Prepare these seven and you are ready for most of the conversation.

## 1. Tell me about yourself

Two minutes, professional, structured: your current role, your strongest relevant achievement, and why this role is the logical next step. Do not recite your CV chronologically — the interviewer has already read it.

## 2. Why do you want to work here?

Show you researched the company: a product, a recent move, a value you genuinely respect. Then connect it to your skills. "Your agency expanded into Nakuru; I grew a similar branch" is an answer, "you are a good company" is not.

## 3. What is your greatest weakness?

Pick a real, non-fatal weakness and pair it with the fix. "I used to over-edit my reports and miss deadlines; now I timebox drafting and get a colleague's review" shows self-awareness and improvement.

## 4. Where do you see yourself in five years?

Ambition that is plausible inside the employer's world: deeper expertise, team leadership, bigger accounts. Interviewers ask this to check you will stay, not to test your imagination.

## 5. Why are you leaving your current job?

Neutral and forward-looking. Growth, new challenge, relocation — never your manager's personality. Kenyan interviewers probe this hard; one sentence of complaint can end the interview.

## 6. What is your salary expectation?

Give a researched range, not a single number, and anchor it to the market for the role and county. If pressured early, ask what range the role is budgeted at first.

## 7. Do you have any questions for us?

Always ask two: one about success in the role ("what would the first 90 days need to achieve?") and one about the team or growth path. No questions reads as no interest.

Practise your answers out loud — once each — and bring printed CV copies plus your ID. Set job alerts on 3 Boxes Jobs so interview invitations reach you the moment recruiters send them.`,
  },
  {
    slug: 'hiring-in-kenya-what-employers-must-know-2025',
    title: 'Hiring in Kenya: What Employers Must Get Right in 2025',
    tags: 'employers, hiring, HR',
    excerpt: 'Job adverts, screening, offers and onboarding — the mistakes Kenyan employers make that cost them the best candidates, and how to avoid them.',
    body: `# Hiring in Kenya: What Employers Must Get Right in 2025

The employers who win talent in Kenya share three habits: fast processes, honest adverts and respectful screening. Here is what to get right at each stage.

## Write adverts candidates can act on

State the salary range, the county and the working pattern (onsite/hybrid/remote) in the advert. Kenyan candidates apply far more when pay is visible — adverts without ranges attract half the response and lose the strongest applicants to adverts that are honest.

## Screen with structure, not instinct

Define 4–6 must-have skills before you post, and score every CV against them. Structured screens cut bias and halve time-to-hire. The 3 Boxes Jobs screening tools score candidates against your must-haves automatically, so the shortlist arrives ranked.

## Move fast after the shortlist

Top candidates receive offers within a week of applying. If your process takes three rounds and a month, you are selecting from whoever is still available, not whoever is best. Two interviews and one practical task is enough for most roles.

## Make offers that survive scrutiny

Put the salary, benefits, probation terms and working location in a written offer the same day the decision is made. Verbal offers in Kenya are routinely declined a day later for written ones from competitors.

## Onboard deliberately

Give every new hire a written 30/60/90 plan and a named buddy. Roles with a structured first week are dramatically less likely to fail probation.

Post your next role on 3 Boxes Jobs — verified candidates, structured screening and application tracking are included from day one.`,
  },
  {
    slug: 'remote-work-jobs-kenya-get-started-guide',
    title: 'Remote Work From Kenya: How to Land Your First International Job',
    tags: 'remote work, international, careers',
    excerpt: 'Global employers hire Kenyan talent every day. The skills, portfolio and profile setup that make you visible to them.',
    body: `# Remote Work From Kenya: How to Land Your First International Job

Thousands of global companies now hire from Kenya — support, development, design, writing, virtual assistance. Landing the first one is about visibility and proof.

## Pick a lane and go deep

"Virtual assistant" is a category, not a skill. "HubSpot CRM setup and inbox management for SaaS founders" is a service international clients search for. Choose one narrow offer you can evidence.

## Build proof, not promises

International employers cannot call your cousin. Public proof works: a portfolio site, GitHub commits, writing samples, Loom videos of your process. Two weeks of building proof outweighs six months of applying blindly.

## Set up your profile like a professional

Use a clear photo, international-format phone, and state your timezone overlap (EAT mornings overlap Europe; EAT afternoons overlap US East). List hardware and internet reliability — remote employers screen for both.

## Apply where the jobs actually are

On 3 Boxes Jobs, filter by remote roles and set alerts so matched postings reach you first. Application volume matters less than response speed: answering an interview invitation within an hour is a real advantage.

## Price for the market, not for sympathy

International rates are quoted monthly in USD or EUR. Research the role's global rate band and position yourself in the lower third until you have two reviews — then raise.

The first remote role is the hard one; after twelve months of international references, competition shifts in your favour.`,
  },
]

// ─── Improvement backlogs (concrete, portal-specific) ─────────────
const IMPROVEMENT_BACKLOG: Record<string, Array<{ title: string; summary: string; details: string }>> = {
  'backend-architect': [
    {
      title: 'Add rate limiting to public enquiry and registration endpoints',
      summary: 'Cap POST /api/enquiries and registration at 10 requests/IP/minute to stop spam floods.',
      details: 'Add an in-memory sliding-window limiter keyed by x-forwarded-for in src/app/api/enquiries/route.ts and the registration route; return 429 with a retry-after header. ~40 lines.',
    },
    {
      title: 'Paginate the admin users list beyond 200 rows',
      summary: 'Admin Users view loads a fixed page; add cursor pagination for scalability.',
      details: 'Extend GET /api/admin/users with a cursor param and update the admin users table to a Load-more control. Prevents a full-table fetch as registrations grow.',
    },
    {
      title: 'Add idempotency keys to application submission',
      summary: 'Double-taps on Apply can create duplicate applications; accept an idempotency key.',
      details: 'Client sends a UUID in the apply POST; server checks a unique index before insert. Removes duplicate-application complaints.',
    },
  ],
  'frontend-developer': [
    {
      title: 'Add skeleton loaders to the find-jobs results grid',
      summary: 'Replace the spinner with job-card skeletons for a perceived-speed win on slow connections.',
      details: 'Swap the Loader2 spinner in JobSearchView for a 6-card skeleton grid using the existing card shell. Pure presentational change.',
    },
    {
      title: 'Show salary ranges on public job cards',
      summary: 'Jobs with disclosed salaries convert far better; render the range chip on every card.',
      details: 'Job cards already receive salaryMin/salaryMax — render a compact "KSh X–Y" chip next to location when present.',
    },
    {
      title: 'Add an empty-state CTA to zero-result searches',
      summary: 'A no-results page should suggest clearing filters and browsing popular categories.',
      details: 'When loadJobs returns 0 results, render filter-clear + 3 top-category links instead of blank space.',
    },
  ],
  'database-optimizer': [
    {
      title: 'Composite index on Application (jobId, status)',
      summary: 'The employer dashboard counts applications per status; this index removes a full scan.',
      details: 'ALTER TABLE "Application" … add index ("jobId","status"). Ship as self-heal DDL in src/lib/db.ts (idempotent IF NOT EXISTS).',
    },
    {
      title: 'Archive PageView rows older than 90 days to a rollup',
      summary: 'Analytics tables grow fastest; keep the hot table small by rolling up daily.',
      details: 'Nightly: insert per-path/per-country daily counts into a PageViewDaily rollup, delete originals >90d. Keeps dashboards fast on Neon.',
    },
  ],
  'performance-engineer': [
    {
      title: 'Long-cache static assets and the APK',
      summary: 'Versioned assets should be immutable; the APK is already no-store — verify and document.',
      details: 'Confirm Next.js asset immutability headers, and keep /3boxes-jobs-app(.*)?.apk at no-store so new releases propagate instantly (already set in vercel.json).',
    },
    {
      title: 'Preconnect to the CDN and fonts on the homepage',
      summary: 'Shaves ~100–200ms TTFB on first paint for repeat visitors.',
      details: 'Add <link rel="preconnect"> hints for the font/CDN origins in src/app/layout.tsx.',
    },
  ],
  'devops-troubleshooter': [
    {
      title: 'Add uptime alerts for the five critical routes',
      summary: 'Wire the daily smoke results to an e-mail alert when any critical route fails twice in a row.',
      details: 'Extend the agent daily run: keep yesterday\'s smoke results; on two consecutive failures send an immediate alert e-mail to the CEO.',
    },
    {
      title: 'Document the env-var contract for deploys',
      summary: 'One page listing every required Vercel env var and what breaks when it is missing.',
      details: 'DATABASE_URL, DATABASE_PROVIDER, NEXT_PUBLIC_SITE_URL, AGENT_CEO_EMAIL, SMTP/Resend keys, GA credentials. Prevents cold-start misconfigurations.',
    },
  ],
}

interface RunResult {
  date: string
  proposalsCreated: number
  proposals: Array<{ id: string; agentSlug: string; title: string; category: string }>
  smoke: Array<{ route: string; status: number; ms: number }>
  metrics: {
    sessionsToday: number; viewsToday: number; searchesToday: number
    newUsersToday: number; activeJobs: number; newEnquiries: number; pendingApprovals: number
    topCountry: string | null; topCity: string | null
  }
  reportSent: boolean
}

async function fetchWithTimeout(url: string, ms = 8000): Promise<{ status: number; ms: number; headers: Headers }> {
  const start = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: 'manual' })
    return { status: res.status, ms: Date.now() - start, headers: res.headers }
  } finally {
    clearTimeout(timer)
  }
}

function descriptionFromPage(page: { title: string; content: string }): string {
  const plain = page.content.replace(/[#*\-]/g, ' ').replace(/\s+/g, ' ').trim()
  const base = `${page.title} — ${plain}`.slice(0, 240)
  return base.slice(0, base.lastIndexOf(' ', 155) > 60 ? base.lastIndexOf(' ', 155) : 155)
}

export async function runAgentTeam(): Promise<RunResult> {
  await ensureRoster()
  const today = new Date().toISOString().slice(0, 10)
  const dayIndex = Math.floor(Date.parse(today) / 86400000)

  // ── Metrics (Data Scientist) ─────────────────────────────────
  const dayStart = new Date(`${today}T00:00:00.000Z`)
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const views = await db.pageView.findMany({ where: { createdAt: { gte: dayStart } }, select: { sessionId: true, searchQuery: true, country: true, city: true } })
  const sessionsToday = new Set(views.map((v) => v.sessionId)).size
  const searchesToday = views.filter((v) => v.searchQuery?.trim()).length
  const countryCount = new Map<string, number>()
  const cityCount = new Map<string, number>()
  for (const v of views) {
    if (v.country) countryCount.set(v.country, (countryCount.get(v.country) ?? 0) + 1)
    if (v.city) cityCount.set(`${v.city}, ${v.country}`, (cityCount.get(v.city) ?? 0) + 1)
  }
  const topOf = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  const [newUsersToday, activeJobs, newEnquiries, pendingBefore] = await Promise.all([
    db.user.count({ where: { createdAt: { gte: dayStart } } }),
    db.job.count({ where: { status: 'ACTIVE' } }),
    db.enquiry.count({ where: { createdAt: { gte: yesterday } } }),
    db.agentProposal.count({ where: { status: 'pending_approval' } }),
  ])

  // ── Smoke tests (Test Automator) ─────────────────────────────
  const base = siteUrl()
  const smokeRoutes = ['/find-jobs', '/about', '/contact', '/blog', '/sitemap.xml']
  const smoke: RunResult['smoke'] = []
  for (const route of smokeRoutes) {
    try {
      const r = await fetchWithTimeout(`${base}${route}`)
      smoke.push({ route, status: r.status, ms: r.ms })
    } catch {
      smoke.push({ route, status: 0, ms: 8000 })
    }
  }

  // ── Security audit (Security Auditor) ────────────────────────
  let headerFindings: string[] = []
  let authWallOk = true
  try {
    const home = await fetchWithTimeout(base)
    const missing: string[] = []
    if (!home.headers.get('strict-transport-security')) missing.push('Strict-Transport-Security')
    if (!home.headers.get('x-content-type-options')) missing.push('X-Content-Type-Options')
    if (!home.headers.get('x-frame-options') && !(home.headers.get('content-security-policy') ?? '').includes('frame-ancestors')) missing.push('X-Frame-Options (or CSP frame-ancestors)')
    headerFindings = missing
    const probe = await fetchWithTimeout(`${base}/api/admin/users`)
    authWallOk = probe.status === 401 || probe.status === 403
  } catch {
    headerFindings = ['(audit probe could not reach the site this run)']
  }

  // ── Build the day's proposals (max 5, prioritised) ───────────
  const wanted: Array<Parameters<typeof createProposal>[0] & { priority: number }> = []

  if (headerFindings.length > 0 || !authWallOk) {
    wanted.push({
      priority: 0,
      agentSlug: 'security-auditor',
      category: 'security',
      title: `Security hardening: ${headerFindings.length} header gap${headerFindings.length === 1 ? '' : 's'}${authWallOk ? '' : ' + admin auth-wall check'}`,
      summary: `Missing security headers: ${headerFindings.join(', ') || 'none'}. Admin API auth wall ${authWallOk ? 'OK (401 on unauthenticated)' : 'DID NOT return 401 — investigate immediately'}.`,
      details: `Add the missing headers via vercel.json "headers":\n${headerFindings.map((h) => `- ${h}: e.g. strict-transport-security "max-age=63072000; includeSubDomains; preload"`).join('\n')}\n\nAdmin auth-wall probe: GET /api/admin/users without a token → expected 401/403.`,
      autoAppliable: false,
    })
  }

  const thinPages = await db.sitePage.findMany({ where: { published: true } })
  for (const page of thinPages) {
    if (!page.metaDescription || page.metaDescription.length < 50) {
      wanted.push({
        priority: 1,
        agentSlug: 'seo-meta-optimizer',
        category: 'seo',
        title: `Fix thin meta description on /${page.slug}`,
        summary: `The page /${page.slug} ${page.metaDescription ? `has a ${page.metaDescription.length}-character description` : 'has no meta description'}; Google truncates or invents copy. Replace with a generated 150–160-character summary.`,
        details: `Proposed meta description:\n"${descriptionFromPage(page)}"`,
        autoAppliable: true,
        applyAction: `update_meta:${page.slug}`,
        applyPayload: descriptionFromPage(page),
      })
    }
  }

  const recentPosts = await db.blogPost.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * 86400000) } } })
  if (recentPosts === 0) {
    const article = ARTICLE_BACKLOG[dayIndex % ARTICLE_BACKLOG.length]
    wanted.push({
      priority: 2,
      agentSlug: 'seo-content-writer',
      category: 'content',
      title: `Publish blog article: ${article.title}`,
      summary: article.excerpt,
      details: `Full article ready (approx. ${Math.round(article.body.split(/\s+/).length)} words). Publishes to /blog on approval.\n\nFirst lines:\n${article.body.slice(0, 400)}…`,
      autoAppliable: true,
      applyAction: 'publish_blog',
      applyPayload: JSON.stringify(article),
    })
  }

  const freshEnquiries = await db.enquiry.findMany({ where: { createdAt: { gte: yesterday }, status: 'new' }, orderBy: { createdAt: 'desc' }, take: 2 })
  for (const enquiry of freshEnquiries) {
    const isEmployer = /hire|post|employer|company|pricing|candidates/i.test(`${enquiry.subject ?? ''} ${enquiry.message}`)
    const reply = `Hi ${enquiry.name},\n\nThank you for contacting 3 Boxes Jobs${enquiry.subject ? ` about "${enquiry.subject}"` : ''}.\n\n${
      isEmployer
        ? 'Our employer team can help you post the role, set screening criteria and reach verified candidates — usually the same day the posting goes live. Could you share the role title, county and whether the position is onsite or remote?'
        : 'We are happy to help. If your question is about a specific application, reply with the job title and we will check its status with the employer. You can also browse live roles any time and set alerts so matched jobs reach you first.'
    }\n\nBest regards,\nThe 3 Boxes Jobs Team`
    wanted.push({
      priority: 3,
      agentSlug: 'customer-support',
      category: 'support',
      title: `Reply to enquiry from ${enquiry.name} (${enquiry.email})`,
      summary: `${enquiry.subject || '(no subject)'} — ${enquiry.message.slice(0, 90)}…`,
      details: `Draft reply:\n\n${reply}`,
      autoAppliable: true,
      applyAction: `send_reply:${enquiry.id}`,
      applyPayload: JSON.stringify({ to: enquiry.email, subject: `Re: ${enquiry.subject || 'Your 3 Boxes Jobs enquiry'}`, body: reply }),
    })
  }

  const rotating = ['backend-architect', 'frontend-developer', 'database-optimizer', 'performance-engineer', 'devops-troubleshooter']
  const backlogAgent = rotating[dayIndex % rotating.length]
  const backlogItem = IMPROVEMENT_BACKLOG[backlogAgent][dayIndex % IMPROVEMENT_BACKLOG[backlogAgent].length]
  wanted.push({
    priority: 4,
    agentSlug: backlogAgent,
    category: 'code',
    title: backlogItem.title,
    summary: backlogItem.summary,
    details: backlogItem.details,
    autoAppliable: false,
  })

  const ranked = wanted.sort((a, b) => a.priority - b.priority).slice(0, MAX_PROPOSALS_PER_RUN)
  const created: RunResult['proposals'] = []
  for (const item of ranked) {
    delete (item as { priority?: number }).priority
    const proposal = await createProposal(item)
    created.push({ id: proposal.id, agentSlug: proposal.agentSlug, title: proposal.title, category: proposal.category })
    await sendProposalEmail(proposal).catch((e) => console.error('[agent-team] proposal e-mail failed:', e))
  }

  // ── Daily report to the CEO ──────────────────────────────────
  const metrics = {
    sessionsToday, viewsToday: views.length, searchesToday, newUsersToday, activeJobs, newEnquiries,
    pendingApprovals: pendingBefore + created.length,
    topCountry: topOf(countryCount), topCity: topOf(cityCount),
  }
  const result: RunResult = { date: today, proposalsCreated: created.length, proposals: created, smoke, metrics, reportSent: false }

  const smokeRows = smoke.map((s) => `<tr><td style="padding:6px 12px">/${s.route.replace(/^\//, '')}</td><td style="padding:6px 12px">${s.status === 0 ? 'TIMEOUT' : s.status}</td><td style="padding:6px 12px">${s.ms} ms</td></tr>`).join('')
  const proposalRows = created.map((p) => `<tr><td style="padding:6px 12px">${AGENT_BY_SLUG.get(p.agentSlug)?.name ?? p.agentSlug}</td><td style="padding:6px 12px">${p.title}</td><td style="padding:6px 12px">${p.category}</td></tr>`).join('') || '<tr><td colspan="3" style="padding:6px 12px">No new proposals today — everything healthy.</td></tr>'
  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:680px;margin:0 auto;color:#1e293b">
    <h2 style="color:#05264e;margin-bottom:2px">Daily Agent Team Report — ${today}</h2>
    <p style="color:#64748b;font-size:13px;margin-top:0">${SITE_NAME} · ${AGENT_ROSTER.length} agents · approval rule: no change without your approval</p>
    <h3 style="font-size:15px;color:#05264e">Portal today</h3>
    <table style="border-collapse:collapse;background:#f8fafc;width:100%">
      <tr><td style="padding:6px 12px">Sessions / views</td><td style="padding:6px 12px"><b>${metrics.sessionsToday}</b> / <b>${metrics.viewsToday}</b></td></tr>
      <tr><td style="padding:6px 12px">Searches made today</td><td style="padding:6px 12px">${metrics.searchesToday}</td></tr>
      <tr><td style="padding:6px 12px">New users · Active jobs</td><td style="padding:6px 12px">${metrics.newUsersToday} · ${metrics.activeJobs}</td></tr>
      <tr><td style="padding:6px 12px">New enquiries (24h)</td><td style="padding:6px 12px">${metrics.newEnquiries}</td></tr>
      <tr><td style="padding:6px 12px">Top traffic</td><td style="padding:6px 12px">${metrics.topCountry ?? '—'} · ${metrics.topCity ?? '—'}</td></tr>
    </table>
    <h3 style="font-size:15px;color:#05264e">Smoke tests</h3>
    <table style="border-collapse:collapse;background:#f8fafc;width:100%">${smokeRows}</table>
    <h3 style="font-size:15px;color:#05264e">Proposals filed today (${created.length}) — each one has its own approve/reject e-mail</h3>
    <table style="border-collapse:collapse;background:#f8fafc;width:100%">${proposalRows}</table>
    <p style="font-size:13px;color:#475569">Pending approvals total: <b>${metrics.pendingApprovals}</b>. Approve or reject from the e-mails above, or from the admin <a href="${base}/agent-team">Agent Team</a> page. Nothing changes until you approve.</p>
  </div>`
  const mail = await sendEmail({ to: CEO_EMAIL, subject: `[${SITE_NAME}] Daily agent report — ${today} (${created.length} proposals)`, html })
  result.reportSent = mail.success

  await db.agentDailyLog.create({
    data: {
      stats: JSON.stringify({ smoke: result.smoke, metrics: result.metrics, proposals: result.proposals }),
      summary: `${created.length} proposals filed; report ${mail.success ? 'sent' : 'FAILED to send'} to ${CEO_EMAIL}`,
      reportSent: mail.success,
    },
  })
  await db.agentMember.updateMany({ data: { lastRunAt: new Date(), totalRuns: { increment: 1 } } })

  return result
}
