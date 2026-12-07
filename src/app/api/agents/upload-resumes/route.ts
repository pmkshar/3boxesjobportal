/**
 * Resume upload — import candidates through a Data Entry agent
 *
 *   POST /api/agents/upload-resumes   (multipart form: agentId, file?, candidates?)
 *
 * Resumes (.docx, .doc, .txt, .csv, .pdf or a .zip of those) or a JSON list are read for
 * name, e-mail, phone, location, role, company, skills, education and years of experience.
 * Each usable resume becomes a real candidate account and receives the standard welcome
 * e-mail with a generated temporary password.
 *
 * Auth: Bearer access token of an administrator (SUPER_ADMIN or ADMIN).
 */

import { NextRequest, NextResponse } from 'next/server'
import { randomInt } from 'node:crypto'
import JSZip from 'jszip'
import { db } from '@/lib/db'
import { dbAdapter } from '@/lib/db-adapter'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { dailyAllowance, emailDeliveryConfigured, recordDailyActivity } from '@/lib/agents'
import { sendWelcomeEmail } from '@/lib/email/welcome'

export const dynamic = 'force-dynamic'

// ─── DOCX Text Extractor (JSZip-based, Vercel-compatible) ──────────
// DOCX files are ZIP archives containing XML. We extract text from
// word/document.xml using JSZip. This approach avoids mammoth which
// fails on Vercel's serverless runtime.
//
// Multiple extraction strategies are used for maximum compatibility:
// 1. Parse <w:p> paragraphs with <w:t> text elements (standard Word format)
// 2. Fallback: strip all XML tags and extract readable text
// 3. Fallback: scan for any text-like content in any XML file

function extractTextFromDocXml(xmlContent: string): string {
  const paragraphs: string[] = []

  // Strategy 1: Match <w:p>...</w:p> blocks and extract <w:t> text
  // Handle both regular and self-closing paragraph tags
  const paraRegex = /<w:p[\s>][\s\S]*?<\/w:p>/g
  const paraMatches = xmlContent.match(paraRegex) || []

  for (const para of paraMatches) {
    const textRegex = /<w:t[^>]*>([\s\S]*?)<\/w:t>/g
    let textMatch: RegExpExecArray | null
    const textParts: string[] = []

    while ((textMatch = textRegex.exec(para)) !== null) {
      const text = decodeXmlEntities(textMatch[1])
      textParts.push(text)
    }

    if (textParts.length > 0) {
      paragraphs.push(textParts.join(''))
    }
  }

  if (paragraphs.length > 0) {
    return paragraphs.join('\n')
  }

  // Strategy 2: Fallback - strip all XML tags and keep text content
  // This handles non-standard DOCX formats or files with different namespace prefixes
  const strippedText = xmlContent
    .replace(/<[^>]+>/g, '\n')
    .split('\n')
    .map(line => decodeXmlEntities(line.trim()))
    .filter(line => line.length > 0 && /[a-zA-Z]{2,}/.test(line))
    .join('\n')

  if (strippedText.length > 20) {
    return strippedText
  }

  // Strategy 3: Last resort - look for any text between > and < in the XML
  const textChunks: string[] = []
  const chunkRegex = />([^<]+)</g
  let chunkMatch: RegExpExecArray | null
  while ((chunkMatch = chunkRegex.exec(xmlContent)) !== null) {
    const chunk = decodeXmlEntities(chunkMatch[1].trim())
    if (chunk.length > 1 && /[a-zA-Z]/.test(chunk)) {
      textChunks.push(chunk)
    }
  }

  return textChunks.join('\n')
}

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

