'use client'

/**
 * Admin candidate detail — the profile a candidate card opens.
 *
 * Fetches the full record from /api/users/{id} at open time (fresh from the database,
 * not the stale list row). Every text field passes through plainText() because parsed
 * resumes and imported rows often carry HTML fragments or entities.
 */

import { useEffect, useState } from 'react'
import {
  Briefcase, CalendarDays, CheckCircle2, Clock, ExternalLink, FileText,
  Github, Loader2, Mail, MapPin, Pencil, Phone, RefreshCw, X,
} from 'lucide-react'
import { apiFetch } from '@/lib/api-client'
import { plainText } from '@/lib/text'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'

interface DetailApplication {
  id: string
  status: string
  appliedDate: string
  aiMatchScore?: number | null
  job: { id: string; title: string; location?: string | null; jobType: string; corporate: { companyName: string } }
}

interface DetailResume {
  id: string
  title: string
  updatedAt: string
  template: string
}

interface CandidateDetail {
  id: string
  name: string
  email: string
  role: string
  phone?: string | null
  location?: string | null
  isActive: boolean
  emailVerified: boolean
  createdAt: string
  lastLoginAt?: string | null
  mustChangePassword: boolean
  jobSeekerProfile?: {
    headline?: string | null
    currentRole?: string | null
    currentCompany?: string | null
    education?: string | null
    expectedSalary?: string | null
    jobType?: string | null
    availability?: string | null
    linkedInUrl?: string | null
    portfolioUrl?: string | null
    githubUrl?: string | null
    skills?: string | null
    experienceYears: number
    aiSkillScore: number
    profileComplete: number
  } | null
  corporateProfile?: { companyName: string } | null
  applications: DetailApplication[]
  resumes: DetailResume[]
  _count: { applications: number; savedJobs: number; resumes: number }
}

/** Application status → badge colours, readable at a glance. */
const APPLICATION_STATUS_STYLES: Record<string, string> = {
  APPLIED: 'bg-blue-50 text-blue-700 border-blue-200',
  SHORTLISTED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  INTERVIEWED: 'bg-violet-50 text-violet-700 border-violet-200',
  OFFERED: 'bg-teal-50 text-teal-700 border-teal-200',
  HIRED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-red-50 text-red-600 border-red-200',
  WITHDRAWN: 'bg-slate-100 text-slate-500 border-slate-200',
}

const ACCENT = '#3c65f5'
const DARK = '#05264e'
const MUTED = '#66789C'
const BORDER = '#E4E8EC'

function Field({ label, value }: { label: string; value?: string | null }) {
  const text = plainText(value)
  if (!text) return null
  return (
    <div className="min-w-0 rounded-lg border bg-white px-3 py-2" style={{ borderColor: BORDER }}>
      <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: MUTED }}>{label}</p>
      <p className="mt-0.5 truncate text-sm font-medium" style={{ color: DARK }} title={text}>{text}</p>
    </div>
  )
}

function Meter({ label, percent }: { label: string; percent: number }) {
  const safe = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <div className="flex-1">
      <div className="flex items-center justify-between text-xs">
        <span style={{ color: MUTED }}>{label}</span>
        <span className="font-bold" style={{ color: DARK }}>{safe}%</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full" style={{ background: '#F0F2F5' }}>
        <div className="h-1.5 rounded-full transition-all" style={{ width: `${safe}%`, backgroundColor: ACCENT }} />
      </div>
    </div>
  )
}

