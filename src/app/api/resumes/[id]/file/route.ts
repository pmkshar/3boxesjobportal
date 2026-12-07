/**
 * Resume file serving — the in-app PDF viewer.
 *
 *   POST /api/resumes/{id}/file
 *        issues a short-lived view URL (the resume owner or an administrator)
 *   GET  /api/resumes/{id}/file?t=<token>
 *        serves the stored PDF inline (also accepts a Bearer token)
 *
 * Resumes uploaded before file storage existed have no bytes — the POST
 * response reports that so the UI can explain why no preview is possible.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'
import { issueFileViewToken, verifyFileViewToken } from '@/lib/file-view'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

async function loadResume(id: string) {
  return db.resume.findUnique({
    where: { id },
    select: { id: true, userId: true, fileName: true, fileData: true },
  })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const resume = await loadResume(id)
  if (!resume) return NextResponse.json({ error: 'Resume not found' }, { status: 404, headers: NO_STORE })

  const isAdmin = (ADMIN_ROLES as readonly string[]).includes(auth.role)
  if (resume.userId !== auth.userId && !isAdmin) return forbidden('You cannot view this resume')
  if (!resume.fileData) {
    return NextResponse.json({ error: 'This resume was uploaded without the original file — only the parsed text exists. Ask the candidate to re-upload it as a PDF.', code: 'NO_FILE' }, { status: 409, headers: NO_STORE })
  }

  const token = await issueFileViewToken('resume', resume.id, auth.userId)
  return NextResponse.json({ url: `/api/resumes/${resume.id}/file?t=${token}` }, { headers: NO_STORE })
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const resume = await loadResume(id)
  if (!resume) return NextResponse.json({ error: 'Resume not found' }, { status: 404, headers: NO_STORE })

  const token = request.nextUrl.searchParams.get('t') || ''
  let allowed = token ? Boolean(await verifyFileViewToken(token, 'resume', resume.id)) : false
  if (!allowed) {
    const viewer = await (async () => {
      try {
        const auth = await requireAuth(request)
        return auth instanceof NextResponse ? null : auth
      } catch {
        return null
      }
    })()
    if (viewer) allowed = resume.userId === viewer.userId || (ADMIN_ROLES as readonly string[]).includes(viewer.role)
  }
  if (!allowed) return forbidden('The view link has expired — request a new one')
  if (!resume.fileData) {
    return NextResponse.json({ error: 'This resume was stored without the original file' }, { status: 409, headers: NO_STORE })
  }

  const bytes = Buffer.from(resume.fileData, 'base64')
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${(resume.fileName || 'resume.pdf').replace(/["\\]/g, '')}"`,
      'Cache-Control': 'private, no-store, max-age=0',
    },
  })
}
