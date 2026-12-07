/**
 * Company verification workflow — the compliance gate for employer accounts.
 *
 * A CORPORATE account must upload its statutory documents (GST, registration
 * certificate, PAN card, MCA/AOA docs) which the super admin reviews. Only
 * APPROVED companies may search candidates, see applicant details, run the AI
 * hiring tools or post jobs. Posting a job additionally requires a verified
 * e-mail address and phone number (OTP).
 *
 * Admin / staff accounts are never gated. `isVerified` mirrors the APPROVED
 * status so the existing public "verified badge" keeps working.
 */

import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import type { AuthUser } from '@/lib/auth-helpers'

export const VERIFICATION_STATUSES = ['NOT_SUBMITTED', 'PENDING', 'APPROVED', 'REJECTED'] as const
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number]

export interface CompanyDocTypeMeta {
  type: string
  label: string
  required: boolean
  hint: string
}

/** The documents a company can upload for review — shown in this order in the UI. */
export const COMPANY_DOC_TYPES: CompanyDocTypeMeta[] = [
  { type: 'GST_CERTIFICATE', label: 'GST Certificate', required: true, hint: 'Goods and Services Tax registration of the company' },
  { type: 'REGISTRATION_CERTIFICATE', label: 'Company Registration Certificate', required: true, hint: 'Certificate of Incorporation / registration' },
  { type: 'PAN_CARD', label: 'PAN Card Copy', required: true, hint: 'Company PAN card' },
  { type: 'MCA_DOC', label: 'MCA Documents (if any)', required: false, hint: 'Ministry of Corporate Affairs filings, DIN/DSC letters' },
  { type: 'AOA_DOC', label: 'AOA Documents (if any)', required: false, hint: 'Articles / Memorandum of Association' },
  { type: 'OTHER', label: 'Other supporting document (optional)', required: false, hint: 'Anything else you want the reviewers to see' },
]

export const ALLOWED_UPLOAD_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg']
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024 // 5 MB per document

export interface CompanyVerificationState {
  corporateProfileId: string | null
  companyName: string | null
  status: VerificationStatus | 'NO_PROFILE'
  note: string | null
  submittedAt: string | null
  reviewedAt: string | null
  docs: {
    id: string
    docType: string
    fileName: string
    fileType: string
    fileSize: number
    status: string
    rejectionNote: string | null
    createdAt: string
  }[]
}

/** Full verification state of a company profile (docs metadata, no file bytes). */
export async function getCompanyVerificationState(corporateProfileId: string): Promise<CompanyVerificationState> {
  const profile = await db.corporateProfile.findUnique({
    where: { id: corporateProfileId },
    select: {
      id: true,
      companyName: true,
      isVerified: true,
      verificationStatus: true,
      verificationNote: true,
      verificationSubmittedAt: true,
      verificationReviewedAt: true,
      documents: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, docType: true, fileName: true, fileType: true, fileSize: true,
          status: true, rejectionNote: true, createdAt: true,
        },
      },
    },
  })
  if (!profile) {
    return { corporateProfileId: null, companyName: null, status: 'NO_PROFILE', note: null, submittedAt: null, reviewedAt: null, docs: [] }
  }
  // `isVerified` is the source of truth for legacy rows; APPROVED mirrors it.
  const status: VerificationStatus = profile.isVerified && profile.verificationStatus !== 'PENDING' && profile.verificationStatus !== 'REJECTED'
    ? 'APPROVED'
    : ((VERIFICATION_STATUSES as readonly string[]).includes(profile.verificationStatus) ? profile.verificationStatus as VerificationStatus : 'NOT_SUBMITTED')
  return {
    corporateProfileId: profile.id,
    companyName: profile.companyName,
    status,
    note: profile.verificationNote,
    submittedAt: profile.verificationSubmittedAt?.toISOString() ?? null,
    reviewedAt: profile.verificationReviewedAt?.toISOString() ?? null,
    docs: profile.documents.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
  }
}

/** Resolve the company profile of the calling user (CORPORATE → own profile). */
export async function getCompanyProfileForUser(userId: string) {
  return db.corporateProfile.findUnique({
    where: { userId },
    select: { id: true, companyName: true, isVerified: true, verificationStatus: true },
  })
}

/**
 * Gate for candidate-facing employer APIs. CORPORATE accounts pass only when
 * their verification is APPROVED; administrators and other staff always pass.
 * Returns a ready-made 403 response, or null when the caller may proceed.
 */
export async function companyApprovalGate(auth: AuthUser): Promise<NextResponse | null> {
  if (auth.role !== 'CORPORATE') return null // admins, HR staff, recruiters are not document-gated here
  const profile = await getCompanyProfileForUser(auth.userId)
  if (!profile) {
    return NextResponse.json(
      { error: 'Complete your company profile first', code: 'COMPANY_PROFILE_MISSING' },
      { status: 403 },
    )
  }
  const state = await getCompanyVerificationState(profile.id)
  if (state.status !== 'APPROVED') {
    return NextResponse.json(
      {
        error: state.status === 'REJECTED'
          ? 'Your company verification was rejected — review the note and re-upload your documents'
          : 'Your company documents are still awaiting admin approval',
        code: 'COMPANY_NOT_APPROVED',
        verificationStatus: state.status,
      },
      { status: 403 },
    )
  }
  return null
}

/** E-mail + phone OTP state of a user (needed before a job can be posted). */
export async function getContactVerification(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, phone: true, emailVerified: true, phoneVerified: true },
  })
  return {
    email: user?.email ?? null,
    phone: user?.phone ?? null,
    emailVerified: user?.emailVerified ?? false,
    phoneVerified: user?.phoneVerified ?? false,
    missing: [
      ...(user?.emailVerified ? [] : ['email']),
      ...(user?.phoneVerified ? [] : ['phone']),
    ],
  }
}
