/**
 * Job-post scraper for the admin Data Sourcing module.
 *
 * Fetches a public URL (Instagram, Facebook, LinkedIn or any web page) with
 * browser-like headers and extracts the job facts. Two layers:
 *
 *  1. Structured data — schema.org `JobPosting` JSON-LD, which LinkedIn and
 *     many career pages embed; trusted above everything else.
 *  2. Plain text — meta tags plus the visible text, run through
 *     `extractJobFromText` heuristics.
 *
 * Instagram and Facebook often hide posts behind login walls; when the fetch
 * is blocked the admin falls back to pasting the post text (extract-only mode).
 */

import { extractJobFromText, type ExtractedJob } from '@/lib/sourcing/extract'

const FETCH_TIMEOUT_MS = 15_000

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
}

/** Platform detected from the URL, stored on the lead for context. */
export function detectPlatform(url: string): string {
  const lower = url.toLowerCase()
  if (lower.includes('instagram.com')) return 'instagram'
  if (lower.includes('facebook.com') || lower.includes('fb.com')) return 'facebook'
  if (lower.includes('linkedin.com')) return 'linkedin'
  if (lower.includes('twitter.com') || lower.includes('x.com')) return 'twitter'
  if (lower.includes('wa.me') || lower.includes('whatsapp.com')) return 'whatsapp'
  if (lower.includes('telegram')) return 'telegram'
  if (lower.includes('naukri') || lower.includes('indeed') || lower.includes('foundit') || lower.includes('shine.com')) return 'jobboard'
  return 'web'
}

interface HtmlFacts {
  text: string
  meta: Record<string, string>
  jsonLd: unknown[]
}

/** Pulls meta tags, JSON-LD blocks and the visible text out of an HTML page. */
function parseHtml(html: string): HtmlFacts {
  const meta: Record<string, string> = {}
  const metaRe = /<meta[^>]+(?:property|name)=["']([^"']+)["'][^>]*content=["']([^"']*)["']/gi
  let m: RegExpExecArray | null
  while ((m = metaRe.exec(html)) !== null) meta[m[1].toLowerCase()] = decodeEntities(m[2])

  const jsonLd: unknown[] = []
  const ldRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  while ((m = ldRe.exec(html)) !== null) {
    try {
      jsonLd.push(JSON.parse(m[1].trim()))
    } catch { /* malformed block — skip */ }
  }

  const text = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .split('\n')
    .map(l => decodeEntities(l).replace(/\s+/g, ' ').trim())
    .filter(l => l.length > 0)
    .join('\n')

  return { text, meta, jsonLd }
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => (Number(num) > 31 && Number(num) < 65535 ? String.fromCharCode(Number(num)) : ' '))
}

/** Flattens nested JSON-LD graphs into a list of nodes. */
function flattenLd(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(node)) {
    for (const child of node) flattenLd(child, out)
  } else if (node && typeof node === 'object') {
    const obj = node as Record<string, unknown>
    out.push(obj)
    if (obj['@graph']) flattenLd(obj['@graph'], out)
  }
  return out
}

interface JsonLdJobFacts {
  title?: string
  companyName?: string
  contactPerson?: string
  contactEmail?: string
  contactPhone?: string
  location?: string
  experienceMin?: number | null
  experienceMax?: number | null
  salary?: string
  description?: string
}

/** Reads a schema.org JobPosting node when one is present. */
function factsFromJsonLd(nodes: Record<string, unknown>[]): JsonLdJobFacts | null {
  const posting = nodes.find(n => String(n['@type'] || '').includes('JobPosting'))
  if (!posting) return null
  const facts: JsonLdJobFacts = {}

  if (typeof posting['title'] === 'string') facts.title = posting['title']
  const org = posting['hiringOrganization'] as Record<string, unknown> | undefined
  if (org && typeof org['name'] === 'string') facts.companyName = org['name']
  const contact = (org?.['contactPoint'] || posting['contactPoint']) as Record<string, unknown> | undefined
  if (contact) {
    if (typeof contact['name'] === 'string') facts.contactPerson = contact['name']
    if (typeof contact['email'] === 'string') facts.contactEmail = contact['email']
    if (typeof contact['telephone'] === 'string') facts.contactPhone = contact['telephone']
  }
  if (typeof posting['email'] === 'string' && !facts.contactEmail) facts.contactEmail = posting['email']
  const addr = (posting as { jobLocation?: { address?: Record<string, unknown> } | Array<{ address?: Record<string, unknown> }> })['jobLocation']
  const address = Array.isArray(addr) ? addr[0]?.address : addr?.address
  if (address) {
    const parts = [address['addressLocality'], address['addressRegion'], address['addressCountry']].filter(Boolean)
    if (parts.length > 0) facts.location = parts.join(', ')
  }
  const salaryObj = posting['baseSalary'] as { value?: { value?: number | string; minValue?: number | string; maxValue?: number | string; unitText?: string } } | undefined
  const sv = salaryObj?.value
  if (sv) {
    if (sv.minValue !== undefined && sv.maxValue !== undefined) {
      facts.salary = `${sv.minValue} - ${sv.maxValue}${sv.unitText ? ` ${sv.unitText}` : ''}`
    } else if (sv.value !== undefined) {
      facts.salary = `${sv.value}${sv.unitText ? ` ${sv.unitText}` : ''}`
    }
  }
  const exp = posting['experienceRequirements'] as Record<string, unknown> | string | undefined
  if (typeof exp === 'string') {
    const m = exp.match(/(\d{1,2})/)
    if (m) { facts.experienceMin = parseInt(m[1]); facts.experienceMax = facts.experienceMin }
  } else if (exp && typeof exp === 'object') {
    const months = Number(exp['monthsOfExperience'])
    if (Number.isFinite(months) && months > 0) {
      facts.experienceMin = Math.round(months / 12)
      facts.experienceMax = facts.experienceMin
    }
  }
  if (typeof posting['description'] === 'string') {
    facts.description = decodeEntities(posting['description'].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).slice(0, 4000)
  }
  return facts
}

