/**
 * Admin Data Sourcing — upload resumes and parse them into candidate leads.
 *
 *   POST /api/admin/sourcing/resume   (multipart form: files[] — .docx, .txt, .csv, .pdf,
 *                                      legacy .doc, or a .zip of those)
 *
 * Each resume is read for name, e-mail, phone, location, role, company,
 * skills, education and experience. Every parsed resume becomes a pending
 * lead; the admin reviews the fields and converts it into a job-seeker
 * account through /leads/[id]/convert.
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import JSZip from 'jszip'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { withSourcedLeadTable } from '@/lib/db-selfheal'
import { extractTextFromFile, parseResumeText } from '@/lib/sourcing/resume'
import { visionReadText, visionConfigured, visionSetupHint } from '@/lib/ai/vision'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_FILE_BYTES = 4 * 1024 * 1024
const MAX_FILES = 50
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const IMAGE_RE = /\.(png|jpe?g|webp|gif)$/i

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 })
  }

  const files = [...formData.getAll('files'), ...formData.getAll('file')].filter(
    (entry): entry is File => entry instanceof File
  )
  if (files.length === 0) {
    return NextResponse.json({ error: 'Attach at least one resume file' }, { status: 400 })
  }
  if (files.length > MAX_FILES) {
    return NextResponse.json({ error: `Attach at most ${MAX_FILES} files at a time` }, { status: 413 })
  }

  const visionReady = visionConfigured()

  type Item = { fileName: string; size: number; text: string; parsed: ReturnType<typeof parseResumeText> | null; error?: string }
  const items: Item[] = []

  /** Adds one inner file (standalone or inside a ZIP) to the items list. */
  async function readInner(buffer: ArrayBuffer, fileName: string, size: number): Promise<void> {
    try {
      const text = await extractTextFromFile(buffer, fileName)
      if (text && text.trim().length > 10) {
        items.push({ fileName, size, text, parsed: parseResumeText(text, fileName) })
      } else {
        items.push({
          fileName, size, text: '', parsed: null,
          error: 'No readable text found — scanned PDFs cannot be parsed; save it as .docx/.txt or upload it as an image (screenshot)',
        })
      }
    } catch (err: unknown) {
      items.push({
        fileName, size, text: '', parsed: null,
        error: err instanceof Error ? err.message : 'Could not read the file',
      })
    }
  }

  /** Reads a resume that is an image (Instagram posts, photo of a CV) via the vision model. */
  async function readImage(buffer: ArrayBuffer, fileName: string, size: number, mime: string): Promise<void> {
    if (!visionReady) {
      items.push({
        fileName, size, text: '', parsed: null,
        error: 'Image resumes need a vision model — ' + visionSetupHint(),
      })
      return
    }
    try {
      const dataUrl = `data:${mime || 'image/jpeg'};base64,${Buffer.from(buffer).toString('base64')}`
      const result = await visionReadText(dataUrl)
      const text = result.text
      if (text && text.trim().length > 10) {
        items.push({ fileName, size, text, parsed: parseResumeText(text, fileName) })
      } else {
        items.push({ fileName, size, text: '', parsed: null, error: 'The model could not read any text from this image — try a clearer screenshot' })
      }
    } catch (err: unknown) {
      items.push({
        fileName, size, text: '', parsed: null,
        error: err instanceof Error ? err.message : 'Could not read the image',
      })
    }
  }

  for (const file of files) {
    if (file.size > MAX_FILE_BYTES) {
      items.push({ fileName: file.name, size: file.size, text: '', parsed: null, error: 'File is larger than 4 MB' })
      continue
    }
    const buffer = Buffer.from(await file.arrayBuffer())
    const asArrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
    if (file.name.toLowerCase().endsWith('.zip')) {
      try {
        const zip = await JSZip.loadAsync(buffer)
        for (const [entryName, entry] of Object.entries(zip.files)) {
          if (entry.dir || !/\.(docx?|txt|csv|pdf)$/i.test(entryName) || entryName.startsWith('__MACOSX')) continue
          await readInner(await entry.async('arraybuffer'), entryName.split('/').pop() || entryName, file.size)
        }
      } catch {
        items.push({ fileName: file.name, size: file.size, text: '', parsed: null, error: 'Not a valid ZIP archive' })
      }
    } else if (IMAGE_RE.test(file.name) || file.type.startsWith('image/')) {
      await readImage(asArrayBuffer, file.name, file.size, file.type)
    } else if (/\.(docx|doc|txt|csv|pdf)$/i.test(file.name)) {
      await readInner(asArrayBuffer, file.name, file.size)
    } else {
      items.push({ fileName: file.name, size: file.size, text: '', parsed: null, error: 'Unsupported format — use .docx, .txt, .csv, .pdf, an image (.png/.jpg/.webp) or a .zip of those' })
    }
  }

  // Persist one lead per parsed resume; rows with a usable e-mail are ready to convert.
  const saved: Array<Record<string, unknown>> = []
  for (const item of items) {
    if (!item.parsed) {
      saved.push({ fileName: item.fileName, status: 'failed', error: item.error })
      continue
    }
    const parsed = item.parsed
    // E-mail gate: resumes without a discoverable e-mail are NOT stored at all —
    // the owner only wants candidate leads we can actually contact.
    if (!parsed.email) {
      saved.push({ fileName: item.fileName, status: 'skipped-no-email', error: 'No e-mail found in the resume — not stored (only resumes with an e-mail are saved).' })
      continue
    }
    const data = {
      kind: 'resume',
      sourcePlatform: 'resume',
      rawText: item.text.slice(0, 200_000),
      scrapeData: JSON.stringify(parsed),
      candidateName: parsed.name?.slice(0, 120) || item.fileName.replace(/\.[^.]+$/, ''),
      contactEmail: parsed.email?.toLowerCase() || null,
      contactPhone: parsed.phone || null,
      location: parsed.location || null,
      jobDescription: parsed.summary || null,
      statusNote: parsed.parseWarning || null,
    }
    try {
      const lead = await withSourcedLeadTable(() => db.sourcedLead.create({ data }))
      saved.push({
        leadId: lead.id,
        fileName: item.fileName,
        name: data.candidateName,
        email: data.contactEmail,
        phone: data.contactPhone,
        title: parsed.title || null,
        skills: parsed.skills || null,
        experienceYears: parsed.experienceYears,
        status: EMAIL_RE.test(data.contactEmail || '') ? 'ready' : 'needs-email',
        parseWarning: parsed.parseWarning || null,
      })
    } catch (error: unknown) {
      console.error('[sourcing] Saving a resume lead failed:', error)
      saved.push({ fileName: item.fileName, status: 'failed', error: 'Could not save the parsed resume' })
    }
  }

  const ready = saved.filter(s => s.status === 'ready').length
  const skippedNoEmail = saved.filter(s => s.status === 'skipped-no-email').length
  const failed = saved.filter(s => s.status === 'failed').length

  return NextResponse.json(
    {
      message: `${ready} resume${ready === 1 ? '' : 's'} parsed and ready, ${skippedNoEmail} skipped without an e-mail, ${failed} failed`,
      total: saved.length,
      ready,
      skippedNoEmail,
      failed,
      results: saved,
    },
    { status: 201 }
  )
}
