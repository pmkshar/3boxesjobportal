/**
 * Resume file text-extraction + parsing shared by the upload endpoints.
 *
 *   extractResumeText(buffer, fileName)  → raw text (PDF, DOCX, DOC, TXT)
 *   parseResumeText(text, fileName)      → structured Resume-model sections
 *
 * Both are deliberately dependency-light: pdf-parse for PDFs, mammoth for
 * modern DOCX, and a best-effort pass for legacy .doc.
 */

import mammoth from 'mammoth'

export interface ResumeSectionEntry {
  role?: string
  company?: string
  degree?: string
  school?: string
  startDate?: string
  endDate?: string
  description?: string
}

export interface ParsedResumeData {
  name?: string
  email?: string
  phone?: string
  location?: string
  summary?: string
  skills: string[]
  experience: ResumeSectionEntry[]
  education: ResumeSectionEntry[]
  certifications: string[]
  projects: ResumeSectionEntry[]
  languages: string[]
  achievements: string[]
}

export const MAX_RESUME_BYTES = 5 * 1024 * 1024 // 5 MB

/** Extract raw text from an uploaded resume file. */
export async function extractResumeText(buffer: ArrayBuffer, fileName: string): Promise<string> {
  const lower = fileName.toLowerCase()

  if (lower.endsWith('.pdf')) {
    try {
      const mod = (await import('pdf-parse')) as unknown as {
        pdf?: (b: ArrayBuffer | Uint8Array) => { text: string }
        default?: { pdf?: (b: ArrayBuffer | Uint8Array) => { text: string } } & ((b: ArrayBuffer | Uint8Array) => { text: string })
      }
      const pdfFn = mod.pdf ?? mod.default?.pdf ?? (typeof mod.default === 'function' ? mod.default : undefined)
      if (!pdfFn) throw new Error('pdf-parse API unavailable')
      const out = await pdfFn(new Uint8Array(buffer))
      return (out?.text ?? '').replace(/[ \t]+/g, ' ').trim()
    } catch (error) {
      console.error('[resume-parse] PDF extraction failed:', error)
      throw new Error('This PDF could not be read — try re-saving or exporting it, or upload a DOCX instead')
    }
  }

  if (lower.endsWith('.docx')) {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(buffer) })
    return (result.value ?? '').trim()
  }

  if (lower.endsWith('.doc')) {
    // Legacy binary .doc — best-effort readable-character extraction
    const text = new TextDecoder('utf-8', { fatal: false }).decode(buffer)
    return text.replace(/[^\x20-\x7E\n\r]/g, ' ').replace(/\s+/g, ' ').trim()
  }

  // .txt / .csv / anything else text-like
  return new TextDecoder('utf-8', { fatal: false }).decode(buffer).trim()
}

const SECTION_PATTERNS: Array<{ key: keyof ParsedResumeData; re: RegExp }> = [
  { key: 'experience', re: /^(work\s+)?(experience|employment|work\s+history|professional\s+experience)\b/i },
  { key: 'education', re: /^education(\s*(&|and)\s*(training|qualifications))?\b/i },
  { key: 'skills', re: /^(technical\s+)?(skills|skills\s*(&|and)\s*(abilities|tools)|core\s+competencies|competencies)\b/i },
  { key: 'certifications', re: /^(certifications?|licenses?|certificates?)\b/i },
  { key: 'projects', re: /^(projects?|key\s+projects|selected\s+projects)\b/i },
  { key: 'languages', re: /^languages\b/i },
  { key: 'achievements', re: /^(achievements?|awards?|honors?|honours?|accomplishments?)\b/i },
  { key: 'summary', re: /^(summary|professional\s+(summary|profile)|profile|objective|career\s+(summary|objective)|about\s+me)\b/i },
]

const DATE_RANGE = /((19|20)\d{2}|[A-Z][a-z]{2,8}\.?\s*(19|20)\d{2})\s*(–|—|-|to|until)\s*((19|20)\d{2}|present|current|now|[A-Z][a-z]{2,8}\.?\s*(19|20)\d{2})/i

function splitSkills(block: string): string[] {
  return block
    .split(/[,;•·|\n•]/)
    .map((s) => s.replace(/^[-–•·*\d.)\s]+/, '').trim())
    .filter((s) => s.length > 1 && s.length < 40)
    .slice(0, 40)
}

/** Split a section block into entries at date-range lines or blank lines. */
function splitEntries(block: string): string[] {
  const lines = block.split('\n')
  const entries: string[] = []
  let current: string[] = []
  for (const line of lines) {
    const startsNew = DATE_RANGE.test(line) && current.length > 0
    if (startsNew) {
      entries.push(current.join('\n').trim())
      current = [line]
    } else {
      current.push(line)
    }
  }
  if (current.length) entries.push(current.join('\n').trim())
  return entries.filter((e) => e.replace(/\s/g, '').length > 3).slice(0, 15)
}

