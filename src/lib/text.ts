/**
 * Plain-text helpers — the admin views render free-text fields (resumes parsed by
 * agents, scraped job postings, hand-entered company copy) that often carry HTML
 * fragments or entities. Everything shown to the admin goes through plainText /
 * plainLines so the UI never displays markup like "<br>" or "&nbsp;".
 */

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", hellip: '…',
  mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  middot: '·', bull: '•', trade: '™', reg: '®', copy: '©', deg: '°',
}

function decodeEntities(text: string): string {
  return text.replace(/&([a-z]+|#\d+|#x[0-9a-f]+);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase()
    if (lower.startsWith('#x')) {
      const code = parseInt(lower.slice(2), 16)
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : ' '
    }
    if (lower.startsWith('#')) {
      const code = parseInt(lower.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : ' '
    }
    return NAMED_ENTITIES[lower] ?? match
  })
}

/** Strips tags and entities, collapses whitespace — for single-line fields. */
export function plainText(value: string | null | undefined): string {
  if (!value) return ''
  let text = String(value)
  text = decodeEntities(text)
  text = decodeEntities(text) // second pass for double-encoded input like "&amp;lt;"
  text = text.replace(/<[^>]*>/g, ' ') // tags → space so "<p>a</p><p>b" doesn't glue words
  text = text.replace(/[\u00a0\u200b\u200c\u200d]/g, ' ')
  text = text.replace(/\s+/g, ' ').trim()
  return text
}

/** Like plainText but keeps line breaks — for descriptions and multi-line copy. */
export function plainLines(value: string | null | undefined): string {
  if (!value) return ''
  let text = String(value)
  text = decodeEntities(text)
  text = decodeEntities(text)
  text = text.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
  text = text.replace(/<[^>]*>/g, ' ')
  text = text.replace(/[\u00a0\u200b\u200c\u200d]/g, ' ')
  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** First meaningful line of a longer text — for previews. */
export function firstLine(value: string | null | undefined, max = 120): string {
  const text = plainText(value)
  if (text.length <= max) return text
  return `${text.slice(0, max - 1).trimEnd()}…`
}