function LinkChip({ href, icon: Icon, label }: { href: string; icon: typeof Mail; label: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium hover:bg-[#F5F7FC]"
      style={{ borderColor: BORDER, color: ACCENT }}>
      <Icon className="h-3 w-3 shrink-0" />
      <span className="truncate">{label}</span>
      <ExternalLink className="h-3 w-3 shrink-0 opacity-50" />
    </a>
  )
}

function SectionTitle({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide" style={{ color: MUTED }}>
      {children}{count != null && <span className="rounded-full bg-[#F0F2F5] px-1.5 text-[10px] font-bold" style={{ color: DARK }}>{count}</span>}
    </p>
  )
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

export function CandidateDetailDialog({ userId, onClose, onEditUser }: CandidateDetailDialogProps) {
  const [detail, setDetail] = useState<CandidateDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    if (!userId) return
    setLoading(true)
    setError(null)
    try {
      const res = await apiFetch(`/api/users/${userId}`)
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || 'Could not load the candidate')
      setDetail(data.user)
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

  const profile = detail?.jobSeekerProfile
  const name = plainText(detail?.name)
  const headline = plainText(profile?.headline) || plainText(profile?.currentRole)
  const email = plainText(detail?.email)
  const phone = plainText(detail?.phone)
  const location = plainText(detail?.location)
  const skills = (profile?.skills || '').split(',').map((s) => plainText(s)).filter(Boolean)
  const experience = profile?.experienceYears || 0

  const buildEditableUser = () => ({
    id: detail!.id,
    name,
    email,
    role: detail!.role,
    status: detail!.isActive ? 'active' : 'inactive',
    lastLogin: detail!.lastLoginAt || '-',
    createdAt: detail!.createdAt,
    phone,
    location,
    skills: plainText(profile?.skills),
    headline: plainText(profile?.headline),
    experienceYears: experience,
    education: plainText(profile?.education),
  })

  const hostName = (url: string) => plainText(url).replace(/^https?:\/\//, '').replace(/\/.*$/, '').slice(0, 34)

  return (
    <Dialog open={!!userId} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-2xl p-0">
        {/* Header */}
        <DialogHeader className="border-b px-6 pb-4 pt-5" style={{ borderColor: BORDER }}>
          <div className="flex items-center gap-4 pr-8">
            <Avatar className="h-12 w-12">
              <AvatarFallback className="text-base font-semibold" style={{ backgroundColor: '#3c65f515', color: DARK }}>
                {(name || '?').split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <DialogTitle className="truncate text-lg font-semibold" style={{ color: DARK }}>{name || 'Candidate'}</DialogTitle>
              <p className="truncate text-sm" style={{ color: MUTED }}>{headline || email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {detail && (
                  <>
                    <Badge variant="outline" className="h-5 text-[10px]" style={{ color: DARK }}>{detail.role.replace(/_/g, ' ')}</Badge>
                    <Badge className={`h-5 border-0 text-[10px] ${detail.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                      {detail.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                    {detail.emailVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> verified
                      </span>
                    )}
                    {detail.mustChangePassword && (
                      <Badge variant="outline" className="h-5 text-[10px] text-amber-700">password reset pending</Badge>
                    )}
                  </>
                )}
              </div>
            </div>
            <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 hover:bg-[#F0F2F5]" style={{ color: MUTED }}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </DialogHeader>

        <ScrollArea className="max-h-[62vh] px-6 py-4">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-14 text-sm" style={{ color: MUTED }}>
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
            <div className="space-y-5">
              {/* Meters */}
              {profile && (
                <div className="flex flex-col gap-4 rounded-xl border p-3 sm:flex-row sm:items-center" style={{ borderColor: BORDER }}>
                  <Meter label="Profile completeness" percent={profile.profileComplete} />
                  <Meter label="AI skill score" percent={profile.aiSkillScore} />
                </div>
              )}

              {/* Contact & links */}
              <div>
                <SectionTitle>Contact &amp; links</SectionTitle>
                <div className="flex flex-wrap gap-2">
                  <LinkChip href={`mailto:${email}`} icon={Mail} label={email} />
                  {phone && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: BORDER, color: DARK }}>
                      <Phone className="h-3 w-3" style={{ color: MUTED }} /> {phone}
                    </span>
                  )}
                  {location && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: BORDER, color: DARK }}>
                      <MapPin className="h-3 w-3" style={{ color: MUTED }} /> {location}
                    </span>
                  )}
                  {plainText(profile?.linkedInUrl) && <LinkChip href={plainText(profile!.linkedInUrl)} icon={ExternalLink} label={`LinkedIn · ${hostName(profile!.linkedInUrl!)}`} />}
                  {plainText(profile?.portfolioUrl) && <LinkChip href={plainText(profile!.portfolioUrl)} icon={ExternalLink} label={`Portfolio · ${hostName(profile!.portfolioUrl!)}`} />}
                  {plainText(profile?.githubUrl) && <LinkChip href={plainText(profile!.githubUrl)} icon={Github} label={`GitHub · ${hostName(profile!.githubUrl!)}`} />}
                </div>
              </div>

              {/* Profile facts */}
              <div>
                <SectionTitle>Profile</SectionTitle>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Field label="Experience" value={`${experience} year${experience === 1 ? '' : 's'}`} />
                  <Field label="Education" value={profile?.education} />
                  <Field label="Current role" value={profile?.currentRole} />
                  <Field label="Current company" value={profile?.currentCompany} />
                  <Field label="Expected salary" value={profile?.expectedSalary} />
                  <Field label="Looking for" value={profile?.jobType} />
                  <Field label="Availability" value={profile?.availability} />
                  <Field label="Member since" value={prettyDate(detail.createdAt)} />
                  <Field label="Last login" value={detail.lastLoginAt ? new Date(detail.lastLoginAt).toLocaleString() : 'Never signed in'} />
                </div>
              </div>

              {/* Skills */}
              {skills.length > 0 && (
                <div>
                  <SectionTitle count={skills.length}>Skills</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((skill, i) => (
                      <Badge key={i} variant="outline" className="h-6 bg-[#F0F2F5] font-medium" style={{ color: DARK, borderColor: 'transparent' }}>{skill}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Applications */}
              <div>
                <SectionTitle count={detail._count.applications}>Applications</SectionTitle>
                {detail.applications.length === 0 ? (
                  <p className="rounded-xl border p-3 text-sm" style={{ borderColor: BORDER, color: MUTED }}>No job applications yet.</p>
                ) : (
                  <div className="overflow-hidden rounded-xl border" style={{ borderColor: BORDER }}>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-[#F9FAFB] text-[10px] uppercase tracking-wide" style={{ color: MUTED }}>
                          <th className="px-3 py-2 text-left font-semibold">Role</th>
                          <th className="px-3 py-2 text-left font-semibold">Status</th>
                          <th className="px-3 py-2 text-right font-semibold">Applied</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.applications.map((application) => (
                          <tr key={application.id} className="divide-x border-t hover:bg-[#F9FAFB]" style={{ borderColor: BORDER }}>
                            <td className="max-w-0 px-3 py-2.5">
                              <p className="truncate font-medium" style={{ color: DARK }}>{plainText(application.job.title)}</p>
                              <p className="truncate text-xs" style={{ color: MUTED }}>
                                {plainText(application.job.corporate?.companyName) || '—'}
                                {plainText(application.job.location) ? ` · ${plainText(application.job.location)}` : ''}
                                {application.aiMatchScore != null ? ` · ${Math.round(application.aiMatchScore)}% match` : ''}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${APPLICATION_STATUS_STYLES[application.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                {application.status.replace(/_/g, ' ').toLowerCase()}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs" style={{ color: MUTED }}>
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
                <SectionTitle count={detail._count.resumes}>Resumes</SectionTitle>
                {detail.resumes.length === 0 ? (
                  <p className="rounded-xl border p-3 text-sm" style={{ borderColor: BORDER, color: MUTED }}>No resumes uploaded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.resumes.map((resume) => (
                      <div key={resume.id} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm" style={{ borderColor: BORDER }}>
                        <FileText className="h-4 w-4 shrink-0" style={{ color: ACCENT }} />
                        <span className="min-w-0 flex-1 truncate font-medium" style={{ color: DARK }}>{plainText(resume.title)}</span>
                        <span className="shrink-0 text-xs" style={{ color: MUTED }}>{plainText(resume.template)} · updated {prettyDate(resume.updatedAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="border-t px-6 py-3" style={{ borderColor: BORDER }}>
          <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
          {detail && (
            <Button
              size="sm"
              className="text-white"
              style={{ backgroundColor: ACCENT }}
              onClick={() => { onEditUser?.(buildEditableUser()); onClose() }}
            >
              <Pencil className="h-4 w-4" /> Edit user
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
