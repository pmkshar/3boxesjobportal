'use client'

/**
 * Company verification gate — what an unapproved company sees instead of the
 * employer portal. Walks the account through the two mandatory steps:
 *   1. verify the contact e-mail and phone number with OTP codes;
 *   2. upload the statutory documents (GST, registration, PAN, MCA/AOA…).
 * After the documents are submitted the admin reviews them; only an APPROVED
 * company gets portal access (candidate search, jobs, applications…).
 */

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { apiFetch } from '@/lib/api-client'
import { formatFileSize, requestFileViewUrl } from '@/lib/file-view-client'
import { PdfViewerDialog, type PdfViewerTarget } from './PdfViewerDialog'
import {
  BadgeCheck, Building2, CheckCircle2, Clock, Eye, FileText, Info,
  Loader2, Mail, Phone, ShieldCheck, Trash2, Upload, XCircle,
} from 'lucide-react'

export interface VerificationDoc {
  id: string
  docType: string
  fileName: string
  fileType: string
  fileSize: number
  status: string
  rejectionNote?: string | null
  createdAt: string
}

export interface CompanyVerificationState {
  corporateProfileId: string | null
  companyName: string | null
  status: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'NO_PROFILE'
  note?: string | null
  submittedAt?: string | null
  reviewedAt?: string | null
  docs: VerificationDoc[]
  contact: { email: string | null; phone: string | null; emailVerified: boolean; phoneVerified: boolean; missing: string[] }
  requiredDocTypes: { type: string; label: string; required: boolean; hint: string }[]
  delivery: { emailConfigured: boolean; smsConfigured: boolean }
}

const DARK = '#05264e'
const MUTED = '#66789C'
const BORDER = '#E4E8EC'
const ACCENT = '#3c65f5'

