/**
 * Company document file serving.
 *
 *   POST /api/corporate/verification/docs/{id}/file
 *        issues a short-lived view URL (owner company or an administrator)
 *   GET  /api/corporate/verification/docs/{id}/file?t=<token>
 *        serves the stored document inline (also accepts a Bearer token)
 *
 * The document bytes never leave the database without one of these checks,
 * and a view URL only ever names this one document and expires in 5 minutes.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'
import { issueFileViewToken, verifyFileViewToken } from '@/lib/file-view'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

const MIME_BY_EXTENSION: Record<string, string> = {
  PDF: 'application/pdf',
  PNG: 'image/png',
  JPG: 'image/jpeg',
  JPEG: 'image/jpeg',
}

async function loadDocument(id: string) {
  return db.companyDocument.findUnique({
    where: { id },
    select: { id: true, corporateId: true, fileName: true, fileType: true, fileData: true, corporate: { select: { userId: true } } },
  })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const doc = await loadDocument(id)
  if (!doc) return NextResponse.json({ error: 'Document not found' }, { status: 404, headers: NO_STORE })

  const isOwner = auth.role === 'CORPORATE' && doc.corporate.userId === auth.userId
  const isAdmin = (ADMIN_ROLES as readonly string[]).includes(auth.role)
  if (!isOwner && !isAdmin) return forbidden('You cannot view this document')

  const token = await issueFileViewToken('company-doc', doc.id, auth.userId)
  return NextResponse.json({ url: `/api/corporate/verification/docs/${doc.id}/file?t=${token}` }, { headers: NO_STORE })
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const doc = await loadDocument(id)
  if (!doc) return NextResponse.json({ error: 'Document not found' }, { status: 404, headers: NO_STORE })

  // Two ways in: a short-lived view token, or the signed-in owner/admin.
  const token = request.nextUrl.searchParams.get('t') || ''
  let allowed = token ? Boolean(await verifyFileViewToken(token, 'company-doc', doc.id)) : false
  if (!allowed) {
    const viewer = await (async () => {
      try {
        const auth = await requireAuth(request)
        return auth instanceof NextResponse ? null : auth
      } catch {
        return null
      }
    })()
    if (viewer) {
      const isOwner = viewer.role === 'CORPORATE' && doc.corporate.userId === viewer.userId
      const isAdmin = (ADMIN_ROLES as readonly string[]).includes(viewer.role)
      allowed = isOwner || isAdmin
    }
  }
  if (!allowed) return forbidden('The view link has expired — request a new one')

  const bytes = Buffer.from(doc.fileData, 'base64')
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      'Content-Type': MIME_BY_EXTENSION[doc.fileType] || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${doc.fileName.replace(/["\\]/g, '')}"`,
      'Cache-Control': 'private, no-store, max-age=0',
    },
  })
}
