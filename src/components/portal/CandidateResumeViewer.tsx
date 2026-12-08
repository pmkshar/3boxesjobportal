'use client'

/**
 * CandidateResumeViewer — resume popup for candidate cards.
 *
 * Two preview modes:
 *   file   — a stored resume (/api/resumes/{id}/file via a short-lived view
 *            URL): PDFs render inline; .doc/.docx are converted to HTML in
 *            the browser with mammoth.
 *   parsed — resumes created with the builder (or stored before file uploads
 *            existed) have no original file; when the caller has no
 *            file-backed resume to show, the structured parsed content is
 *            rendered as a clean document instead of an error.
 */

import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Loader2, FileText, Info, X } from 'lucide-react'
import { requestFileViewUrl } from '@/lib/file-view-client'

export interface ResumeViewerTarget {
  resumeId?: string
  fileName?: string | null
  fileType?: string | null
  title?: string
  /** Structured parsed content, used when no original file exists. */
  parsed?: ResumeParsed | null
}

export interface ResumeParsed {
  summary?: string | null
  skills?: string | string[] | null
  education?: unknown[] | string | null
  experience?: unknown[] | string | null
  certifications?: unknown[] | string | null
}

function isWordFile(target: ResumeViewerTarget): boolean {
  const name = (target.fileName || '').toLowerCase()
  const type = (target.fileType || '').toLowerCase()
  return name.endsWith('.doc') || name.endsWith('.docx') || type.includes('word') || type.includes('officedocument')
}

function parseSections(raw: unknown): Record<string, string>[] {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.filter((x) => x && typeof x === 'object') as Record<string, string>[]
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x === 'object') : []
    } catch { return [] }
  }
  return []
}

function sectionLine(item: Record<string, string>, keys: string[]): string {
  return keys.map((k) => item[k]).filter(Boolean).join(' · ')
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
    if (!target?.resumeId) return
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

  // Parsed-document fallback content.
  const parsed = target?.parsed
  const education = parseSections(parsed?.education)
  const experience = parseSections(parsed?.experience)
  const certifications = parseSections(parsed?.certifications)
  const skills = Array.isArray(parsed?.skills)
    ? parsed?.skills as string[]
    : typeof parsed?.skills === 'string' && parsed?.skills.trim()
      ? parsed?.skills.split(',').map((s) => s.trim()).filter(Boolean)
      : []
  const hasParsed = !!(parsed && (parsed.summary || education.length || experience.length || certifications.length || skills.length))
  const showParsed = !loading && !viewUrl && !html && hasParsed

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
          {!loading && error && !showParsed && (
            <p className="py-16 text-center text-sm text-[#B42318] px-6">{error}</p>
          )}
          {!loading && viewUrl && (
            <iframe src={viewUrl} title="Resume" className="w-full h-[70vh] border-0 bg-white" />
          )}
          {!loading && html && (
            <div
              className="resume-doc-preview bg-white mx-auto my-6 max-w-3xl px-8 py-8 rounded-lg shadow-sm [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-[#0E0E23] [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-[#0E0E23] [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-[#0E0E23] [&_p]:text-sm [&_p]:text-[#374151] [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-6 [&_li]:text-sm [&_li]:text-[#374151] [&_table]:w-full [&_td]:border [&_td]:border-[#E4E7F0] [&_td]:px-2 [&_td]:py-1 [&_td]:text-sm"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
          {showParsed && (
            <div className="bg-white mx-auto my-6 max-w-3xl px-8 py-8 rounded-lg shadow-sm">
              <div className="flex items-start gap-2 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 mb-6">
                <Info className="h-4 w-4 text-[#B45309] mt-0.5 shrink-0" />
                <p className="text-xs text-[#B45309]">
                  This resume was created in the builder, so there is no uploaded file to preview — here is the structured resume content instead.
                </p>
              </div>
              {parsed?.summary && (
                <section className="mb-6">
                  <h3 className="text-sm font-bold text-[#0E0E23] uppercase tracking-wide mb-2">Summary</h3>
                  <p className="text-sm text-[#374151] leading-relaxed whitespace-pre-wrap">{parsed.summary}</p>
                </section>
              )}
              {experience.length > 0 && (
                <section className="mb-6">
                  <h3 className="text-sm font-bold text-[#0E0E23] uppercase tracking-wide mb-2">Experience</h3>
                  <div className="space-y-3">
                    {experience.map((item, i) => (
                      <div key={i} className="border-l-2 border-[#E4E7F0] pl-3">
                        <p className="text-sm font-semibold text-[#0E0E23]">{item.role || item.title || item.position || 'Role'}</p>
                        <p className="text-xs text-[#7F839A]">
                          {sectionLine(item, ['company', 'employer', 'organization'])}
                          {item.startDate || item.endDate ? ` · ${[item.startDate, item.endDate].filter(Boolean).join(' – ')}` : ''}
                        </p>
                        {item.description && <p className="text-sm text-[#374151] mt-1 leading-relaxed">{item.description}</p>}
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {education.length > 0 && (
                <section className="mb-6">
                  <h3 className="text-sm font-bold text-[#0E0E23] uppercase tracking-wide mb-2">Education</h3>
                  <div className="space-y-2">
                    {education.map((item, i) => (
                      <div key={i}>
                        <p className="text-sm font-semibold text-[#0E0E23]">{item.degree || item.field || item.school || 'Education'}</p>
                        <p className="text-xs text-[#7F839A]">
                          {sectionLine(item, ['school', 'institution', 'field'])}
                          {item.startDate || item.endDate ? ` · ${[item.startDate, item.endDate].filter(Boolean).join(' – ')}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {certifications.length > 0 && (
                <section className="mb-6">
                  <h3 className="text-sm font-bold text-[#0E0E23] uppercase tracking-wide mb-2">Certifications</h3>
                  <div className="space-y-2">
                    {certifications.map((item, i) => (
                      <p key={i} className="text-sm text-[#374151]">
                        {item.name || item.title || 'Certification'}
                        {item.issuer || item.organization ? <span className="text-xs text-[#7F839A]"> — {item.issuer || item.organization}</span> : null}
                      </p>
                    ))}
                  </div>
                </section>
              )}
              {skills.length > 0 && (
                <section>
                  <h3 className="text-sm font-bold text-[#0E0E23] uppercase tracking-wide mb-2">Skills</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((s, i) => <Badge key={i} className="text-xs bg-[#EEF2FF] text-[#4d7cff] border-0 font-medium">{s}</Badge>)}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
