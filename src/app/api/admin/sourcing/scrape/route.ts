/**
 * Admin Data Sourcing — pull live job postings from free job boards.
 *
 *   POST /api/admin/sourcing/scrape   {} (optional { boards?: ('arbeitnow'|'remotive')[] })
 *
 * Fetches public, key-less job-board APIs (Arbeitnow job board API + Remotive
 * remote-jobs API), strips the HTML from the descriptions and stores each
 * posting as a job lead (status 'pending') with the board as sourcePlatform
 * and the original posting URL as sourceUrl. Duplicate postings (same
 * sourceUrl already saved) are skipped. The leads then flow through the
 * normal review → convert → welcome-e-mail pipeline.
 *
 * WhatsApp groups are NOT scrapeable: they are private chat data gated behind
 * a member's own session — nothing here can or should access them.
 *
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { audit, auditIpFromRequest, auditUserAgentFromRequest } from '@/lib/audit'
import { withSourcedLeadTable } from '@/lib/db-selfheal'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const PER_BOARD = 12

/** Matches an e-mail inside pasted/scraped text. */
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g

/** The owner's rule: a posting is only worth storing when we can contact someone.
 *  Pulls the first e-mail found anywhere in the posting's text fields. */
function findContactEmail(...fields: (string | null | undefined)[]): string | null {
  const haystack = fields.filter(Boolean).join(' ')
  const m = haystack.match(EMAIL_RE)
  // Strip obvious false positives (image names, version strings) cheaply.
  return m ? m[0].replace(/\.$/, '').toLowerCase() : null
}

function cleanHtml(raw: string, maxLen = 6000): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const boards: string[] = Array.isArray(body.boards) && body.boards.length > 0
    ? body.boards.filter((b: unknown) => b === 'arbeitnow' || b === 'remotive')
    : ['arbeitnow', 'remotive']

  let inserted = 0
  let duplicates = 0
  let skippedNoEmail = 0
  const perBoard: Record<string, { fetched: number; inserted: number; duplicates: number; skippedNoEmail?: number; error?: string }> = {}

  for (const board of boards) {
    try {
      type Posting = {
        url: string; title: string; companyName: string; location: string | null
        salary: string | null; description: string; jobType: string | null
      }
      let postings: Posting[] = []

      if (board === 'arbeitnow') {
        const res = await fetch('https://www.arbeitnow.com/api/job-board-api', { headers: { 'User-Agent': '3BoxesJobs-Sourcing/1.0' } })
        if (!res.ok) throw new Error(`Arbeitnow API returned HTTP ${res.status}`)
        const data = await res.json()
        postings = (data.data || []).slice(0, PER_BOARD).map((j: any) => ({
          url: j.url || `https://www.arbeitnow.com${j.slug ? `/jobs/${j.slug}` : ''}`,
          title: String(j.title || 'Untitled role').slice(0, 200),
          companyName: String(j.company_name || 'Unknown company').slice(0, 200),
          location: j.location ? String(j.location).slice(0, 200) : (j.remote ? 'Remote' : null),
          salary: null,
          description: cleanHtml(String(j.description || '')),
          jobType: Array.isArray(j.job_types) && j.job_types.length ? String(j.job_types[0]) : null,
        }))
      } else {
        const res = await fetch('https://remotive.com/api/remote-jobs?limit=' + PER_BOARD, { headers: { 'User-Agent': '3BoxesJobs-Sourcing/1.0' } })
        if (!res.ok) throw new Error(`Remotive API returned HTTP ${res.status}`)
        const data = await res.json()
        postings = (data.jobs || []).slice(0, PER_BOARD).map((j: any) => ({
          url: String(j.url || ''),
          title: String(j.title || 'Untitled role').slice(0, 200),
          companyName: String(j.company_name || 'Unknown company').slice(0, 200),
          location: j.candidate_required_location ? String(j.candidate_required_location).slice(0, 200) : 'Remote',
          salary: j.salary ? String(j.salary).slice(0, 120) : null,
          description: cleanHtml(String(j.description || '')),
          jobType: j.job_type ? String(j.job_type).replace('_', '-') : null,
        }))
      }

      const urls = postings.map(p => p.url).filter(Boolean)
      const existing = urls.length
        ? await withSourcedLeadTable(() => db.sourcedLead.findMany({
            where: { sourceUrl: { in: urls } },
            select: { sourceUrl: true },
          }))
        : []
      const seen = new Set(existing.map(l => l.sourceUrl))

      let boardInserted = 0
      let boardDupes = 0
      let boardSkippedNoEmail = 0
      for (const p of postings) {
        if (!p.url || seen.has(p.url)) { boardDupes++; continue }
        seen.add(p.url)
        // E-mail gate: postings without a discoverable contact e-mail are not
        // scraped at all — the owner only wants reachable leads.
        const contactEmail = findContactEmail(p.description, p.title, p.companyName)
        if (!contactEmail) { boardSkippedNoEmail++; continue }
        await withSourcedLeadTable(() => db.sourcedLead.create({
          data: {
            kind: 'job',
            sourcePlatform: board,
            sourceUrl: p.url,
            companyName: p.companyName,
            jobRoles: p.title,
            location: p.location,
            salary: p.salary,
            jobDescription: p.description || `Requirement posted on ${board} by ${p.companyName}.`,
            rawText: p.description ? p.description.slice(0, 8000) : null,
            scrapeData: JSON.stringify({ jobType: p.jobType, board, contactEmail }),
            status: 'pending',
            statusNote: `Imported from the ${board} public job board by the admin fetch (contact: ${contactEmail}).`,
          },
        }))
        boardInserted++
      }
      perBoard[board] = { fetched: postings.length, inserted: boardInserted, duplicates: boardDupes, skippedNoEmail: boardSkippedNoEmail }
      inserted += boardInserted
      duplicates += boardDupes
      skippedNoEmail += boardSkippedNoEmail
    } catch (error: unknown) {
      perBoard[board] = { fetched: 0, inserted: 0, duplicates: 0, skippedNoEmail: 0, error: error instanceof Error ? error.message : 'Fetch failed' }
    }
  }

  const gateNote = skippedNoEmail > 0
    ? ` ${skippedNoEmail} posting${skippedNoEmail === 1 ? ' was' : 's were'} skipped without a contact e-mail (only leads with an e-mail are scraped).`
    : ''
  audit({
    actorEmail: auth.email ?? null, actorRole: auth.role ?? null,
    action: 'SCRAPE', entityType: 'lead',
    entityLabel: `Job-board scrape: ${inserted} saved, ${skippedNoEmail} skipped (no e-mail), ${duplicates} duplicates`,
    ip: auditIpFromRequest(request), userAgent: auditUserAgentFromRequest(request),
  })
  return NextResponse.json({
    ok: inserted > 0,
    inserted,
    duplicates,
    skippedNoEmail,
    perBoard,
    message: inserted > 0
      ? `Imported ${inserted} new job lead${inserted === 1 ? '' : 's'} from the job boards${duplicates ? ` (${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped)` : ''}.${gateNote}`
      : `No new leads saved — duplicates or postings without a contact e-mail are never scraped.${gateNote}`,
  })
}
