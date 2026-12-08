'use client'

/**
 * Company document review dialog (admin) — shows every compliance document a
 * company uploaded (GST, registration certificate, PAN card, MCA/AOA…),
 * opens each in the in-app viewer, and approves / rejects the company
 * verification with a note. Used from the Jobs & Companies view and the
 * Company Verification admin section.
 */

import { useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiJson } from '@/lib/api-client'
import { formatFileSize, requestFileViewUrl } from '@/lib/file-view-client'
import { plainText } from '@/lib/text'
import { CheckCircle2, Eye, FileText, Loader2, XCircle } from 'lucide-react'
import { PdfViewerDialog, type PdfViewerTarget } from './PdfViewerDialog'

export const DOC_TYPE_LABELS: Record<string, string> = {
  GST_CERTIFICATE: 'GST Certificate',
  REGISTRATION_CERTIFICATE: 'Company Registration Certificate',
  PAN_CARD: 'PAN Card Copy',
  MCA_DOC: 'MCA Documents',
  AOA_DOC: 'AOA Documents',
  OTHER: 'Other document',
}

export const VERIFICATION_CHIP: Record<string, { label: string; bg: string; fg: string }> = {
  APPROVED: { label: 'Approved', bg: '#D1FAE5', fg: '#065F46' },
  PENDING: { label: 'Under review', bg: '#FEF3C7', fg: '#92400E' },
  REJECTED: { label: 'Rejected', bg: '#FEE2E2', fg: '#991B1B' },
  NOT_SUBMITTED: { label: 'Not submitted', bg: '#F3F4F6', fg: '#6B7280' },
}

export interface ReviewDocument {
  id: string
  docType: string
  fileName: string
  fileType: string
  fileSize: number
  status: string
  rejectionNote?: string | null
  createdAt: string
}

export interface ReviewCompany {
  id: string
  companyName: string
  verificationStatus?: string | null
  verificationNote?: string | null
  verificationSubmittedAt?: string | null
  isVerified?: boolean
  documents?: ReviewDocument[]
}

export function VerificationChip({ status }: { status?: string | null }) {
  const cfg = VERIFICATION_CHIP[status || 'NOT_SUBMITTED'] || VERIFICATION_CHIP.NOT_SUBMITTED
  return (
    <Badge className="border-0 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: cfg.bg, color: cfg.fg }}>
      {cfg.label}
    </Badge>
  )
}