/** One e-mail/phone OTP row — also embedded in the Post Job form. */
export function OtpVerificationCard({
  channel, address, verified, onVerified,
}: {
  channel: 'email' | 'phone'
  address: string
  verified: boolean
  onVerified?: (channel: 'email' | 'phone') => void
}) {
  const [code, setCode] = useState('')
  const [sending, setSending] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [codeSent, setCodeSent] = useState(false)

  const send = async () => {
    setSending(true)
    try {
      const res = await apiFetch('/api/corporate/verification/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) { toast.error(data?.error || 'Could not send the code'); return }
      if (data.alreadyVerified) { onVerified?.(channel); return }
      setCodeSent(true)
      toast.success(data.message || 'Code sent')
    } catch {
      toast.error('Network error — try again')
    } finally {
      setSending(false)
    }
  }

  const verify = async () => {
    if (!/^\d{6}$/.test(code)) { toast.error('Enter the 6-digit code'); return }
    setVerifying(true)
    try {
      const res = await apiFetch('/api/corporate/verification/otp', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, code }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) { toast.error(data?.error || 'Verification failed'); return }
      toast.success(data.message || 'Verified')
      setCodeSent(false)
      setCode('')
      onVerified?.(channel)
    } catch {
      toast.error('Network error — try again')
    } finally {
      setVerifying(false)
    }
  }

  const Icon = channel === 'email' ? Mail : Phone
  const label = channel === 'email' ? 'E-mail address' : 'Phone number'

  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: BORDER }}>
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${ACCENT}12`, color: ACCENT }}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: DARK }}>
            {label}
            {verified
              ? <Badge className="border-0 bg-emerald-50 text-emerald-700"><BadgeCheck className="mr-1 h-3 w-3" /> Verified</Badge>
              : <Badge className="border-0 bg-amber-50 text-amber-700"><Clock className="mr-1 h-3 w-3" /> Not verified</Badge>}
          </p>
          <p className="truncate text-xs" style={{ color: MUTED }}>{address || `No ${channel} on the account — add it in Company Profile`}</p>
        </div>
      </div>
      {!verified && (
        <div className="flex shrink-0 items-center gap-2">
          {!codeSent ? (
            <Button size="sm" variant="outline" onClick={send} disabled={sending || !address} className="border-[#E4E8EC] text-xs" style={{ color: DARK }}>
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
              Send code
            </Button>
          ) : (
            <>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit code"
                inputMode="numeric"
                className="h-8 w-32 text-sm tracking-[0.3em]"
              />
              <Button size="sm" onClick={verify} disabled={verifying} className="text-xs text-white" style={{ backgroundColor: ACCENT }}>
                {verifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />} Verify
              </Button>
              <Button size="sm" variant="ghost" onClick={send} disabled={sending} className="text-xs" style={{ color: MUTED }}>Resend</Button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** Upload button for one document type — owns its hidden file input. */
function DocUploadButton({ docType, hasDocs, busy, onPick }: { docType: string; hasDocs: boolean; busy: boolean; onPick: (file: File) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className="shrink-0 border-[#E4E8EC] text-xs"
        style={{ color: ACCENT }}
        disabled={busy}
        onClick={() => inputRef.current?.click()}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        {hasDocs ? 'Add another' : 'Upload'}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onPick(f)
          e.target.value = ''
        }}
      />
    </>
  )
}

export function CompanyVerificationGate({ state, onUpdated }: { state: CompanyVerificationState; onUpdated: () => void }) {
  const [busyDoc, setBusyDoc] = useState<string | null>(null)
  const [viewer, setViewer] = useState<PdfViewerTarget | null>(null)
  const pendingTypeRef = useRef<string | null>(null)

  const contactVerified = state.contact.emailVerified && state.contact.phoneVerified
  const docsUploaded = state.docs.length > 0

  const uploadDoc = async (docType: string, file: File) => {
    setBusyDoc(docType)
    try {
      const form = new FormData()
      form.append('docType', docType)
      form.append('file', file)
      const res = await apiFetch('/api/corporate/verification', { method: 'POST', body: form })
      const data = await res.json().catch(() => null)
      if (!res.ok) { toast.error(data?.error || 'The upload failed'); return }
      toast.success(data.message || 'Document uploaded')
      onUpdated()
    } catch {
      toast.error('Network error — try again')
    } finally {
      setBusyDoc(null)
      pendingTypeRef.current = null
    }
  }

  const removeDoc = async (docId: string) => {
    if (!window.confirm('Remove this document?')) return
    setBusyDoc(docId)
    try {
      const res = await apiFetch(`/api/corporate/verification?docId=${encodeURIComponent(docId)}`, { method: 'DELETE' })
      const data = await res.json().catch(() => null)
      if (!res.ok) { toast.error(data?.error || 'Could not remove the document'); return }
      toast.success('Document removed')
      onUpdated()
    } catch {
      toast.error('Network error — try again')
    } finally {
      setBusyDoc(null)
    }
  }

  const viewDoc = async (doc: VerificationDoc) => {
    try {
      await requestFileViewUrl(`/api/corporate/verification/docs/${doc.id}/file`)
      setViewer({ fileRoute: `/api/corporate/verification/docs/${doc.id}/file`, title: doc.fileName })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not open the document')
    }
  }

  const statusBanner = () => {
    if (state.status === 'REJECTED') {
      return (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-red-700"><XCircle className="h-4 w-4" /> Verification rejected</p>
          {state.note && <p className="mt-1 text-sm text-red-600">Admin note: {state.note}</p>}
          <p className="mt-1 text-xs text-red-500">Update or re-upload the documents below — your account is reviewed again afterwards.</p>
        </div>
      )
    }
    if (state.status === 'PENDING') {
      return (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-amber-700"><Clock className="h-4 w-4" /> Documents submitted — awaiting admin review</p>
          <p className="mt-1 text-xs text-amber-600">
            Submitted {state.submittedAt ? new Date(state.submittedAt).toLocaleString() : 'recently'}. The portal unlocks as soon as the admin approves your company.
          </p>
        </div>
      )
    }
    return (
      <div className="rounded-xl border p-4" style={{ borderColor: BORDER, backgroundColor: '#F5F7FC' }}>
        <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: DARK }}>
          <Info className="h-4 w-4" style={{ color: ACCENT }} /> Your company account is not verified yet
        </p>
        <p className="mt-1 text-xs" style={{ color: MUTED }}>
          Verify your contact details and upload the company documents below. An admin reviews them — only approved companies can search candidates and post jobs.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-16">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: `${ACCENT}12`, color: ACCENT }}>
          <Building2 className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold" style={{ color: DARK }}>Company Verification</h2>
          <p className="text-sm" style={{ color: MUTED }}>{state.companyName || 'Complete the steps below to activate your company account'}</p>
        </div>
      </div>

      {statusBanner()}

      {/* Step 1 — contact verification */}
      <div className="rounded-xl border bg-white p-5" style={{ borderColor: BORDER }}>
        <p className="mb-3 flex items-center gap-2 text-sm font-bold" style={{ color: DARK }}>
          <span className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: contactVerified ? '#0a7d43' : ACCENT }}>1</span>
          Verify your contact details
          {contactVerified && <Badge className="border-0 bg-emerald-50 text-emerald-700">Done</Badge>}
        </p>
        <div className="space-y-2.5">
          <OtpVerificationCard channel="email" address={state.contact.email || ''} verified={state.contact.emailVerified} onVerified={onUpdated} />
          <OtpVerificationCard channel="phone" address={state.contact.phone || ''} verified={state.contact.phoneVerified} onVerified={onUpdated} />
        </div>
        <p className="mt-2 text-[11px]" style={{ color: MUTED }}>
          The e-mail code arrives by e-mail; the phone code arrives by SMS. Both are needed before you can post a job.
        </p>
      </div>

      {/* Step 2 — documents */}
      <div className="rounded-xl border bg-white p-5" style={{ borderColor: BORDER }}>
        <p className="mb-3 flex items-center gap-2 text-sm font-bold" style={{ color: DARK }}>
          <span className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: state.status === 'PENDING' || state.status === 'APPROVED' ? '#0a7d43' : ACCENT }}>2</span>
          Upload your company documents
          {state.status === 'PENDING' && <Badge className="border-0 bg-amber-50 text-amber-700">Under review</Badge>}
          {state.status === 'APPROVED' && <Badge className="border-0 bg-emerald-50 text-emerald-700">Approved</Badge>}
        </p>
        <div className="space-y-2.5">
          {state.requiredDocTypes.map((docType) => {
            const uploaded = state.docs.filter((d) => d.docType === docType.type)
            const canEdit = state.status !== 'PENDING' && state.status !== 'APPROVED'
            return (
              <div key={docType.type} className="rounded-xl border p-3" style={{ borderColor: BORDER }}>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold" style={{ color: DARK }}>
                      {docType.label}
                      {docType.required
                        ? <Badge className="border-0 bg-blue-50 text-blue-700">Required</Badge>
                        : <Badge variant="outline" className="border-[#E4E8EC]" style={{ color: MUTED }}>Optional</Badge>}
                    </p>
                    <p className="text-xs" style={{ color: MUTED }}>{docType.hint} · PDF, PNG or JPG up to 5 MB</p>
                  </div>
                  {canEdit && (
                    <DocUploadButton
                      docType={docType.type}
                      hasDocs={uploaded.length > 0}
                      busy={busyDoc === docType.type}
                      onPick={(file) => uploadDoc(docType.type, file)}
                    />
                  )}
                </div>
                {uploaded.length > 0 && (
                  <div className="mt-2 space-y-1.5 border-t pt-2" style={{ borderColor: '#F0F2F5' }}>
                    {uploaded.map((doc) => (
                      <div key={doc.id} className="flex items-center gap-2 text-xs">
                        <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: ACCENT }} />
                        <span className="min-w-0 flex-1 truncate font-medium" style={{ color: DARK }}>{doc.fileName}</span>
                        <span className="shrink-0" style={{ color: MUTED }}>{formatFileSize(doc.fileSize)}</span>
                        {doc.status === 'APPROVED' && <Badge className="border-0 bg-emerald-50 text-emerald-700">Approved</Badge>}
                        {doc.status === 'REJECTED' && (
                          <span title={doc.rejectionNote || ''}><Badge className="border-0 bg-red-50 text-red-600">Rejected</Badge></span>
                        )}
                        {doc.status === 'PENDING' && <Badge className="border-0 bg-amber-50 text-amber-700">Pending</Badge>}
                        <button onClick={() => viewDoc(doc)} className="shrink-0 rounded p-1 hover:bg-[#F5F7FC]" title="View document" style={{ color: ACCENT }}>
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {canEdit && doc.status === 'PENDING' && (
                          <button onClick={() => removeDoc(doc.id)} className="shrink-0 rounded p-1 hover:bg-red-50" title="Remove document" style={{ color: '#B42318' }}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {docsUploaded && state.status !== 'PENDING' && state.status !== 'APPROVED' && (
          <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-[#F5F7FC] p-2.5 text-xs" style={{ color: MUTED }}>
            <CheckCircle2 className="h-3.5 w-3.5" style={{ color: '#0a7d43' }} />
            Documents uploaded — they are submitted for review automatically.
          </p>
        )}
      </div>

      {/* How it works */}
      <div className="rounded-xl border bg-white p-5" style={{ borderColor: BORDER }}>
        <p className="mb-2 text-sm font-bold" style={{ color: DARK }}>How the verification works</p>
        <ol className="space-y-1.5 text-xs" style={{ color: MUTED }}>
          <li>1. Verify your e-mail address and phone number with the one-time codes.</li>
          <li>2. Upload the company documents — GST, registration certificate and PAN card are mandatory; MCA / AOA documents if you have them.</li>
          <li>3. The admin reviews your submission. Until approval, candidate search and job posting stay locked.</li>
          <li>4. After approval you get full portal access; posting a job additionally needs the verified contacts.</li>
        </ol>
      </div>

      <PdfViewerDialog target={viewer} onClose={() => setViewer(null)} />
    </div>
  )
}
