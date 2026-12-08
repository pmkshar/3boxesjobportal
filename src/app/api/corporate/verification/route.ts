/**
 * Company verification — status, document upload, document removal.
 *
 *   GET    /api/corporate/verification            status + uploaded documents + contact state
 *   POST   /api/corporate/verification            multipart: docType, file (≤5 MB PDF/PNG/JPG)
 *   DELETE /api/corporate/verification?docId=…    remove one of your own PENDING documents
 *
 * Uploading the first document (or re-uploading after a rejection) moves the
 * company to PENDING and timestamps the submission. Approved companies cannot
 * change documents themselves — they contact the admin.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireAuth } from '@/lib/auth-helpers'
import { isEmailConfigured } from '@/lib/email/sender'
import { isSmsConfigured } from '@/lib/sms'
import {
  ALLOWED_UPLOAD_EXTENSIONS, COMPANY_DOC_TYPES, MAX_DOCUMENT_BYTES,
  getCompanyProfileForUser, getCompanyVerificationState, getContactVerification,
} from '@/lib/company-verification'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ['CORPORATE'])
  if (auth instanceof NextResponse) return auth

  const profile = await getCompanyProfileForUser(auth.userId)
  if (!profile) {
    return NextResponse.json({ error: 'No company profile found for this account', code: 'COMPANY_PROFILE_MISSING' }, { status: 404, headers: NO_STORE })
  }
  const [state, contact] = await Promise.all([
    getCompanyVerificationState(profile.id),
    getContactVerification(auth.userId),
  ])
  return NextResponse.json({
    ...state,
    contact,
    requiredDocTypes: COMPANY_DOC_TYPES,
    delivery: { emailConfigured: isEmailConfigured(), smsConfigured: isSmsConfigured() },
  }, { headers: NO_STORE })
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ['CORPORATE'])
  if (auth instanceof NextResponse) return auth

  const profile = await getCompanyProfileForUser(auth.userId)
  if (!profile) {
    return NextResponse.json({ error: 'No company profile found for this account', code: 'COMPANY_PROFILE_MISSING' }, { status: 404, headers: NO_STORE })
  }
  const state = await getCompanyVerificationState(profile.id)
  if (state.status === 'APPROVED') {
    return NextResponse.json({ error: 'Your company is already approved — contact support to change documents', code: 'ALREADY_APPROVED' }, { status: 409, headers: NO_STORE })
  }

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Send the document as multipart form data (fields: docType, file)' }, { status: 400, headers: NO_STORE })
  }
  const docType = String(form.get('docType') || '').trim()
  const file = form.get('file')
  if (!(file instanceof File) || !docType) {
    return NextResponse.json({ error: 'Both docType and file are required' }, { status: 400, headers: NO_STORE })
  }
  if (!COMPANY_DOC_TYPES.some((t) => t.type === docType)) {
    return NextResponse.json({ error: `Unknown document type "${docType}"` }, { status: 400, headers: NO_STORE })
  }
  const extension = (file.name.split('.').pop() || '').toLowerCase()
  if (!ALLOWED_UPLOAD_EXTENSIONS.includes(extension)) {
    return NextResponse.json({ error: 'Only PDF, PNG, JPG or JPEG documents are accepted' }, { status: 415, headers: NO_STORE })
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return NextResponse.json({ error: 'The document is larger than 5 MB' }, { status: 413, headers: NO_STORE })
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer())
    await db.companyDocument.create({
      data: {
        corporateId: profile.id,
        docType,
        fileName: file.name.slice(0, 160),
        fileType: extension.toUpperCase().slice(0, 5),
        fileSize: file.size,
        fileData: bytes.toString('base64'),
        status: 'PENDING',
      },
    })
    // First upload or re-submission after rejection → (back to) under review.
    const updated = await db.corporateProfile.update({
      where: { id: profile.id },
      data: {
        verificationStatus: 'PENDING',
        verificationSubmittedAt: new Date(),
        verificationNote: state.status === 'REJECTED' ? null : undefined,
      },
    })
    return NextResponse.json({
      message: 'Document uploaded — your verification is now awaiting admin review',
      status: updated.verificationStatus,
      submittedAt: updated.verificationSubmittedAt?.toISOString() ?? null,
    }, { status: 201, headers: NO_STORE })
  } catch (error) {
    console.error('[corporate/verification] upload failed:', error)
    return NextResponse.json({ error: 'Could not save the document — try again' }, { status: 500, headers: NO_STORE })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request, ['CORPORATE'])
  if (auth instanceof NextResponse) return auth

  const profile = await getCompanyProfileForUser(auth.userId)
  if (!profile) {
    return NextResponse.json({ error: 'No company profile found for this account' }, { status: 404, headers: NO_STORE })
  }
  const docId = (request.nextUrl.searchParams.get('docId') || '').trim()
  if (!docId) return NextResponse.json({ error: 'docId is required' }, { status: 400, headers: NO_STORE })

  const doc = await db.companyDocument.findUnique({ where: { id: docId }, select: { id: true, corporateId: true, status: true } })
  if (!doc || doc.corporateId !== profile.id) {
    return NextResponse.json({ error: 'Document not found' }, { status: 404, headers: NO_STORE })
  }
  if (doc.status !== 'PENDING') {
    return NextResponse.json({ error: 'Reviewed documents cannot be removed — contact support' }, { status: 409, headers: NO_STORE })
  }
  await db.companyDocument.delete({ where: { id: docId } })

  const remaining = await db.companyDocument.count({ where: { corporateId: profile.id } })
  if (remaining === 0) {
    await db.corporateProfile.update({
      where: { id: profile.id },
      data: { verificationStatus: 'NOT_SUBMITTED', verificationSubmittedAt: null },
    })
  }
  return NextResponse.json({ ok: true, remainingDocuments: remaining }, { headers: NO_STORE })
}