export function CompanyDocReviewDialog({
  company, onClose, onSaved,
}: {
  company: ReviewCompany
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [docs, setDocs] = useState<ReviewDocument[]>(company.documents || [])
  const [action, setAction] = useState<'approve' | 'reject' | null>(null)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [viewer, setViewer] = useState<PdfViewerTarget | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)

  const status = company.verificationStatus || (company.isVerified ? 'APPROVED' : 'NOT_SUBMITTED')

  const viewDoc = async (doc: ReviewDocument) => {
    setOpeningId(doc.id)
    try {
      await requestFileViewUrl(`/api/corporate/verification/docs/${doc.id}/file`)
      setViewer({ fileRoute: `/api/corporate/verification/docs/${doc.id}/file`, title: doc.fileName })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not open the document')
    } finally {
      setOpeningId(null)
    }
  }

  const decide = async (decision: 'approve' | 'reject') => {
    if (decision === 'reject' && !note.trim()) { setError('A rejection reason is required'); return }
    setSaving(true)
    setError('')
    try {
      const data = await apiJson<{ message: string }>('/api/admin/companies', {
        method: 'PUT',
        body: JSON.stringify({
          companyId: company.id,
          action: decision,
          ...(decision === 'reject' ? { reason: note.trim() } : { notes: note.trim() }),
        }),
      })
      onSaved(data.message || (decision === 'approve' ? 'Company approved' : 'Company rejected'))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the decision')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-[#0E0E23]">Verification review — {plainText(company.companyName)}</DialogTitle>
            <DialogDescription>
              Open each document, then approve or reject the company. Rejected companies can re-upload and are reviewed again.
            </DialogDescription>
          </DialogHeader>
          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

          <div className="rounded-lg border px-3 py-2 text-xs" style={{ borderColor: '#E4E7F0' }}>
            <span className="mr-2 font-semibold" style={{ color: '#0E0E23' }}>Status:</span>
            <VerificationChip status={status} />
            {company.verificationSubmittedAt && (
              <span className="ml-2" style={{ color: '#7F839A' }}>
                submitted {new Date(company.verificationSubmittedAt).toLocaleString()}
              </span>
            )}
          </div>

          {(docs.length === 0) ? (
            <p className="rounded-lg border p-3 text-sm" style={{ borderColor: '#E4E7F0', color: '#7F839A' }}>
              No documents uploaded yet — the company has not submitted its verification.
            </p>
          ) : (
            <div className="space-y-1.5">
              {docs.map((doc) => (
                <div key={doc.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: '#E4E7F0' }}>
                  <FileText className="h-4 w-4 shrink-0" style={{ color: '#4d7cff' }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium" style={{ color: '#0E0E23' }}>{DOC_TYPE_LABELS[doc.docType] || doc.docType}</p>
                    <p className="truncate text-xs" style={{ color: '#7F839A' }}>
                      {doc.fileName} · {formatFileSize(doc.fileSize)} · {new Date(doc.createdAt).toLocaleDateString()}
                      {doc.status === 'REJECTED' && doc.rejectionNote ? ` · ${doc.rejectionNote}` : ''}
                    </p>
                  </div>
                  {doc.status === 'APPROVED' && <Badge className="border-0 bg-emerald-50 text-emerald-700">Approved</Badge>}
                  {doc.status === 'REJECTED' && <Badge className="border-0 bg-red-50 text-red-600">Rejected</Badge>}
                  {doc.status === 'PENDING' && <Badge className="border-0 bg-amber-50 text-amber-700">Pending</Badge>}
                  <Button size="sm" variant="outline" className="h-7 shrink-0 border-[#E4E7F0] text-xs" onClick={() => viewDoc(doc)} disabled={openingId === doc.id}>
                    {openingId === doc.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />} View
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">
              {action === 'reject' ? 'Rejection reason *' : 'Admin note (optional)'}
            </Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-h-[70px] text-sm"
              placeholder={action === 'reject' ? 'Why the documents were not accepted…' : 'Optional note stored with the decision…'}
            />
          </div>

          <DialogFooter>
            {action && (
              <Button variant="outline" onClick={() => { setAction(null); setNote(''); setError('') }}>Cancel</Button>
            )}
            {!action ? (
              <>
                <Button variant="outline" onClick={onClose}>Close</Button>
                <Button variant="outline" onClick={() => setAction('reject')} className="border-red-300 text-red-700 hover:bg-red-50">
                  <XCircle className="h-4 w-4" /> Reject
                </Button>
                <Button onClick={() => setAction('approve')} className="bg-[#0a7d43] hover:bg-[#0a7d43]/90 text-white">
                  <CheckCircle2 className="h-4 w-4" /> Approve
                </Button>
              </>
            ) : (
              <Button
                onClick={() => decide(action)}
                disabled={saving}
                className={action === 'approve' ? 'bg-[#0a7d43] hover:bg-[#0a7d43]/90 text-white' : 'bg-[#B42318] hover:bg-[#B42318]/90 text-white'}
              >
                {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : action === 'approve' ? <CheckCircle2 className="h-4 w-4 mr-2" /> : <XCircle className="h-4 w-4 mr-2" />}
                {action === 'approve' ? 'Confirm approval' : 'Confirm rejection'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PdfViewerDialog target={viewer} onClose={() => setViewer(null)} />
    </>
  )
}