export interface ScrapedPost {
  extracted: ExtractedJob
  platform: string
  /** How the facts were read: "json-ld", "html-meta" or "text". */
  method: string
  /** Non-fatal warnings the admin should know (login wall, thin page, …). */
  warnings: string[]
  rawText: string
}

/**
 * Fetches a job-post URL and extracts the facts. Throws with a helpful message
 * when the page cannot be reached — the admin then pastes the text instead.
 */
export async function scrapeJobPost(url: string): Promise<ScrapedPost> {
  const warnings: string[] = []
  let normalized = url.trim()
  if (!/^https?:\/\//i.test(normalized)) normalized = `https://${normalized}`
  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    throw new Error('That does not look like a valid URL')
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('Only http(s) URLs can be scraped')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  let html = ''
  try {
    const res = await fetch(parsed.toString(), {
      headers: BROWSER_HEADERS,
      redirect: 'follow',
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!res.ok) {
      warnings.push(`The page answered HTTP ${res.status}.`)
    } else {
      html = await res.text()
    }
  } catch (err: unknown) {
    const reason = err instanceof Error && err.name === 'AbortError' ? 'timed out' : 'could not be reached'
    warnings.push(`The page ${reason}. Instagram, Facebook and LinkedIn posts are often behind a login wall — copy the post text and use "Paste content" instead.`)
  } finally {
    clearTimeout(timer)
  }

  const platform = detectPlatform(parsed.toString())
  const extracted = extractJobFromText(html)
  let method = 'text'

  if (html) {
    const { text, meta, jsonLd } = parseHtml(html)

    // 1. Structured JobPosting — trusted above everything.
    const ldFacts = factsFromJsonLd(flattenLd(jsonLd))
    if (ldFacts) {
      method = 'json-ld'
      if (ldFacts.title) extracted.jobRoles = ldFacts.title
      if (ldFacts.companyName) extracted.companyName = ldFacts.companyName
      if (ldFacts.contactPerson) extracted.contactPerson = ldFacts.contactPerson
      if (ldFacts.contactEmail) extracted.contactEmail = ldFacts.contactEmail
      if (ldFacts.contactPhone) extracted.contactPhone = ldFacts.contactPhone
      if (ldFacts.location) extracted.location = ldFacts.location
      if (ldFacts.salary) extracted.salary = ldFacts.salary
      if (ldFacts.description) extracted.jobDescription = ldFacts.description
      if (ldFacts.experienceMin != null && extracted.experienceMin == null) {
        extracted.experienceMin = ldFacts.experienceMin
        extracted.experienceMax = ldFacts.experienceMax ?? ldFacts.experienceMin
      }
      extracted.found = [...new Set([...extracted.found, 'companyName', 'jobRoles'])]
    }

    // 2. Meta tags — og:site_name as the company, og:title/og:description as text.
    if (method === 'text') {
      if (meta['og:site_name'] && !extracted.companyName) {
        extracted.companyName = meta['og:site_name'].slice(0, 100)
        if (!extracted.found.includes('companyName')) extracted.found.push('companyName')
        method = 'html-meta'
      }
      if (meta['description'] && extracted.jobDescription.length < 50) {
        extracted.jobDescription = meta['description'].slice(0, 2000)
        method = 'html-meta'
      }
    }

    // 3. Visible text — run the same heuristics as pasted content.
    if (text && text.length > 200) {
      const textExtracted = extractJobFromText(text)
      for (const key of ['companyName', 'jobRoles', 'contactPerson', 'contactEmail', 'contactPhone', 'location', 'salary'] as const) {
        if (!extracted[key] && textExtracted[key]) extracted[key] = textExtracted[key]
        if (extracted[key] && !extracted.found.includes(key)) extracted.found.push(key)
      }
      if (extracted.experienceMin == null && textExtracted.experienceMin != null) {
        extracted.experienceMin = textExtracted.experienceMin
        extracted.experienceMax = textExtracted.experienceMax
      }
      if (extracted.jobDescription.length < 200 && textExtracted.jobDescription.length > 100) {
        extracted.jobDescription = textExtracted.jobDescription
      }
    }
    if (platform !== 'web') {
      warnings.push(`${platform[0].toUpperCase()}${platform.slice(1)} pages often require login — if fields are empty, copy the post text and use "Paste content".`)
    }
    if (!extracted.jobRoles && !extracted.companyName && !extracted.contactEmail) {
      warnings.push('Almost nothing could be read from the page — paste the post text instead.')
    }
  }

  const rawText = extracted.jobDescription || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 4000)
  return { extracted, platform, method, warnings, rawText }
}
