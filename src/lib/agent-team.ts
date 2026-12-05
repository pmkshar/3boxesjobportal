/**
 * The 3 Boxes Jobs agent team — roles adapted from the wshobson/agents
 * catalogue (https://github.com/wshobson/agents, MIT). Every agent runs
 * daily against the live portal, produces proposals, and — the hard rule —
 * NO code or content change happens without written approval from the CEO
 * (mahesh@marqaitech.com), who receives an e-mail with approve/reject links
 * for each proposal plus a daily team report.
 */

import { randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email/sender'
import { getSettings } from '@/lib/settings'

export const CEO_EMAIL = process.env.AGENT_CEO_EMAIL || 'mahesh@marqaitech.com'
export const SITE_NAME = '3 Boxes Jobs'

export interface AgentRole {
  slug: string
  name: string
  category: 'Engineering' | 'Quality & Security' | 'Operations' | 'Data & AI' | 'Content & SEO' | 'Support'
  focus: string
  responsibilities: string[]
  dailyDuty: string
}

/** The portal team, each mapped from the wshobson/agents catalogue. */
export const AGENT_ROSTER: AgentRole[] = [
  {
    slug: 'code-reviewer',
    name: 'Code Reviewer',
    category: 'Quality & Security',
    focus: 'Reviews every proposal for security, reliability and style before it reaches the CEO.',
    responsibilities: [
      'Reviews all code and content proposals from the team for correctness and safety',
      'Checks each proposal against OWASP risks and portal conventions',
      'Assigns a risk level (low/medium/high) and written review notes',
      'Blocks anything that would break the public site, leak data or bypass auth',
      'Only proposals it has reviewed reach the CEO approval queue',
    ],
    dailyDuty: 'Reviews all new proposals from the team and stamps each with risk level + notes before CEO review.',
  },
  {
    slug: 'security-auditor',
    name: 'Security Auditor',
    category: 'Quality & Security',
    focus: 'Daily vulnerability assessment of the live portal — headers, auth walls and injection surfaces.',
    responsibilities: [
      'Checks that every admin API rejects unauthenticated requests (expect HTTP 401)',
      'Audits security headers on public pages (HSTS, X-Content-Type-Options, X-Frame-Options)',
      'Watches registration/login endpoints for abuse patterns',
      'Proposes hardening patches with exact file paths when a gap is found',
      'Escalates anything critical as a high-risk proposal to the CEO immediately',
    ],
    dailyDuty: 'Probes the live site for missing security headers and unauthenticated admin endpoints; files hardening proposals for every gap found.',
  },
  {
    slug: 'backend-architect',
    name: 'Backend Architect',
    category: 'Engineering',
    focus: 'API design, server-side reliability and database schema evolution.',
    responsibilities: [
      'Owns the API surface (/api/**): consistency, validation, error contracts',
      'Proposes schema changes and self-heal DDL additions with migration-safe steps',
      'Reviews endpoint auth coverage (public vs hiring-roles vs admin)',
      'Designs background jobs and queue patterns for heavy work (resume parsing, e-mail)',
      'Submits implementation patches for CEO approval — never commits directly',
    ],
    dailyDuty: 'Reviews API health counters and proposes one concrete backend improvement from its improvement backlog.',
  },
  {
    slug: 'frontend-developer',
    name: 'Frontend Developer',
    category: 'Engineering',
    focus: 'React components, public pages and user-facing polish.',
    responsibilities: [
      'Owns the public pages (home, find-jobs, jobs, blog, content pages)',
      'Proposes UI improvements: responsive fixes, accessibility, loading states',
      'Keeps the design kit (3 Boxes blue, spacing, typography) consistent',
      'Flags broken links, empty states and layout overflow issues found in daily checks',
      'Submits component patches for CEO approval — never commits directly',
    ],
    dailyDuty: 'Walks the public pages for broken links and empty states; proposes one concrete frontend improvement from its backlog.',
  },
  {
    slug: 'test-automator',
    name: 'Test Automator',
    category: 'Quality & Security',
    focus: 'Daily smoke tests of the critical user flows and API health.',
    responsibilities: [
      'Runs the daily smoke suite: home, find-jobs, job detail, register, contact, enquiry POST',
      'Checks every public API answers within the latency budget',
      'Verifies the APK download link and sitemap.xml are healthy',
      'Proposes new automated tests for every bug it finds (patch for CEO approval)',
      'Keeps the smoke checklist in the daily report so regressions are visible',
    ],
    dailyDuty: 'Probes the critical public routes and APIs and records pass/fail in the daily report; files a proposal for any failure.',
  },
  {
    slug: 'devops-troubleshooter',
    name: 'DevOps Troubleshooter',
    category: 'Operations',
    focus: 'Deploy health, error triage and release readiness.',
    responsibilities: [
      'Monitors the production deploy (Vercel build state, cold-start errors)',
      'Triages API 5xx patterns and proposes fixes with exact cause and patch',
      'Owns release hygiene: env vars, cron schedules, cache headers',
      'Keeps the rollback story ready (previous deploy URL, DB restore points)',
      'Submits infra changes as proposals for CEO approval',
    ],
    dailyDuty: 'Checks deploy health and release hygiene; proposes one operational improvement from its backlog when nothing is broken.',
  },
  {
    slug: 'database-optimizer',
    name: 'Database Optimizer',
    category: 'Operations',
    focus: 'Query plans, indexes and data growth on PostgreSQL (Neon).',
    responsibilities: [
      'Watches table growth (PageView, LoginActivity, applications) against row budgets',
      'Proposes composite indexes for hot query paths before they get slow',
      'Reviews new Prisma queries in merged code for N+1 and full scans',
      'Plans archiving/partitioning for analytics tables growing past 90 days',
      'Submits index/migration proposals as self-heal DDL patches for CEO approval',
    ],
    dailyDuty: 'Measures table growth and proposes one index or archiving improvement from its backlog.',
  },
  {
    slug: 'performance-engineer',
    name: 'Performance Engineer',
    category: 'Engineering',
    focus: 'Page weight, latency budgets and caching.',
    responsibilities: [
      'Measures public page sizes and TTFB; keeps pages under the latency budget',
      'Proposes image, font and bundle reductions with measured before/after',
      'Reviews cache headers on static assets and API responses',
      'Flags any route whose payload grows week over week',
      'Submits optimisation patches for CEO approval',
    ],
    dailyDuty: 'Times the public routes and proposes one measurable performance improvement from its backlog.',
  },
  {
    slug: 'seo-content-writer',
    name: 'SEO Content Writer',
    category: 'Content & SEO',
    focus: 'One publish-ready, SEO-optimised blog article per week for the portal blog.',
    responsibilities: [
      'Drafts one job-search/hiring article weekly targeting long-tail Kenya/East-Africa job keywords',
      'Writes full markdown bodies with H2 structure, bullets and a CTA to live jobs',
      'Supplies meta title + description for every draft',
      'Never publishes — every article waits for CEO approval',
      'On approval the article is published to /blog automatically',
    ],
    dailyDuty: 'Checks the blog freshness (one post per week target) and files a full draft article as a proposal when due.',
  },
  {
    slug: 'seo-meta-optimizer',
    name: 'SEO Meta Optimizer',
    category: 'Content & SEO',
    focus: 'Meta titles and descriptions across every public page.',
    responsibilities: [
      'Audits meta titles/descriptions for length, keyword and uniqueness',
      'Flags pages with missing or thin meta descriptions (<50 chars)',
      'Proposes corrected metadata with exact copy — auto-applied on approval',
      'Watches the sitemap for pages missing from the index',
      'Reports index health in the daily report',
    ],
    dailyDuty: 'Audits every SitePage and blog post metadata; files copy fixes as auto-appliable proposals for thin or missing descriptions.',
  },
  {
    slug: 'data-scientist',
    name: 'Data Scientist',
    category: 'Data & AI',
    focus: 'Daily analytics digest — traffic, users, searches and geography.',
    responsibilities: [
      'Builds the daily metrics snapshot: sessions, page views, searches, new users',
      'Tracks top cities/countries and top pages week over week',
      'Flags unusual movements (traffic spikes, drops, new geographies) for the CEO',
      'Feeds the daily report and the admin Google Analytics dashboard',
      'Proposes deeper analyses (funnels, cohorts) when data patterns warrant',
    ],
    dailyDuty: 'Computes the portal-wide daily metrics and writes the analytics section of the CEO report.',
  },
  {
    slug: 'customer-support',
    name: 'Customer Support',
    category: 'Support',
    focus: 'Triages every contact-page enquiry and drafts the reply.',
    responsibilities: [
      'Triages new enquiries daily: question type, urgency, owner team',
      'Drafts a personal reply for each enquiry (job seeker vs employer tone)',
      'Escalates abusive or sensitive enquiries to the CEO directly',
      'Sends approved replies from the portal and marks the enquiry answered',
      'Reports enquiry volume and response time in the daily report',
    ],
    dailyDuty: 'Drafts replies for all enquiries from the last 24 hours; each reply is sent only after CEO approval.',
  },
]

export const AGENT_BY_SLUG = new Map(AGENT_ROSTER.map((a) => [a.slug, a]))

/** Seed the roster (idempotent, keeps run counters). */
export async function ensureRoster() {
  for (const agent of AGENT_ROSTER) {
    const existing = await db.agentMember.findUnique({ where: { slug: agent.slug } })
    if (!existing) {
      await db.agentMember.create({
        data: {
          slug: agent.slug,
          name: agent.name,
          category: agent.category,
          focus: agent.focus,
          responsibilities: JSON.stringify(agent.responsibilities),
          dailyDuty: agent.dailyDuty,
        },
      })
    }
  }
}

export interface NewProposal {
  agentSlug: string
  title: string
  category: 'code' | 'content' | 'seo' | 'security' | 'support'
  summary: string
  details: string
  autoAppliable?: boolean
  applyAction?: string
  applyPayload?: string
}

export async function createProposal(p: NewProposal) {
  const risk = p.category === 'code' || p.category === 'security' ? 'high — touches code; CEO review required'
    : p.category === 'support' ? 'medium — sends an e-mail to a real person'
    : 'low — reversible content change'
  const proposal = await db.agentProposal.create({
    data: {
      agentSlug: p.agentSlug,
      title: p.title,
      category: p.category,
      summary: p.summary,
      details: p.details,
      autoAppliable: p.autoAppliable ?? false,
      applyAction: p.applyAction ?? null,
      applyPayload: p.applyPayload ?? null,
      riskLevel: risk,
      approvalToken: randomBytes(24).toString('hex'),
      reviewNotes: `Reviewed by Code Reviewer: ${risk}. No change is applied until the CEO approves it.`,
    },
  })
  await db.agentMember.updateMany({ where: { slug: p.agentSlug }, data: { totalProposals: { increment: 1 } } })
  return proposal
}

export function approvalUrl(id: string, token: string, decision: 'approve' | 'reject'): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'
  return `${base}/api/agents/approve?id=${id}&token=${token}&decision=${decision}`
}

