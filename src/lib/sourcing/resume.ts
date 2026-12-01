/**
 * Resume text extraction for the admin Data Sourcing module.
 *
 * Reads .docx (JSZip — mammoth fails on Vercel's serverless runtime), .txt,
 * legacy .doc and text-layer .pdf files and pulls out the candidate facts:
 * name, e-mail, phone, location, current role, company, skills, education and
 * years of experience. Image resumes (Instagram posts, photos of CVs) are
 * transcribed by the vision model in src/lib/ai/vision.ts before this parser
 * runs on the result. The same approach is proven in the Data Entry agent's
 * upload-resumes route; this copy keeps the two flows independent.
 */

import JSZip from 'jszip'

// ─── DOCX → text ──────────────────────────────────────────────────

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = parseInt(num)
      return code > 31 && code < 65535 ? String.fromCharCode(code) : ' '
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16)
      return code > 31 && code < 65535 ? String.fromCharCode(code) : ' '
    })
}

function extractTextFromDocXml(xmlContent: string): string {
  // Strategy 1: <w:p> paragraphs with <w:t> text elements (standard Word format).
  const paragraphs: string[] = []
  const paraRegex = /<w:p[\s>][\s\S]*?<\/w:p>/g
  for (const para of xmlContent.match(paraRegex) || []) {
    const textRegex = /<w:t[^>]*>([\s\S]*?)<\/w:t>/g
    const textParts: string[] = []
    let textMatch: RegExpExecArray | null
    while ((textMatch = textRegex.exec(para)) !== null) {
      textParts.push(decodeXmlEntities(textMatch[1]))
    }
    if (textParts.length > 0) paragraphs.push(textParts.join(''))
  }
  if (paragraphs.length > 0) return paragraphs.join('\n')

  // Strategy 2: strip all XML tags and keep readable lines.
  const stripped = xmlContent
    .replace(/<[^>]+>/g, '\n')
    .split('\n')
    .map(line => decodeXmlEntities(line.trim()))
    .filter(line => line.length > 0 && /[a-zA-Z]{2,}/.test(line))
    .join('\n')
  if (stripped.length > 20) return stripped

  // Strategy 3: any text between > and < anywhere in the XML.
  const chunks: string[] = []
  const chunkRegex = />([^<]+)</g
  let chunkMatch: RegExpExecArray | null
  while ((chunkMatch = chunkRegex.exec(xmlContent)) !== null) {
    const value = decodeXmlEntities(chunkMatch[1].trim())
    if (value.length > 1 && /[a-zA-Z]/.test(value)) chunks.push(value)
  }
  return chunks.join('\n')
}

export async function extractDocxText(fileBuffer: ArrayBuffer | Buffer): Promise<string> {
  if (!fileBuffer || fileBuffer.byteLength < 100) {
    throw new Error('File is too small to be a valid DOCX file')
  }
  const header = new Uint8Array(fileBuffer.slice(0, 4))
  if (!(header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04)) {
    throw new Error('File does not appear to be a valid DOCX/ZIP file — it may be a legacy .doc or a corrupted file')
  }

  const zip = await JSZip.loadAsync(fileBuffer)
  const possiblePaths = ['word/document.xml', 'Word/document.xml', 'word/Document.xml']
  let docXmlFile: JSZip.JSZipObject | null = null
  for (const path of possiblePaths) {
    docXmlFile = zip.file(path) || null
    if (docXmlFile) break
  }
  if (!docXmlFile) {
    const docFile = Object.entries(zip.files).find(
      ([name, f]) => !f.dir && name.toLowerCase().endsWith('document.xml')
    )
    docXmlFile = docFile ? docFile[1] : null
  }
  if (!docXmlFile) {
    const xmlFiles = Object.entries(zip.files).filter(
      ([name, f]) => !f.dir && name.toLowerCase().endsWith('.xml') && !name.includes('_rels')
    )
    for (const [, xmlEntry] of xmlFiles) {
      try {
        const extracted = extractTextFromDocXml(await xmlEntry.async('string'))
        if (extracted.length > 20) return extracted
      } catch { /* skip unreadable entries */ }
    }
    throw new Error('Could not find readable text inside the DOCX archive')
  }

  const text = extractTextFromDocXml(await docXmlFile.async('string'))
  if (!text || text.length < 10) throw new Error('Document text is empty')
  return text
}

// ─── Any supported file → text ────────────────────────────────────