async function extractDocxText(fileBuffer: ArrayBuffer | Buffer): Promise<string> {
  console.log('[DOCX] Starting extraction, buffer size:', fileBuffer.byteLength)

  // Validate buffer is not empty
  if (!fileBuffer || fileBuffer.byteLength < 100) {
    throw new Error('File buffer is too small to be a valid DOCX file (min 100 bytes, got ' + (fileBuffer?.byteLength || 0) + ')')
  }

  // Validate ZIP signature (DOCX files start with PK header: 50 4B 03 04)
  const header = new Uint8Array(fileBuffer.slice(0, 4))
  const isZipSignature = header[0] === 0x50 && header[1] === 0x4B && header[2] === 0x03 && header[3] === 0x04
  if (!isZipSignature) {
    throw new Error('File does not appear to be a valid DOCX/ZIP file. It may be a legacy .doc format or corrupted. Header bytes: ' + Array.from(header).map(b => b.toString(16).padStart(2, '0')).join(' '))
  }

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(fileBuffer)
    console.log('[DOCX] ZIP loaded successfully, entries:', Object.keys(zip.files).length)
  } catch (zipErr: any) {
    throw new Error('Failed to open DOCX as ZIP archive: ' + (zipErr.message || String(zipErr)))
  }

  // Try to find the document XML - check multiple possible locations
  const possibleDocPaths = [
    'word/document.xml',
    'Word/document.xml',
    'word/Document.xml',
  ]

  let docXmlFile: JSZip.JSZipObject | null = null
  let usedPath = ''

  for (const path of possibleDocPaths) {
    docXmlFile = zip.file(path) || null
    if (docXmlFile) {
      usedPath = path
      break
    }
  }

  // If standard paths don't work, search for any file named document.xml
  if (!docXmlFile) {
    const allFiles = Object.entries(zip.files)
    const docFile = allFiles.find(([name, f]) =>
      !f.dir && name.toLowerCase().endsWith('document.xml')
    )
    if (docFile) {
      docXmlFile = docFile[1]
      usedPath = docFile[0]
    }
  }

  if (!docXmlFile) {
    // Last resort: try to find ANY xml file that might contain document content
    const allFiles = Object.entries(zip.files)
    console.log('[DOCX] All ZIP entries:', allFiles.map(([n]) => n).join(', '))

    const xmlFiles = allFiles.filter(([name, f]) =>
      !f.dir && name.toLowerCase().endsWith('.xml') && !name.includes('_rels')
    )

    if (xmlFiles.length === 0) {
      throw new Error('No XML content files found in the DOCX archive. Found entries: ' + allFiles.map(([n]) => n).join(', '))
    }

    // Try each XML file for text content
    for (const [xmlPath, xmlEntry] of xmlFiles) {
      try {
        const xmlContent = await xmlEntry.async('string')
        const extracted = extractTextFromDocXml(xmlContent)
        if (extracted.length > 20) {
          console.log('[DOCX] Extracted from fallback XML:', xmlPath, 'length:', extracted.length)
          return extracted
        }
      } catch {
        // Skip this file
      }
    }

    throw new Error('Could not find document.xml or any readable XML content in the DOCX archive')
  }

  console.log('[DOCX] Found document XML at:', usedPath)

  const xmlContent = await docXmlFile.async('string')
  console.log('[DOCX] XML content length:', xmlContent.length)

  if (!xmlContent || xmlContent.length < 10) {
    throw new Error('Document XML is empty or too small')
  }

  const text = extractTextFromDocXml(xmlContent)
  console.log('[DOCX] Extracted text length:', text.length, 'first 200 chars:', text.substring(0, 200))

  return text
}

// ─── Resume Text Parser ────────────────────────────────────────────
// Extracts structured candidate data from plain text (from DOCX/PDF/TXT)

function parseResumeText(text: string, fileName: string): Record<string, any> {
  try {
  return _parseResumeTextInner(text, fileName)
  } catch (err: any) {
    console.error('[parseResumeText] Error parsing resume text:', err.message)
    // Return minimal candidate with filename as fallback
    const nameFromFn = fileName.replace(/\.(docx?|pdf|txt)$/i, '').replace(/[_-]/g, ' ')
    const fallbackName = nameFromFn.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
    return {
      name: fallbackName,
      email: '',
      phone: '',
      location: '',
      title: '',
      company: '',
      skills: '',
      education: '',
      experienceYears: 0,
      summary: text.substring(0, 300),
      linkedIn: '',
      source: fileName,
      parseWarning: 'Partial extraction due to: ' + (err.message || String(err)),
    }
  }
}