function entryFromBlock(block: string, kind: 'experience' | 'education' | 'projects'): ResumeSectionEntry {
  const lines = block.split('\n').map((l) => l.trim()).filter(Boolean)
  const dateMatch = block.match(DATE_RANGE)
  const first = lines[0] ?? ''
  const second = lines[1] ?? ''
  const entry: ResumeSectionEntry = {}
  if (dateMatch) {
    entry.startDate = dateMatch[1]
    entry.endDate = dateMatch[5]
  }
  if (kind === 'education') {
    entry.degree = first.replace(DATE_RANGE, '').replace(/[|–—-]\s*$/, '').trim().slice(0, 120) || undefined
    entry.school = (second.includes(',') || second.length <= 80 ? second : '').replace(DATE_RANGE, '').trim().slice(0, 120) || undefined
  } else {
    entry.role = first.replace(DATE_RANGE, '').replace(/[|–—-]\s*$/, '').trim().slice(0, 120) || undefined
    entry.company = (second && !DATE_RANGE.test(second) ? second : '').replace(/[|–—-]\s*$/, '').trim().slice(0, 120) || undefined
  }
  const descLines = lines.slice(dateMatch && lines[1] && DATE_RANGE.test(lines[1]) ? 2 : 1)
  entry.description = descLines.join(' ').replace(/\s+/g, ' ').trim().slice(0, 600) || undefined
  return entry
}

/** Parse extracted resume text into Resume-model sections. */
export function parseResumeText(text: string, fileName: string): ParsedResumeData {
  const clean = text.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n')
  const lines = clean.split('\n').map((l) => l.trim())

  const parsed: ParsedResumeData = { skills: [], experience: [], education: [], certifications: [], projects: [], languages: [], achievements: [] }

  // Contact block: scan the top 15 lines for email / phone
  for (const line of lines.slice(0, 15)) {
    const email = line.match(/[\w.+-]+@[\w-]+\.[\w.]{2,}/)
    if (email && !parsed.email) parsed.email = email[0]
    const phone = line.match(/(\+?\d[\d\s().-]{7,}\d)/)
    if (phone && !parsed.phone) parsed.phone = phone[0].trim()
  }

  // Section map: heading line → key
  const marks: Array<{ index: number; key: keyof ParsedResumeData }> = []
  lines.forEach((line, index) => {
    const bare = line.replace(/[:•|]+$/, '').trim()
    if (!bare || bare.length > 60) return
    for (const p of SECTION_PATTERNS) {
      if (p.re.test(bare) && !marks.some((m) => m.index === index)) {
        marks.push({ index, key: p.key })
        break
      }
    }
  })

  const nameCandidate = lines.find((l) => l && l.length <= 48 && !/@|\d{3}/.test(l))
  if (nameCandidate) parsed.name = nameCandidate.slice(0, 80)

  marks.sort((a, b) => a.index - b.index)
  for (let i = 0; i < marks.length; i++) {
    const { index, key } = marks[i]
    const end = i + 1 < marks.length ? marks[i + 1].index : lines.length
    const block = lines.slice(index + 1, end).join('\n').trim()
    if (!block) continue
    if (key === 'skills') parsed.skills = splitSkills(block)
    else if (key === 'certifications') parsed.certifications = splitSkills(block).slice(0, 15)
    else if (key === 'languages') parsed.languages = splitSkills(block).slice(0, 12)
    else if (key === 'achievements') parsed.achievements = splitSkills(block).slice(0, 15)
    else if (key === 'summary') parsed.summary = block.replace(/\s+/g, ' ').slice(0, 900)
    else if (key === 'experience' || key === 'education' || key === 'projects') {
      const kind = key as 'experience' | 'education' | 'projects'
      parsed[kind] = splitEntries(block).map((e) => entryFromBlock(e, kind))
    }
  }

  // Fallbacks so the resume is never empty-looking
  if (!parsed.summary && clean.length > 80) {
    parsed.summary = clean.replace(/\s+/g, ' ').slice(0, 400)
  }
  if (parsed.skills.length === 0) {
    // last resort: frequent capitalized words as skill-ish tokens
    const freq = new Map<string, number>()
    for (const w of clean.split(/[^A-Za-z+#./]+/)) {
      if (w.length > 3 && w.length < 25 && /^[A-Z]/.test(w)) freq.set(w, (freq.get(w) ?? 0) + 1)
    }
    parsed.skills = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w)
  }

  return parsed
}

export function fallbackTitle(fileName: string): string {
  return fileName
    .replace(/\.(docx?|pdf|txt|csv)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'My resume'
}