export async function extractTextFromFile(fileBuffer: ArrayBuffer, fileName: string): Promise<string> {
  const lowerName = fileName.toLowerCase()
  if (lowerName.endsWith('.docx')) return extractDocxText(fileBuffer)
  if (lowerName.endsWith('.txt') || lowerName.endsWith('.csv')) return new TextDecoder().decode(fileBuffer)
  if (lowerName.endsWith('.doc')) {
    // Legacy binary format — best effort readable-character scan.
    return new TextDecoder('utf-8', { fatal: false })
      .decode(fileBuffer)
      .replace(/[^\x20-\x7E\u4e00-\u9fff\u0900-\u097F\n\r]/g, ' ')
      .replace(/\s+/g, ' ')
  }
  if (lowerName.endsWith('.pdf')) {
    // Text-layer PDFs — no external dependencies; scanned PDFs yield nothing.
    return new TextDecoder('utf-8', { fatal: false })
      .decode(fileBuffer)
      .replace(/[^\x20-\x7E\n\r]/g, ' ')
      .replace(/\s+/g, ' ')
  }
  return ''
}

// ─── Text → candidate facts ───────────────────────────────────────

export interface ParsedResume {
  name: string
  email: string
  phone: string
  location: string
  title: string
  company: string
  skills: string
  education: string
  experienceYears: number
  summary: string
  linkedIn: string
  source: string
  parseWarning?: string
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
const PHONE_RE = /(?:\+91[-.\s]?)?(?:\d{5}[-.\s]?\d{5}|\d{3}[-.\s]?\d{3}[-.\s]?\d{4}|\d{10})/

/**
 * Finds the candidate's e-mail, tolerating the shapes that fool a plain
 * regex: spaces inside the address (`name @ gmail . com` — introduced by PDF
 * text layers that insert a space at every line wrap), obfuscation
 * (`name[at]gmail[dot]com`, `name(at)gmail(dot)com`) and invisible
 * zero-width characters copied out of styled documents.
 */
export function findEmail(raw: string): string {
  const text = raw.replace(/[\u200b\u200c\u200d\u2060\ufeff]/g, '')
  const direct = text.match(EMAIL_RE)
  if (direct) return direct[0]

  const spaced = text.match(/[a-zA-Z0-9._%+-]+\s*@\s*[a-zA-Z0-9-]+(?:\s*\.\s*[a-zA-Z0-9-]+)*\s*\.\s*[a-zA-Z]{2,}/)
  if (spaced) return spaced[0].replace(/\s+/g, '')

  const obfuscated = text.match(
    /[a-zA-Z0-9._%+-]+\s*(?:\[\s*at\s*\]|\(\s*at\s*\)|\{\s*at\s*\}|\[\s*@\s*\])\s*[a-zA-Z0-9._%-]+(?:\s*(?:\[\s*(?:dot|\.)\s*\]|\(\s*(?:dot|\.)\s*\)|\{\s*(?:dot|\.)\s*\})\s*[a-zA-Z0-9]{2,})+/i
  )
  if (obfuscated) {
    return obfuscated[0]
      .replace(/\[\s*at\s*\]|\(\s*at\s*\)|\{\s*at\s*\}|\[\s*@\s*\]/gi, '@')
      .replace(/\[\s*(?:dot|\.)\s*\]|\(\s*(?:dot|\.)\s*\)|\{\s*(?:dot|\.)\s*\}/gi, '.')
      .replace(/\s+/g, '')
      .toLowerCase()
  }
  return ''
}

export function parseResumeText(text: string, fileName: string): ParsedResume {
  try {
    return parseResumeTextInner(text, fileName)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    const fallbackName = fileName
      .replace(/\.(docx?|pdf|txt|csv)$/i, '')
      .replace(/[_-]/g, ' ')
      .split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ')
    return {
      name: fallbackName,
      email: '', phone: '', location: '', title: '', company: '',
      skills: '', education: '', experienceYears: 0,
      summary: text.substring(0, 300),
      linkedIn: '', source: fileName,
      parseWarning: 'Partial extraction: ' + message,
    }
  }
}

function parseResumeTextInner(text: string, fileName: string): ParsedResume {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const candidate: ParsedResume = {
    name: '', email: '', phone: '', location: '', title: '', company: '',
    skills: '', education: '', experienceYears: 0, summary: '', linkedIn: '',
    source: fileName,
  }

  const email = findEmail(text)
  if (email) candidate.email = email

  const phoneMatch = text.match(PHONE_RE)
  if (phoneMatch) candidate.phone = phoneMatch[0].trim()

  const linkedInMatch = text.match(/linkedin\.com\/in\/[a-zA-Z0-9_-]+/)
  if (linkedInMatch) candidate.linkedIn = `https://${linkedInMatch[0]}`

  // Name — the first clean line before any contact details.
  for (const line of lines.slice(0, 10)) {
    if (
      !line.match(EMAIL_RE) && !line.match(PHONE_RE) && !/^[A-Z\s]{3,}$/.test(line) &&
      line.length > 2 && line.length < 60 &&
      !/^(resume|curriculum|cv|profile|contact|email|phone|mobile)/i.test(line)
    ) {
      candidate.name = line.replace(/[|•·,]/g, '').trim()
      break
    }
  }
  if (!candidate.name) {
    candidate.name = fileName
      .replace(/\.(docx?|pdf|txt|csv)$/i, '')
      .replace(/[_-]/g, ' ')
      .split(' ')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(' ')
  }

  // Current role.
  const titlePatterns = [
    /(?:title|role|position|designation)\s*[:\-]\s*(.+)/i,
    /^(senior|junior|lead|principal|staff|associate|assistant)?\s*(software|full[- ]?stack|backend|frontend|devops|data|machine learning|ai|product|project|program|ux|ui|qa|test|cloud|security|system|network|database|business|marketing|sales|hr|finance|operations|consultant|architect|engineer|developer|analyst|manager|director|designer|scientist|specialist|coordinator|executive|administrator)/im,
  ]
  for (const pattern of titlePatterns) {
    const match = text.match(pattern)
    if (match) {
      candidate.title = (match[1] || match[0]).trim().substring(0, 100)
      break
    }
  }

  // Location.
  const locationPatterns = [
    /(?:location|city|address|based in)\s*[:\-]\s*(.+)/i,
    /\b(Bangalore|Bengaluru|Mumbai|Delhi|NCR|Hyderabad|Pune|Chennai|Kolkata|Noida|Gurgaon|Gurugram|Ahmedabad|Jaipur|Indore|Coimbatore|Kochi|Chandigarh|Lucknow|Bhopal)\b/i,
  ]
  for (const pattern of locationPatterns) {
    const match = text.match(pattern)
    if (match) {
      candidate.location = match[0].replace(/^(location|city|address|based in)\s*[:\-]\s*/i, '').trim()
      break
    }
  }

  // Skills — a dedicated section first, else known tech keywords.
  const skillsSection = text.match(/(?:technical\s+)?skills\s*[:\-]([\s\S]*?)(?:\n\n|\n[A-Z])/i)
  if (skillsSection) {
    candidate.skills = skillsSection[1]
      .replace(/\n/g, ', ')
      .replace(/[|·•]/g, ',')
      .split(',')
      .map(s => s.trim())
      .filter(s => s.length > 1 && s.length < 40)
      .join(', ')
      .substring(0, 500)
  } else {
    const techKeywords = ['JavaScript', 'TypeScript', 'Python', 'Java', 'React', 'Angular', 'Vue', 'Node.js', 'Express', 'Django', 'Flask', 'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'MongoDB', 'PostgreSQL', 'MySQL', 'Redis', 'GraphQL', 'Git', 'Machine Learning', 'Data Science', 'C++', 'C#', '.NET', 'Spring', 'Linux', 'HTML', 'CSS', 'Tailwind', 'Figma', 'Agile', 'Scrum', 'JIRA']
    const found = techKeywords.filter(k => {
      try {
        const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const pattern = /[^a-zA-Z\s]/.test(k)
          ? `(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`
          : `\\b${escaped}\\b`
        return new RegExp(pattern, 'i').test(text)
      } catch {
        return false
      }
    })
    if (found.length > 0) candidate.skills = found.join(', ')
  }

  // Education.
  const eduSection = text.match(/education\s*[:\-]([\s\S]*?)(?:\n\n|\n[A-Z][a-z]+\s)/i)
  if (eduSection) {
    candidate.education = eduSection[1].replace(/\n/g, ' ').trim().substring(0, 200)
  } else {
    const degreeMatch = text.match(/\b(B\.?Tech|M\.?Tech|B\.?E|M\.?E|B\.?Sc|M\.?Sc|B\.?Com|M\.?Com|B\.?A|M\.?A|MBA|BBA|BCA|MCA|PhD|MBBS|LLB|LLM|CA|CS)\b[^.\n]{0,80}/i)
    if (degreeMatch) candidate.education = degreeMatch[0].trim()
  }

  // Experience in years.
  const expMatch = text.match(/(\d+)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)/i)
  if (expMatch) candidate.experienceYears = parseInt(expMatch[1])

  // Current company.
  const companyPatterns = [
    /(?:current|present|company|employer|organization)\s*[:\-]\s*(.+)/i,
    /(?:working\s+(?:at|with|for))\s+([A-Z][a-zA-Z0-9\s&.]+)/,
  ]
  for (const pattern of companyPatterns) {
    const match = text.match(pattern)
    if (match) {
      candidate.company = match[1].trim().substring(0, 100)
      break
    }
  }

  // Summary from the lines right after the name.
  const summaryLines = lines.slice(1, 5).filter(
    l => l.length > 30 && l.length < 300 && !l.match(EMAIL_RE) && !l.match(PHONE_RE)
  )
  if (summaryLines.length > 0) candidate.summary = summaryLines.join(' ').substring(0, 300)

  if (!candidate.email) {
    candidate.parseWarning = 'No e-mail found in the file — open the lead, add the e-mail (Edit), then create the account'
  }

  return candidate
}
