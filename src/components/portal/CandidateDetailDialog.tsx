'use client'

/**
 * Admin candidate detail — the rich profile a candidate card opens.
 *
 * Fetches the full record from /api/users/{id} at open time (fresh from the database,
 * not the stale list row): job-seeker profile, contact links, skills, the last
 * applications with their job and status, and the uploaded resumes.
 */

import { useEffect, useState } from 'react'
import {
  Briefcase, Building2, CalendarDays, Clock, DollarSign, ExternalLink, FileText,
  Github, GraduationCap, Loader2, Mail, MapPin, Pencil, Phone, RefreshCw, X,
} from 'lucide-react'
import { apiFetch } from '@/lib/api-client'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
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

const shown = (value?: string | null) => (value && value.trim() ? value : null)

function Row({ icon: Icon, label, value, href }: { icon: typeof Mail; label: string; value: string; href?: string }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1 text-[11px] text-[#66789C]"><Icon className="h-3 w-3" /> {label}</p>
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-sm font-medium text-[#3c65f5] hover:underline">
          <span className="truncate">{value}</span> <ExternalLink className="h-3 w-3 shrink-0" />
        </a>
      ) : (
        <p className="truncate text-sm font-medium text-[#05264e]">{value}</p>
      )}
    </div>
  )
}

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
  const skills = (profile?.skills || '').split(',').map((s) => s.trim()).filter(Boolean)
  const headline = shown(profile?.headline) || shown(profile?.currentRole)

  const buildEditableUser = () => ({
    id: detail!.id,
    name: detail!.name,
    email: detail!.email,
    role: detail!.role,
    status: detail!.isActive ? 'active' : 'inactive',
    lastLogin: detail!.lastLoginAt || '-',
    createdAt: detail!.createdAt,
    phone: detail!.phone || '',
    location: detail!.location || '',
    skills: profile?.skills || '',
    headline: profile?.headline || '',
    experienceYears: profile?.experienceYears || 0,
    education: profile?.education || '',
  })

  return (
    <Dialog open={!!userId} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-2xl p-0">
        <DialogHeader className="border-b border-[#E4E8EC] px-6 pb-4 pt-5">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div className="flex items-center gap-4">
              <Avatar className="h-14 w-14">
                <AvatarFallback className="text-lg font-semibold" style={{ backgroundColor: '#3c65f515', color: '#05264e' }}>
                  {(detail?.name || '?').split(' ').map((n) => n[0]).slice(0, 2).join('')}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <DialogTitle className="truncate text-lg font-semibold text-[#05264e]">{detail?.name || 'Candidate'}</DialogTitle>
                <p className="truncate text-sm text-[#66789C]">{headline || detail?.email}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {detail && (
                    <>
                      <Badge variant="outline" className="h-5 text-[10px]">{detail.role.replace(/_/g, ' ')}</Badge>
                      <Badge className={`h-5 text-[10px] ${detail.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
                        {detail.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                      {detail.emailVerified && <Badge variant="outline" className="h-5 text-[10px] text-emerald-700">verified</Badge>}
                      {detail.mustChangePassword && <Badge variant="outline" className="h-5 text-[10px] text-amber-700">password reset pending</Badge>}
                    </>
                  )}
                </div>
              </div>
            </div>
            <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-[#66789C] hover:bg-[#F0F2F5]">
              <X className="h-4 w-4" />
            </button>
          </div>
        </DialogHeader>

        <ScrollArea className="max-h-[60vh] px-6 py-4">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-14 text-sm text-[#66789C]">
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
              {/* Profile completeness + skill score */}
              {profile && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#E4E8EC] p-3">
                    <div className="flex items-center justify-between text-xs text-[#66789C]">
                      <span>Profile completeness</span><span className="font-bold text-[#05264e]">{Math.round(profile.profileComplete)}%</span>
                    </div>
                    <Progress value={profile.profileComplete} className="mt-2 h-1.5" />
                  </div>
                  <div className="rounded-xl border border-[#E4E8EC] p-3">
                    <div className="flex items-center justify-between text-xs text-[#66789C]">
                      <span>AI skill score</span><span className="font-bold text-[#05264e]">{Math.round(profile.aiSkillScore)}/100</span>
                    </div>
                    <Progress value={profile.aiSkillScore} className="mt-2 h-1.5" />
                  </div>
                </div>
              )}

              {/* Contact & links */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#66789C]">Contact & links</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Row icon={Mail} label="E-mail" value={detail.email} href={`mailto:${detail.email}`} />
                  {shown(detail.phone) && <Row icon={Phone} label="Phone" value={detail.phone!} />}
                  {shown(detail.location) && <Row icon={MapPin} label="Location" value={detail.location!} />}
                  {shown(profile?.linkedInUrl) && <Row icon={ExternalLink} label="LinkedIn" value={profile!.linkedInUrl!.replace(/^https?:\/\//, '').slice(0, 34)} href={profile!.linkedInUrl!} />}
                  {shown(profile?.portfolioUrl) && <Row icon={ExternalLink} label="Portfolio" value={profile!.portfolioUrl!.replace(/^https?:\/\//, '').slice(0, 34)} href={profile!.portfolioUrl!} />}
                  {shown(profile?.githubUrl) && <Row icon={Github} label="GitHub" value={profile!.githubUrl!.replace(/^https?:\/\//, '').slice(0, 34)} href={profile!.githubUrl!} />}
                </div>
              </div>

              {/* Profile facts */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#66789C]">Profile</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <Row icon={Clock} label="Experience" value={`${profile?.experienceYears || 0} year${(profile?.experienceYears || 0) === 1 ? '' : 's'}`} />
                  {shown(profile?.education) && <Row icon={GraduationCap} label="Education" value={profile!.education!} />}
                  {shown(profile?.currentRole) && <Row icon={Briefcase} label="Current role" value={profile!.currentRole!} />}
                  {shown(profile?.currentCompany) && <Row icon={Building2} label="Current company" value={profile!.currentCompany!} />}
                  {shown(profile?.expectedSalary) && <Row icon={DollarSign} label="Expected salary" value={profile!.expectedSalary!} />}
                  {shown(profile?.jobType) && <Row icon={Briefcase} label="Looking for" value={profile!.jobType!} />}
                  {shown(profile?.availability) && <Row icon={CalendarDays} label="Availability" value={profile!.availability!} />}
                  <Row icon={CalendarDays} label="Member since" value={new Date(detail.createdAt).toLocaleDateString()} />
                  <Row icon={Clock} label="Last login" value={detail.lastLoginAt ? new Date(detail.lastLoginAt).toLocaleString() : 'Never signed in'} />
                </div>
              </div>

              {/* Skills */}
              {skills.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#66789C]">Skills ({skills.length})</p>
                  <div className="flex flex-wrap gap-1.5">
                    {skills.map((skill, i) => (
                      <Badge key={i} variant="outline" className="h-6 bg-[#F0F2F5] text-[#05264e]">{skill}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Applications */}
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#66789C]">
                  Applications ({detail._count.applications}{detail.applications.length < detail._count.applications ? '+ recent' : ''})
                </p>
                {detail.applications.length === 0 ? (
                  <p className="rounded-xl border border-[#E4E8EC] bg-[#F9FAFB] p-3 text-sm text-[#66789C]">No job applications yet.</p>
                ) : (
                  <div className="overflow-hidden rounded-xl border border-[#E4E8EC]">
                    <table className="w-full text-sm">
                      <tbody className="divide-y divide-[#EEF1F4]">
                        {detail.applications.map((application) => (
                          <tr key={application.id} className="hover:bg-[#F9FAFB]">
                            <td className="max-w-0 px-3 py-2.5">
                              <p className="truncate font-medium text-[#05264e]">{application.job.title}</p>
                              <p className="truncate text-xs text-[#66789C]">
                                {application.job.corporate?.companyName || '—'}{application.job.location ? ` · ${application.job.location}` : ''}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${APPLICATION_STATUS_STYLES[application.status] || 'bg-slate-100 text-slate-600 border-slate-200'}`}>
                                {application.status.replace(/_/g, ' ').toLowerCase()}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right text-xs text-[#66789C]">
                              {application.aiMatchScore != null ? `${Math.round(application.aiMatchScore)}% match · ` : ''}
                              {new Date(application.appliedDate).toLocaleDateString()}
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
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-[#66789C]">Resumes ({detail._count.resumes})</p>
                {detail.resumes.length === 0 ? (
                  <p className="rounded-xl border border-[#E4E8EC] bg-[#F9FAFB] p-3 text-sm text-[#66789C]">No resumes uploaded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {detail.resumes.map((resume) => (
                      <div key={resume.id} className="flex items-center gap-2 rounded-lg border border-[#E4E8EC] px-3 py-2 text-sm">
                        <FileText className="h-4 w-4 shrink-0" style={{ color: '#3c65f5' }} />
                        <span className="min-w-0 flex-1 truncate font-medium text-[#05264e]">{resume.title}</span>
                        <span className="shrink-0 text-xs text-[#66789C]">{resume.template} · updated {new Date(resume.updatedAt).toLocaleDateString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="border-t border-[#E4E8EC] px-6 py-3">
          <Button variant="outline" size="sm" onClick={onClose}>Close</Button>
          {detail && (
            <Button
              size="sm"
              className="text-white"
              style={{ backgroundColor: '#3c65f5' }}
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
