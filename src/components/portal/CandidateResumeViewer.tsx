'use client'

/**
 * CandidateResumeViewer — resume popup for candidate cards.
 *
 * Opens a stored resume (/api/resumes/{id}/file via a short-lived view URL)
 * inside a dialog:
 *   .pdf            → inline PDF viewer (iframe)
 *   .doc / .docx    → converted to HTML in the browser with mammoth and shown
 *                     as a document preview (the file never leaves the user's
 *                     session except as the fetch of its own signed URL)
 * Any other type falls back to the PDF-style iframe.
 */

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2, FileText, X } from 'lucide-react'
import { requestFileViewUrl } from '@/lib/file-view-client'

export interface ResumeViewerTarget {
  resumeId: string
  fileName?: string | null
  fileType?: string | null
  title?: string
}

function isWordFile(target: ResumeViewerTarget): boolean {
  const name = (target.fileName || '').toLowerCase()
  const type = (target.fileType || '').toLowerCase()
  return name.endsWith('.doc') || name.endsWith('.docx') || type.includes('word') || type.includes('officedocument')
}

export function CandidateResumeViewer({ target, onClose }: { target: ResumeViewerTarget | null; onClose: () => void }) {
  const [viewUrl, setViewUrl] = useState<string | null>(null)
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const word = target ? isWordFile(target) : false

  useEffect(() => {
    setViewUrl(null)
    setHtml(null)
    setError(null)
    if (!target) return
    let cancelled = false
    setLoading(true)
    requestFileViewUrl(`/api/resumes/${target.resumeId}/file`)
      .then(async (url) => {
        if (cancelled) return
        if (!word) {
          setViewUrl(url)
          return
        }
        // Word document: pull the file and convert it to simple HTML.
        const res = await fetch(url)
        if (!res.ok) throw new Error('Could not download the document')
        const arrayBuffer = await res.arrayBuffer()
        const mammoth = (await import('mammoth')).default
        const result = await mammoth.convertToHtml({ arrayBuffer })
        setHtml(result.value || '<p style="color:#7F839A">The document appears to be empty.</p>')
      })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not open the resume') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [target, word])

  return (
    <Dialog open={!!target} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-4xl p-0 overflow-hidden max-h-[90vh] flex flex-col">
        <DialogHeader className="px-5 py-3 border-b border-[#E4E7F0] flex-row items-center justify-between space-y-0">
          <DialogTitle className="text-sm font-semibold text-[#0E0E23] flex items-center gap-2 truncate">
            <FileText className="h-4 w-4 text-[#4d7cff]" />
            {target?.title || target?.fileName || 'Resume preview'}
          </DialogTitle>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 hover:bg-[#EAEDF7] text-[#7F839A]">
            <X className="h-4 w-4" />
          </button>
        </DialogHeader>
        <div className="flex-1 overflow-auto bg-[#F6F9FB] min-h-[420px]">
          {loading && (
            <div className="h-full flex items-center justify-center gap-2 py-20 text-sm text-[#7F839A]">
              <Loader2 className="h-4 w-4 animate-spin" /> Opening the resume…
            </div>
          )}
          {!loading && error && (
            <p className="py-16 text-center text-sm text-[#B42318]">{error}</p>
          )}
          {!loading && !error && viewUrl && (
            <iframe src={viewUrl} title="Resume" className="w-full h-[70vh] border-0 bg-white" />
          )}
          {!loading && !error && html && (
            <div
              className="resume-doc-preview bg-white mx-auto my-6 max-w-3xl px-8 py-8 rounded-lg shadow-sm [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-[#0E0E23] [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-[#0E0E23] [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-[#0E0E23] [&_p]:text-sm [&_p]:text-[#374151] [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-6 [&_li]:text-sm [&_li]:text-[#374151] [&_table]:w-full [&_td]:border [&_td]:border-[#E4E7F0] [&_td]:px-2 [&_td]:py-1 [&_td]:text-sm"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