function _parseResumeTextInner(text: string, fileName: string): Record<string, any> {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const candidate: Record<string, any> = {
    name: '',
    email: '',
    phone: '',
    location: '',
    title: '',
    company: '',
    skills: '',
    education: '',
    experienceYears: 0,
    summary: '',
    linkedIn: '',
    source: fileName,
  }

  // Extract email
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  const emailMatch = text.match(emailRegex)
  if (emailMatch) candidate.email = emailMatch[0]

  // Extract phone
  const phoneRegex = /(?:\+91[-.\s]?)?(?:\d{5}[-.\s]?\d{5}|\d{3}[-.\s]?\d{3}[-.\s]?\d{4}|\d{10}|\d{3}[-.\s]\d{2}[-.\s]\d{2}[-.\s]\d{2}[-.\s]\d{2})/
  const phoneMatch = text.match(phoneRegex)
  if (phoneMatch) candidate.phone = phoneMatch[0].trim()

  // Extract LinkedIn
  const linkedInRegex = /linkedin\.com\/in\/[a-zA-Z0-9_-]+/
  const linkedInMatch = text.match(linkedInRegex)
  if (linkedInMatch) candidate.linkedIn = `https://${linkedInMatch[0]}`

  // Extract name - usually first non-empty line that's not an email/phone
  for (const line of lines.slice(0, 10)) {
    if (!line.match(emailRegex) && !line.match(phoneRegex) && !line.match(/^[A-Z\s]{3,}$/) && line.length > 2 && line.length < 60 && !line.match(/^(resume|curriculum|cv|profile|contact|email|phone|mobile)/i)) {
      candidate.name = line.replace(/[|•·,]/g, '').trim()
      break
    }
  }
  if (!candidate.name) {
    // Fallback: use filename as name hint
    const nameFromFn = fileName.replace(/\.(docx?|pdf|txt)$/i, '').replace(/[_-]/g, ' ')
    candidate.name = nameFromFn.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')
  }

  // Extract title/role
  const titlePatterns = [
    /(?:title|role|position|designation)\s*[:\-]\s*(.+)/i,
    /^(senior|junior|lead|principal|staff|associate|assistant)?\s*(software|full[- ]?stack|backend|frontend|devops|data|machine learning|ai|product|project|program|ux|ui|qa|test|cloud|security|system|network|database|business|marketing|sales|hr|finance|operations|consultant|architect|engineer|developer|analyst|manager|director|designer|scientist|specialist|coordinator|executive|administrator|consultant)/im,
  ]
  for (const pattern of titlePatterns) {
    const match = text.match(pattern)
    if (match) {
      candidate.title = (match[1] || match[0]).trim().substring(0, 100)
      break
    }
  }

  // Extract location
  const locationPatterns = [
    /(?:location|city|address|based in)\s*[:\-]\s*(.+)/i,
    /\b(Bangalore|Bengaluru|Mumbai|Delhi|NCR|Hyderabad|Pune|Chennai|Kolkata|Noida|Gurgaon|Gurugram|Ahmedabad|Jaipur|Indore|Coimbatore|Kochi|Chandigarh|Lucknow|Bhopal)(?:\s*,\s*(India|Karnataka|Maharashtra|Tamil Nadu|Telangana|Uttar Pradesh|West Bengal|Gujarat|Rajasthan|Madhya Pradesh|Kerala))?/i,
  ]
  for (const pattern of locationPatterns) {
    const match = text.match(pattern)
    if (match) {
      candidate.location = match[0].replace(/^(location|city|address|based in)\s*[:\-]\s*/i, '').trim()
      break
    }
  }

  // Extract skills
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
    // Try to extract common tech skills from the whole text
    const techKeywords = ['JavaScript', 'TypeScript', 'Python', 'Java', 'React', 'Angular', 'Vue', 'Node.js', 'Express', 'Django', 'Flask', 'AWS', 'Azure', 'GCP', 'Docker', 'Kubernetes', 'MongoDB', 'PostgreSQL', 'MySQL', 'Redis', 'GraphQL', 'REST', 'CI/CD', 'Git', 'Machine Learning', 'Data Science', 'AI', 'NLP', 'C++', 'C#', '.NET', 'Spring', 'Hibernate', 'Jenkins', 'Terraform', 'Ansible', 'Linux', 'HTML', 'CSS', 'SASS', 'Tailwind', 'Figma', 'Photoshop', 'Agile', 'Scrum', 'JIRA']
    const found = techKeywords.filter(k => {
      try {
        const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        // Keywords with special chars (C++, C#, .NET) need lookaround boundaries
        // Normal alphabetic keywords use standard word boundary
        const hasSpecialChar = /[^a-zA-Z\s]/.test(k)
        const pattern = hasSpecialChar
          ? `(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`
          : `\\b${escaped}\\b`
        return new RegExp(pattern, 'i').test(text)
      } catch {
        return false
      }
    })
    if (found.length > 0) candidate.skills = found.join(', ')
  }

  // Extract education
  const eduSection = text.match(/education\s*[:\-]([\s\S]*?)(?:\n\n|\n[A-Z][a-z]+\s)/i)
  if (eduSection) {
    candidate.education = eduSection[1].replace(/\n/g, ' ').trim().substring(0, 200)
  } else {
    const degreeMatch = text.match(/\b(B\.?Tech|M\.?Tech|B\.?E|M\.?E|B\.?Sc|M\.?Sc|B\.?Com|M\.?Com|B\.?A|M\.?A|MBA|BBA|BCA|MCA|PhD|B\.?Pharm|MBBS|LLB|LLM|CA|CS|ICWA)\b[^.\n]{0,80}/i)
    if (degreeMatch) candidate.education = degreeMatch[0].trim()
  }

  // Extract experience years
  const expMatch = text.match(/(\d+)\+?\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp)/i)
  if (expMatch) candidate.experienceYears = parseInt(expMatch[1])

  // Extract current company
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

  // Summary from first few lines after name
  if (lines.length > 2) {
    const summaryLines = lines.slice(1, 5).filter(l =>
      l.length > 30 && l.length < 300 &&
      !l.match(emailRegex) && !l.match(phoneRegex)
    )
    if (summaryLines.length > 0) candidate.summary = summaryLines.join(' ').substring(0, 300)
  }

  return candidate
}

