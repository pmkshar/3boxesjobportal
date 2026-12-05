/**
 * Job-description cleaner.
 *
 * Some scraped postings (LinkedIn and other career pages) ended up in the
 * database as raw page HTML — meta tags, scripts and markup instead of text —
 * so the portal showed `<meta name="pageKey" …>` blobs. This module turns
 * that markup back into readable plain text and is used at write time
 * (scrapers, conversion) and at read time (self-heal inside the db adapter).
 */

const TAG_RE = /<\/?[a-zA-Z][^>]*>/g
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', middot: '·',
  bull: '•', copy: '©', reg: '®', trade: '™', eacute: 'é', deg: '°', times: '×',
}

export function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => {
      const code = parseInt(h, 16)
      return code > 31 && code < 65536 ? String.fromCharCode(code) : ' '
    })
    .replace(/&#(\d+);/g, (_, d) => {
      const code = Number(d)
      return code > 31 && code < 65536 ? String.fromCharCode(code) : ' '
    })
    .replace(/&([a-zA-Z]+);/g, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
}

/** True when the string is clearly raw markup rather than a posting text. */
export function looksLikeRawHtml(text: string | null | undefined): boolean {
  if (!text) return false
  return /<meta\s|<\/?(html|body|head|script|style|div|span|p|ul|ol|li|h[1-6]|section|article|meta|link|br)[^>]*>/i.test(text)
}

/** Pulls a schema.org JobPosting description out of embedded JSON-LD, if any. */
function jsonLdDescription(html: string): string | null {
  const blocks = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || []
  for (const block of blocks) {
    const body = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim()
    try {
      const parsed = JSON.parse(body)
      const nodes: any[] = Array.isArray(parsed) ? parsed : [parsed, ...(parsed['@graph'] || [])]
      for (const node of nodes) {
        if (node && typeof node === 'object') {
          const types = String(node['@type'] || '')
          if (types.includes('JobPosting') && typeof node.description === 'string' && node.description.trim()) {
            return node.description
          }
        }
      }
    } catch { /* malformed block — keep scanning */ }
  }
  return null
}

/** Converts HTML to plain text: no tags, no entities, tidy whitespace. */
export function htmlToPlainText(html: string): string {
  let text = jsonLdDescription(html) || html
  text = text
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, '\n')
    .replace(TAG_RE, ' ')
  return tidyText(decodeEntities(text))
}

/** Normalises line breaks, bullet noise and whitespace. */
export function tidyText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n').map(l => l.trim()).join('\n')
    .trim()
}

/**
 * Returns a display-ready description, or null when nothing readable can be
 * recovered (callers keep their own fallback). Non-HTML input is still tidied.
 */
export function sanitizeJobDescription(description: string | null | undefined, cap = 6000): string | null {
  if (!description || !description.trim()) return null
  const out = looksLikeRawHtml(description) ? htmlToPlainText(description) : tidyText(decodeEntities(description))
  if (!out) return null
  if (out.length < 60) return null
  return out.length > cap ? `${out.slice(0, cap).replace(/\s+\S*$/, '')}…` : out
}
