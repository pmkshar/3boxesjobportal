'use client'

/**
 * In-app PDF/document viewer — fetches a short-lived view URL and renders the
 * file inline (browser PDF viewer) so resumes and company documents can be
 * reviewed without downloading anything.
 */

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ExternalLink, FileText, Loader2, X } from 'lucide-react'
import { requestFileViewUrl } from '@/lib/file-view-client'

export interface PdfViewerTarget {
  /** The API file route, e.g. /api/resumes/{id}/file */
  fileRoute: string
  title: string
}

export function PdfViewerDialog({ target, onClose }: { target: PdfViewerTarget | null; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    setUrl(null)
    setError(null)
    if (!target) return
    let cancelled = false
    setLoading(true)
    requestFileViewUrl(target.fileRoute)
      .then((viewUrl) => { if (!cancelled) setUrl(viewUrl) })
      .catch((e: unknown) => { if (!cancelled) setError(e instanceof Error ? e.message : 'Could not open the file') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [target])

  return (
    <Dialog open={!!target} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-3xl p-0">
        <DialogHeader className="flex flex-row items-center justify-between border-b px-5 py-3" style={{ borderColor: '#E4E7F0' }}>
          <DialogTitle className="flex items-center gap-2 truncate text-base font-semibold" style={{ color: '#0E0E23' }}>
            <FileText className="h-4 w-4 shrink-0" style={{ color: '#4d7cff' }} />
            <span className="truncate">{target?.title || 'Document'}</span>
          </DialogTitle>
          <div className="flex items-center gap-1.5">
            {url && (
              <a href={url} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium hover:bg-[#F6F9FB]"
                style={{ borderColor: '#E4E7F0', color: '#0E0E23' }}>
                Open in new tab <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button onClick={onClose} aria-label="Close" className="rounded-md p-1 hover:bg-[#EAEDF7]" style={{ color: '#7F839A' }}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </DialogHeader>
        <div className="p-4">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-16 text-sm" style={{ color: '#7F839A' }}>
              <Loader2 className="h-5 w-5 animate-spin" /> Opening the document…
            </div>
          )}
          {!loading && error && (
            <div className="py-12 text-center">
              <p className="text-sm text-[#B42318]">{error}</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={onClose}>Close</Button>
            </div>
          )}
          {!loading && !error && url && (
            <iframe src={url} title={target?.title || 'Document'} className="h-[70vh] w-full rounded-lg border" style={{ borderColor: '#E4E7F0' }} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