// ─── Extract text from a single file (standalone or within ZIP) ────

async function extractTextFromFile(
  fileBuffer: ArrayBuffer,
  fileName: string
): Promise<string> {
  const lowerName = fileName.toLowerCase()

  if (lowerName.endsWith('.docx')) {
    // DOCX = ZIP archive with XML → use JSZip extraction (Vercel-safe)
    return await extractDocxText(fileBuffer)
  } else if (lowerName.endsWith('.txt')) {
    return new TextDecoder().decode(fileBuffer)
  } else if (lowerName.endsWith('.doc')) {
    // .doc (legacy binary format) — best-effort text extraction
    const text = new TextDecoder('utf-8', { fatal: false }).decode(fileBuffer)
    // Filter to readable characters
    return text.replace(/[^\x20-\x7E\u4e00-\u9fff\u0900-\u097F\n\r]/g, ' ').replace(/\s+/g, ' ')
  } else if (lowerName.endsWith('.pdf')) {
    // PDF basic text extraction (no external deps)
    const text = new TextDecoder('utf-8', { fatal: false }).decode(fileBuffer)
    return text.replace(/[^\x20-\x7E\n\r]/g, ' ').replace(/\s+/g, ' ')
  }

  return ''
}

// ─── POST Handler ──────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MAX_CANDIDATES_PER_UPLOAD = 200
const MAX_FILE_BYTES = 4 * 1024 * 1024

/** A strong temporary password; the candidate must replace it at first login. */
function generateTempPassword(length = 12): string {
  const upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const lower = 'abcdefghijklmnopqrstuvwxyz'
  const digits = '0123456789'
  const special = '!@#$%&*'
  const all = upper + lower + digits + special
  const parts = [
    upper[randomInt(upper.length)],
    lower[randomInt(lower.length)],
    digits[randomInt(digits.length)],
    special[randomInt(special.length)],
  ]
  while (parts.length < length) parts.push(all[randomInt(all.length)])
  for (let i = parts.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[parts[i], parts[j]] = [parts[j], parts[i]]
  }
  return parts.join('')
}

