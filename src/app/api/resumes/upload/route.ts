/**
 * Mobile/web resume upload — multipart POST with a session token.
 *
 *   POST /api/resumes/upload
 *     Authorization: Bearer <token>
 *     multipart/form-data: file=<pdf|docx|doc|txt>  (≤ 5 MB)
 *
 * Extracts the text, parses it into structured sections, and creates a
 * Resume row (uploadSource: true) for the signed-in user. Auth required.
 */

import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { extractResumeText, parseResumeText, fallbackTitle, MAX_RESUME_BYTES } from '@/lib/resume-parse'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Upload the resume file as multipart form data (field: file)' }, { status: 400, headers: NO_STORE })
  }

  const file = form.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'No file received — attach the resume as the "file" field' }, { status: 400, headers: NO_STORE })
  }
  const title = typeof form.get('title') === 'string' ? (form.get('title') as string).trim().slice(0, 80) : ''

  if (file.size > MAX_RESUME_BYTES) {
    return NextResponse.json({ error: 'The file is larger than 5 MB — compress it or remove scanned pages' }, { status: 413, headers: NO_STORE })
  }
  if (!/\.(docx?|pdf|txt|csv)$/i.test(file.name)) {
    return NextResponse.json({ error: 'Unsupported file type — upload a PDF, DOCX, DOC or TXT resume' }, { status: 415, headers: NO_STORE })
  }

  let text: string
  try {
    text = await extractResumeText(await file.arrayBuffer(), file.name)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The file could not be read'
    return NextResponse.json({ error: message }, { status: 422, headers: NO_STORE })
  }
  if (text.replace(/\s/g, '').length < 40) {
    return NextResponse.json({ error: 'Almost no text could be read — the file may be a scanned image. Upload a text-based PDF or DOCX.' }, { status: 422, headers: NO_STORE })
  }

  try {
    const parsed = parseResumeText(text, file.name)
    const resume = await db.resume.create({
      data: {
        userId: auth.userId,
        title: title || fallbackTitle(file.name),
        summary: parsed.summary ?? null,
        experience: JSON.stringify(parsed.experience),
        education: JSON.stringify(parsed.education),
        skills: JSON.stringify(parsed.skills),
        certifications: JSON.stringify(parsed.certifications),
        projects: JSON.stringify(parsed.projects),
        languages: JSON.stringify(parsed.languages),
        achievements: JSON.stringify(parsed.achievements),
        fileName: file.name.slice(0, 160),
        fileType: (file.name.split('.').pop() ?? '').toUpperCase().slice(0, 8),
        fileSize: file.size,
        rawText: text.slice(0, 20000),
        uploadSource: true,
        parsedData: JSON.stringify({
          name: parsed.name ?? null,
          email: parsed.email ?? null,
          phone: parsed.phone ?? null,
          location: parsed.location ?? null,
        }),
      },
    })

    return NextResponse.json({
      resume,
      parse: {
        skillsFound: parsed.skills.length,
        experienceEntries: parsed.experience.length,
        educationEntries: parsed.education.length,
        certifications: parsed.certifications.length,
        languages: parsed.languages.length,
        contactFound: Boolean(parsed.email || parsed.phone),
        name: parsed.name ?? null,
        email: parsed.email ?? null,
      },
    }, { status: 201, headers: NO_STORE })
  } catch (error) {
    console.error('[resumes/upload] Failed:', error)
    return NextResponse.json({ error: 'Could not save the resume — try again' }, { status: 500, headers: NO_STORE })
  }
}
