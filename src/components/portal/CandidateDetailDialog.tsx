'use client'

/**
 * Admin candidate detail — the profile a candidate card opens.
 *
 * Fetches the full record from /api/users/{id} at open time (fresh from the
 * database, not the stale list row) and renders it with the shared profile
 * layout (identity card, basic information, Experience / Education /
 * Certification tabs from the latest parsed resume). Below that: the
 * application history and the resumes, viewable in the in-app PDF viewer.
 * The admin can also upload a resume on the candidate's behalf.
 *
 * Every text field passes through plainText() — parsed resumes and imported
 * rows often carry HTML fragments or entities.
 */

import { useEffect, useRef, useState } from 'react'
import { FileText, Loader2, Pencil, RefreshCw, Upload, X } from 'lucide-react'
import { apiFetch } from '@/lib/api-client'
import { plainText } from '@/lib/text'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { CandidateDetailContent, type CandidateDetailData, type CandidateResumeSectionEntry } from './CandidateDetailContent'
import { PdfViewerDialog, type PdfViewerTarget } from './PdfViewerDialog'

interface DetailApplication {
  id: string
  status: string
  appliedDate: string
  aiMatchScore?: number | null
  job: { id: string; title: string; location?: string | null; jobType: string; corporate: { companyName: string } }
}

interface AdminResumeRow {
  id: string
  title: string
  updatedAt: string
  template: string
  education?: string | null
  experience?: string | null
  certifications?: string | null
  summary?: string | null
  pdfUrl?: string | null
  fileName?: string | null
  fileType?: string | null
  uploadSource?: boolean
}

function parseSections(raw?: string | null): CandidateResumeSectionEntry[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as CandidateResumeSectionEntry[]) : []
  } catch {
    return []
  }
}

const APPLICATION_STATUS_STYLES: Record<string, string> = {
  APPLIED: 'bg-blue-50 text-blue-700 border-blue-200',
  SCREENING: 'bg-sky-50 text-sky-700 border-sky-200',
  SHORTLISTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  INTERVIEW_SCHEDULED: 'bg-violet-50 text-violet-700 border-violet-200',
  INTERVIEWED: 'bg-violet-50 text-violet-700 border-violet-200',
  OFFERED: 'bg-teal-50 text-teal-700 border-teal-200',
  HIRED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-600 border-red-200',
  WITHDRAWN: 'bg-slate-100 text-slate-500 border-slate-200',
}

const prettyDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''

export interface CandidateDetailDialogProps {
  /** The candidate's user id — when null the dialog is closed. */
  userId: string | null
  onClose: () => void
  /** Opens the existing edit-user dialog with the fresh record. */
  onEditUser?: (user: Record<string, unknown>) => void
}

interface AdminDetail extends CandidateDetailData {
  applications?: DetailApplication[]
  adminResumes?: AdminResumeRow[]
  counts?: { applications: number; resumes: number }
  role?: string
  isActive?: boolean
}