export function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'
}

export async function sendProposalEmail(proposal: { id: string; title: string; agentSlug: string; category: string; summary: string; riskLevel: string; approvalToken: string }) {
  const agent = AGENT_BY_SLUG.get(proposal.agentSlug)
  const approve = approvalUrl(proposal.id, proposal.approvalToken, 'approve')
  const reject = approvalUrl(proposal.id, proposal.approvalToken, 'reject')
  const html = `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:640px;margin:0 auto;color:#1e293b">
    <h2 style="color:#05264e;margin-bottom:4px">Agent proposal — approval needed</h2>
    <p style="color:#64748b;font-size:13px;margin-top:0">${SITE_NAME} agent team</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#f8fafc">
      <tr><td style="padding:8px 12px;font-weight:bold;width:130px">Agent</td><td style="padding:8px 12px">${agent?.name ?? proposal.agentSlug} (${proposal.agentSlug})</td></tr>
      <tr><td style="padding:8px 12px;font-weight:bold">Type</td><td style="padding:8px 12px">${proposal.category} · ${proposal.riskLevel}</td></tr>
      <tr><td style="padding:8px 12px;font-weight:bold">Title</td><td style="padding:8px 12px">${proposal.title}</td></tr>
      <tr><td style="padding:8px 12px;font-weight:bold;vertical-align:top">Summary</td><td style="padding:8px 12px">${proposal.summary}</td></tr>
    </table>
    <p style="font-size:14px">Nothing changes on the portal until you approve. On approval, ${
      proposal.category === 'code' || proposal.category === 'security'
        ? 'the patch is marked approved and becomes available for implementation in the next release.'
        : 'the change is applied immediately.'
    }</p>
    <p style="margin:24px 0">
      <a href="${approve}" style="background:#0a7d43;color:#fff;padding:12px 28px;text-decoration:none;border-radius:8px;font-weight:bold">Approve</a>
      &nbsp;&nbsp;
      <a href="${reject}" style="background:#b91c1c;color:#fff;padding:12px 28px;text-decoration:none;border-radius:8px;font-weight:bold">Reject</a>
    </p>
    <p style="color:#94a3b8;font-size:12px">If the buttons do not work, paste the links into your browser. Decisions are final for this proposal.</p>
  </div>`
  return sendEmail({ to: CEO_EMAIL, subject: `[${SITE_NAME}] Agent proposal: ${proposal.title}`, html })
}