const clean = (value: unknown, max = 500): string => {
  if (typeof value !== 'string') return value === undefined || value === null ? '' : String(value).trim().slice(0, max)
  const text = value
    .replace(/&([a-z]+|#\d+|#x[0-9a-f]+);/gi, ' ') // entities → space
    .replace(/<[^>]*>/g, ' ') // tags → space
    .replace(/\s+/g, ' ')
    .trim()
  return text.slice(0, max)
}

type ImportOutcome =
  | { status: 'created'; userId: string; welcomeEmail: 'sent' | 'failed' | 'not_configured'; message: string; tempPassword?: string }
  | { status: 'duplicate' | 'invalid' | 'error'; message: string }

/**
 * POST /api/agents/upload-resumes  (multipart form)
 *   agentId     a Data Entry agent
 *   file?       .docx, .doc, .txt, .csv, .pdf or a .zip of those
 *   candidates? manual entry — JSON array (or one object) of { name, email, phone, … }
 *
 * Every resume with a usable e-mail address becomes a real candidate account with the
 * facts read from the resume (nothing is estimated) and the standard welcome e-mail. A
 * resume whose address is already registered is reported as a duplicate and left alone.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 })
  }

  const file = formData.get('file') as File | null
  const agentId = String(formData.get('agentId') || '').trim()
  const manualData = String(formData.get('candidates') || '')
  if (!agentId) return NextResponse.json({ error: 'Agent ID is required' }, { status: 400 })
  if (file && file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: 'File is too large. Upload files up to 4 MB.' }, { status: 413 })
  }

  const candidates: Record<string, any>[] = []

  if (manualData) {
    try {
      const parsed = JSON.parse(manualData)
      candidates.push(...(Array.isArray(parsed) ? parsed : [parsed]))
    } catch {
      return NextResponse.json({ error: 'Invalid candidates JSON data' }, { status: 400 })
    }
  }

  if (file) {
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const lowerName = file.name.toLowerCase()

    if (lowerName.endsWith('.zip')) {
      try {
        const zip = await JSZip.loadAsync(buffer)
        const fileEntries = Object.entries(zip.files).filter(
          ([name, f]) => !f.dir && /\.(docx?|txt|pdf)$/i.test(name) && !name.startsWith('__MACOSX')
        )
        for (const [entryName, zipEntry] of fileEntries) {
          const fileName = entryName.split('/').pop() || entryName
          try {
            const text = await extractTextFromFile(await zipEntry.async('arraybuffer'), fileName)
            if (text && text.trim().length > 10) candidates.push(parseResumeText(text, fileName))
            else candidates.push({ name: '', email: '', source: entryName, status: 'invalid', message: 'The file contains no readable text' })
          } catch (err: any) {
            candidates.push({ name: '', email: '', source: entryName, status: 'invalid', message: 'Could not read the file: ' + (err?.message || String(err)) })
          }
        }
      } catch (zipErr: any) {
        return NextResponse.json({ error: 'Failed to process ZIP file. Please ensure it is a valid ZIP archive.', details: String(zipErr) }, { status: 400 })
      }
    } else if (lowerName.endsWith('.csv')) {
      const lines = buffer.toString('utf-8').split('\n').filter(l => l.trim())
      if (lines.length > 1) {
        const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/['"]/g, ''))
        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(',').map(v => v.trim().replace(/['"]/g, ''))
          const candidate: Record<string, any> = { source: file.name }
          headers.forEach((h, idx) => {
            const val = values[idx] || ''
            if (h.includes('name')) candidate.name = val
            else if (h.includes('email') || h.includes('mail')) candidate.email = val
            else if (h.includes('phone') || h.includes('mobile') || h.includes('contact')) candidate.phone = val
            else if (h.includes('location') || h.includes('city')) candidate.location = val
            else if (h.includes('title') || h.includes('role') || h.includes('position') || h.includes('designation')) candidate.title = val
            else if (h.includes('company') || h.includes('employer') || h.includes('organization')) candidate.company = val
            else if (h.includes('skill')) candidate.skills = val
            else if (h.includes('education') || h.includes('degree') || h.includes('qualification')) candidate.education = val
            else if (h.includes('experience') || h.includes('exp') || h.includes('years')) candidate.experienceYears = parseInt(val) || 0
            else if (h.includes('linkedin')) candidate.linkedIn = val
            else if (h.includes('summary') || h.includes('profile') || h.includes('about')) candidate.summary = val
          })
          candidates.push(candidate)
        }
      }
    } else if (/\.(docx|doc|txt|pdf)$/.test(lowerName)) {
      try {
        const text = await extractTextFromFile(arrayBuffer, file.name)
        if (text.trim().length > 10) candidates.push(parseResumeText(text, file.name))
        else candidates.push({ name: '', email: '', source: file.name, status: 'invalid', message: 'The file appears to be empty or could not be read' })
      } catch (err: any) {
        return NextResponse.json({
          error: 'Failed to read ' + file.name + ': ' + (err?.message || 'unsupported file'),
          hint: 'Legacy .doc files and scanned PDFs cannot be read. Save the resume as .docx or upload a .txt version.',
        }, { status: 400 })
      }
    } else {
      return NextResponse.json({ error: `Unsupported file format: ${file.name}. Supported formats: .zip, .docx, .doc, .txt, .csv, .pdf` }, { status: 400 })
    }
  }

  if (candidates.length === 0) {
    return NextResponse.json({ error: 'No candidates were found in the upload.' }, { status: 400 })
  }
  if (candidates.length > MAX_CANDIDATES_PER_UPLOAD) {
    return NextResponse.json({ error: `Please upload at most ${MAX_CANDIDATES_PER_UPLOAD} resumes at a time (received ${candidates.length}).` }, { status: 400 })
  }

  try {
    const agent = await db.aIAgent.findUnique({ where: { id: agentId } })
    if (!agent) return NextResponse.json({ error: 'Agent not found' }, { status: 404 })
    if (agent.type !== 'ADMIN_DATA_ENTRY') {
      return NextResponse.json({ error: 'Resumes are imported by a Data Entry agent' }, { status: 400 })
    }

    const loginUrl = `${process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'}/login`
    const emailConfigured = await emailDeliveryConfigured()
    const results: Array<Record<string, any>> = []
    let sentToday = agent.dailyLimit - dailyAllowance(agent)

    for (const candidate of candidates) {
      const name = clean(candidate.name, 120)
      const email = clean(candidate.email, 254).toLowerCase()
      const source = clean(candidate.source, 300)

      if (!EMAIL_RE.test(email)) {
        results.push({ name, email, source, status: 'invalid', message: candidate.message || 'No usable e-mail address was found, so no account can be created' })
        continue
      }

      const profile = {
        headline: clean(candidate.headline || candidate.title, 200),
        currentRole: clean(candidate.title, 200),
        currentCompany: clean(candidate.company, 200),
        education: clean(candidate.education, 500),
        skills: clean(candidate.skills, 2000),
        linkedInUrl: clean(candidate.linkedIn || candidate.linkedInUrl, 500),
        experienceYears: Number.isFinite(Number(candidate.experienceYears)) ? Math.min(Math.max(Number(candidate.experienceYears), 0), 60) : 0,
      }
      const tempPassword = generateTempPassword()

      let outcome: ImportOutcome
      let userId: string | null = null

      try {
        const created = await dbAdapter.createUser({
          email,
          password: tempPassword,
          name: name || email.split('@')[0],
          role: 'JOB_SEEKER',
          phone: clean(candidate.phone, 40) || undefined,
          location: clean(candidate.location, 200) || undefined,
          bio: clean(candidate.summary, 1000) || undefined,
          mustChangePassword: true,          jobSeekerProfile: profile,
        })

        if (created.error) {
          outcome = created.status === 409
            ? { status: 'duplicate', message: `A user with the address ${email} already exists` }
            : { status: 'error', message: created.error }
        } else {
          const createdUserId: string = created.user.id
          userId = createdUserId
          const welcome = await sendWelcomeEmail({ id: createdUserId, name: created.user.name ?? '', email, role: 'JOB_SEEKER' }, { tempPassword, loginUrl })
          try {
            await dbAdapter.updateUser(createdUserId, { invitedAt: new Date().toISOString(), invitationSent: welcome.success })
          } catch { /* flag only */ }

          // The e-mail log holds only what was really handed to a mail server.
          if (!welcome.notConfigured) {
            await db.aIAgentEmail.create({
              data: {
                agentId, toEmail: email, toName: created.user.name ?? '', company: profile.currentCompany || null,
                subject: 'Welcome to 3 Boxes Jobs',
                body: 'Welcome e-mail with the login details (sent through the standard welcome template).',
                status: welcome.success ? 'SENT' : 'FAILED',
                sentAt: welcome.success ? new Date() : null,
                bouncedReason: welcome.success ? null : welcome.error || null,
              },
            }).catch((error: unknown) => console.error('[upload-resumes] Could not log the welcome e-mail:', error))
            sentToday++
          }

          outcome = {
            status: 'created',
            userId: createdUserId,
            welcomeEmail: welcome.success ? 'sent' : welcome.notConfigured ? 'not_configured' : 'failed',
            message: welcome.success
              ? `Candidate account created and the welcome e-mail was handed to the mail server`
              : 'Candidate account created, but no welcome e-mail was sent — share the temporary password directly',
            ...(welcome.success ? {} : { tempPassword }),
          }
        }
      } catch (error: any) {
        console.error('[upload-resumes] Candidate import failed:', error)
        outcome = { status: 'error', message: error?.message || 'Failed to create the candidate' }
      }

      const { tempPassword: _password, ...storedOutcome } = outcome as any
      await db.aIAgentTask.create({
        data: {
          agentId,
          type: 'upload_resume',
          status: outcome.status === 'error' ? 'FAILED' : 'COMPLETED',
          priority: 5,
          targetEmail: email,
          targetName: name || null,
          targetCompany: profile.currentCompany || null,
          targetData: JSON.stringify({ name, email, source, ...profile }),
          result: JSON.stringify(storedOutcome),
          error: outcome.status === 'error' ? outcome.message : null,
          completedAt: new Date(),
        },
      }).catch((error: unknown) => console.error('[upload-resumes] Could not log the task:', error))

      const counters: Record<string, unknown> = { totalTasks: { increment: 1 }, lastRunAt: new Date(), dailyResetAt: new Date(), dailySent: sentToday }
      if (outcome.status === 'created') counters.totalSuccess = { increment: 1 }
      if (outcome.status === 'error') counters.totalFailed = { increment: 1 }
      if (outcome.status === 'created' && outcome.welcomeEmail === 'sent') counters.totalEmailsSent = { increment: 1 }
      await db.aIAgent.update({ where: { id: agentId }, data: counters }).catch((error: unknown) => console.error('[upload-resumes] Could not update agent counters:', error))
      await recordDailyActivity(agentId, {
        tasksCreated: 1,
        tasksCompleted: outcome.status === 'created' ? 1 : 0,
        tasksFailed: outcome.status === 'error' ? 1 : 0,
        emailsSent: outcome.status === 'created' && outcome.welcomeEmail === 'sent' ? 1 : 0,
        emailsFailed: outcome.status === 'created' && outcome.welcomeEmail === 'failed' ? 1 : 0,
      })

      results.push({
        name: name || email.split('@')[0], email, source,
        title: profile.currentRole, company: profile.currentCompany, location: clean(candidate.location, 200),
        skills: profile.skills, experienceYears: profile.experienceYears,
        status: outcome.status,
        userId,
        welcomeEmail: outcome.status === 'created' ? outcome.welcomeEmail : undefined,
        // The password is shown only when the candidate did not receive it by e-mail.
        ...(outcome.status === 'created' && outcome.welcomeEmail !== 'sent' ? { tempPassword } : {}),
        message: outcome.message,
      })
    }

    const count = (status: string) => results.filter(r => r.status === status).length
    return NextResponse.json({
      message: `${count('created')} account${count('created') === 1 ? '' : 's'} created, ${count('duplicate')} already registered, ${count('invalid')} without a usable address, ${count('error')} failed`,
      totalProcessed: results.length,
      created: count('created'),
      duplicates: count('duplicate'),
      invalid: count('invalid'),
      errors: count('error'),
      emailConfigured,
      results,
    }, { status: 201 })
  } catch (error: any) {
    console.error('[UPLOAD] Resume upload error:', error)
    return NextResponse.json({ error: 'Failed to process resume upload', details: error.message || String(error) }, { status: 500 })
  }
}