export function CandidateDetailDialog({ userId, onClose, onEditUser }: CandidateDetailDialogProps) {
  const [detail, setDetail] = useState<AdminDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [viewer, setViewer] = useState<PdfViewerTarget | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const load = async () => {
    if (!userId) return
    setLoading(true)
    setError(null)
    try {
      const res = await apiFetch(`/api/users/${userId}`)
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not load the candidate')
      const user = data.user
      const profile = user.jobSeekerProfile
      const resumes: AdminResumeRow[] = user.resumes || []
      const latestResume = resumes[0]
      setDetail({
        id: user.id,
        name: plainText(user.name),
        email: plainText(user.email),
        phone: user.phone,
        location: user.location,
        bio: user.bio,
        headline: profile?.headline,
        currentRole: profile?.currentRole,
        currentCompany: profile?.currentCompany,
        education: profile?.education,
        expectedSalary: profile?.expectedSalary,
        jobType: profile?.jobType,
        availability: profile?.availability,
        linkedInUrl: profile?.linkedInUrl,
        portfolioUrl: profile?.portfolioUrl,
        githubUrl: profile?.githubUrl,
        skills: profile?.skills,
        experienceYears: profile?.experienceYears || 0,
        aiSkillScore: profile?.aiSkillScore,
        profileComplete: profile?.profileComplete,
        emailVerified: user.emailVerified,
        memberSince: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        resume: latestResume ? {
          id: latestResume.id,
          title: latestResume.title,
          summary: latestResume.summary,
          education: parseSections(latestResume.education),
          experience: parseSections(latestResume.experience),
          certifications: parseSections(latestResume.certifications) as unknown as string[],
          fileName: latestResume.fileName,
          fileType: latestResume.fileType,
          updatedAt: latestResume.updatedAt,
        } : null,
        applications: user.applications || [],
        adminResumes: resumes,
        counts: user._count,
        role: user.role,
        isActive: user.isActive,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the candidate')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setDetail(null)
    setError(null)
    if (userId) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const uploadResume = async (file: File) => {
    if (!detail) return
    setUploading(true)
    setError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      form.append('userId', detail.id)
      const res = await apiFetch('/api/resumes/upload', { method: 'POST', body: form })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'The upload failed')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The upload failed')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const buildEditableUser = () => ({
    id: detail!.id,
    name: detail!.name,
    email: detail!.email,
    role: detail!.role || 'JOB_SEEKER',
    status: detail!.isActive ? 'active' : 'inactive',
    lastLogin: detail!.lastLoginAt || '-',
    createdAt: detail!.memberSince,
    phone: plainText(detail!.phone),
    location: plainText(detail!.location),
    skills: plainText(detail!.skills),
    headline: plainText(detail!.headline),
    experienceYears: detail!.experienceYears || 0,
    education: plainText(detail!.education),
  })

  return (
    <>
      <Dialog open={!!userId} onOpenChange={(open) => { if (!open) onClose() }}>
        <DialogContent className="max-w-3xl p-0">
          <DialogHeader className="border-b px-6 pb-3 pt-4" style={{ borderColor: '#E4E7F0' }}>
            <div className="flex items-center justify-between pr-6">
              <DialogTitle className="truncate text-base font-semibold" style={{ color: '#0E0E23' }}>Candidate Profile</DialogTitle>
              <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 hover:bg-[#EAEDF7]" style={{ color: '#7F839A' }}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </DialogHeader>

          <ScrollArea className="max-h-[66vh] px-6 py-4">
            {loading && (
              <div className="flex items-center justify-center gap-2 py-14 text-sm" style={{ color: '#7F839A' }}>
                <Loader2 className="h-5 w-5 animate-spin" /> Loading the candidate…
              </div>
            )}
            {!loading && error && (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <p className="text-sm text-[#B42318]">{error}</p>
                <Button variant="outline" size="sm" onClick={load}><RefreshCw className="mr-1 h-4 w-4" /> Try again</Button>
              </div>
            )}
            {!loading && detail && (
              <div className="space-y-4">
                <CandidateDetailContent candidate={detail} />

                {/* Applications */}
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide" style={{ color: '#7F839A' }}>
                    Applications
                    <span className="rounded-full bg-[#EAEDF7] px-1.5 text-[10px] font-bold" style={{ color: '#0E0E23' }}>{detail.counts?.applications ?? detail.applications?.length ?? 0}</span>
                  </p>
                  {(detail.applications?.length ?? 0) === 0 ? (
                    <p className="rounded-xl border p-3 text-sm" style={{ borderColor: '#E4E7F0', color: '#7F839A' }}>No job applications yet.</p>
                  ) : (
                    <div className="overflow-hidden rounded-xl border" style={{ borderColor: '#E4E7F0' }}>
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-[#F6F9FB] text-[10px] uppercase tracking-wide" style={{ color: '#7F839A' }}>
                            <th className="px-3 py-2 text-left font-semibold">Role</th>
                            <th className="px-3 py-2 text-left font-semibold">Status</th>
                            <th className="px-3 py-2 text-right font-semibold">Applied</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detail.applications!.map((application) => (
                            <tr key={application.id} className="border-t hover:bg-[#F6F9FB]" style={{ borderColor: '#E4E7F0' }}>
                              <td className="max-w-0 px-3 py-2.5">
                                <p className="truncate font-medium" style={{ color: '#0E0E23' }}>{plainText(application.job.title)}</p>
                                <p className="truncate text-xs" style={{ color: '#7F839A' }}>
                                  {plainText(application.job.corporate?.companyName) || '—'}
                                  {application.aiMatchScore != null ? ` · ${Math.round(application.aiMatchScore)}% match` : ''}
                                </p>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5">
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${APPLICATION_STATUS_STYLES[application.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                  {application.status.replace(/_/g, ' ').toLowerCase()}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs" style={{ color: '#7F839A' }}>
                                {prettyDate(application.appliedDate)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Resumes */}
                <div>
                  <p className="mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-wide" style={{ color: '#7F839A' }}>
                    <span className="flex items-center gap-1.5">
                      Resumes
                      <span className="rounded-full bg-[#EAEDF7] px-1.5 text-[10px] font-bold" style={{ color: '#0E0E23' }}>{detail.counts?.resumes ?? detail.adminResumes?.length ?? 0}</span>
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold normal-case" style={{ color: '#4d7cff' }}>
                      {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      {uploading ? 'Uploading…' : 'Upload resume (PDF)'}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".pdf,.docx,.doc,.txt"
                        className="hidden"
                        disabled={uploading}
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadResume(f) }}
                      />
                    </label>
                  </p>
                  {(detail.adminResumes?.length ?? 0) === 0 ? (
                    <p className="rounded-xl border p-3 text-sm" style={{ borderColor: '#E4E7F0', color: '#7F839A' }}>No resumes uploaded yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detail.adminResumes!.map((resume) => (
                        <div key={resume.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: '#E4E7F0' }}>
                          <FileText className="h-4 w-4 shrink-0" style={{ color: '#4d7cff' }} />
                          <span className="min-w-0 flex-1 truncate font-medium" style={{ color: '#0E0E23' }}>{plainText(resume.title)}</span>
                          <span className="hidden shrink-0 text-xs sm:inline" style={{ color: '#7F839A' }}>updated {prettyDate(resume.updatedAt)}</span>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 border-[#E4E7F0] text-xs"
                            onClick={() => setViewer({ fileRoute: `/api/resumes/${resume.id}/file`, title: plainText(resume.title) || 'Resume' })}
                          >
                            View
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="border-t px-6 py-3" style={{ borderColor: '#E4E7F0' }}>
            <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
            {detail && (
              <Button
                size="sm"
                className="text-white"
                style={{ backgroundColor: '#4d7cff' }}
                onClick={() => { onEditUser?.(buildEditableUser()); onClose() }}
              >
                <Pencil className="h-4 w-4" /> Edit user
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <PdfViewerDialog target={viewer} onClose={() => setViewer(null)} />
    </>
  )
}
