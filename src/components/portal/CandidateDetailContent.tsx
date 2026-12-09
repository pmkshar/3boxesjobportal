'use client'

/**
 * Candidate detail presentation — shared by the admin candidate dialog and the
 * employer "Find Candidates" dialog.
 *
 * Layout follows the profile spec: a left identity card (avatar, verified mark,
 * headline, expected pay, about, skills), a "Basic Information" label/value
 * grid, and an Experience | Education | Certification tab strip with timeline
 * entries built from the candidate's latest parsed resume. Only real data is
 * rendered — empty sections show a friendly "not provided" note instead of
 * placeholder rows, and every text passes through plainText() so stored HTML
 * fragments never leak into the UI.
 */

import { useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { plainText } from '@/lib/text'
import {
  Award, BadgeCheck, Briefcase, Building2, Clock, ExternalLink, GraduationCap,
  Mail, MapPin, Phone, GraduationCap as GradIcon,
} from 'lucide-react'

const DARK = '#0E0E23'
const MUTED = '#7F839A'
const BORDER = '#E4E7F0'
const ACCENT = '#4d7cff'

export interface CandidateResumeSectionEntry {
  role?: string
  company?: string
  degree?: string
  school?: string
  startDate?: string
  endDate?: string
  description?: string
}

export interface CandidateDetailData {
  id: string
  name: string
  email: string
  avatar?: string | null
  phone?: string | null
  location?: string | null
  bio?: string | null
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
  experienceYears?: number | null
  aiSkillScore?: number | null
  profileComplete?: number | null
  emailVerified?: boolean | null
  memberSince?: string | null
  lastLoginAt?: string | null
  resume?: {
    id: string
    title?: string | null
    summary?: string | null
    education?: CandidateResumeSectionEntry[]
    experience?: CandidateResumeSectionEntry[]
    certifications?: string[]
    fileName?: string | null
    fileType?: string | null
    updatedAt?: string | null
  } | null
}

interface TimelineEntry {
  title: string
  subtitle: string
  period: string
  description: string
  initial: string
}

function entryInitial(entry: TimelineEntry): string {
  const source = entry.subtitle || entry.title || '?'
  return source.replace(/[^a-zA-Z0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'
}

function clean(entry: CandidateResumeSectionEntry | undefined): TimelineEntry | null {
  if (!entry) return null
  const title = plainText(entry.role || entry.degree)
  const subtitle = plainText(entry.company || entry.school)
  const start = plainText(entry.startDate)
  const end = plainText(entry.endDate)
  const description = plainText(entry.description)
  if (!title && !subtitle && !description) return null
  const period = start && end && start !== end ? `${start} – ${end}` : start || end || ''
  return { title: title || subtitle || '(untitled)', subtitle: title && subtitle ? subtitle : '', period, description, initial: 'x' }
}

export function CandidateDetailContent({ candidate }: { candidate: CandidateDetailData }) {
  const [tab, setTab] = useState<'experience' | 'education' | 'certification'>('experience')

  const name = plainText(candidate.name)
  const headline = plainText(candidate.headline) || plainText(candidate.currentRole) || 'Candidate'
  const skills = (candidate.skills || '').split(',').map((s) => plainText(s)).filter(Boolean)
  const experienceYears = candidate.experienceYears || 0

  const experienceEntries = useMemo(
    () => (candidate.resume?.experience || []).map(clean).filter((e): e is TimelineEntry => !!e),
    [candidate.resume?.experience],
  )
  const educationEntries = useMemo(() => {
    const entries = (candidate.resume?.education || []).map(clean).filter((e): e is TimelineEntry => !!e)
    if (entries.length > 0) return entries
    // Fall back to the profile education string — one entry, no invented details.
    const fallback = plainText(candidate.education)
    if (!fallback) return []
    const [degree, ...schoolParts] = fallback.split(/[–—-]|,| at /i).map((p) => p.trim()).filter(Boolean)
    return [{
      title: degree || fallback,
      subtitle: schoolParts.join(', '),
      period: '',
      description: '',
      initial: 'x',
    }]
  }, [candidate.resume?.education, candidate.education])
  const certifications = useMemo(
    () => (candidate.resume?.certifications || []).map((c) => plainText(c)).filter(Boolean),
    [candidate.resume?.certifications],
  )

  const activeEntries = tab === 'experience' ? experienceEntries : tab === 'education' ? educationEntries : []
  const shownEntries: TimelineEntry[] = tab === 'experience' || tab === 'education'
    ? activeEntries
    : certifications.map((c) => ({ title: c, subtitle: '', period: '', description: '', initial: 'x' }))

  const emptyText = tab === 'experience'
    ? 'No work experience has been added to this profile yet.'
    : tab === 'education'
      ? 'No education details have been added to this profile yet.'
      : 'No certifications have been added to this profile yet.'

  const basicInfo: { label: string; value: string }[] = [
    { label: 'Experience', value: `${experienceYears} Year${experienceYears === 1 ? '' : 's'}` },
    { label: 'Expected CTC', value: plainText(candidate.expectedSalary) },
    { label: 'Location', value: plainText(candidate.location) },
    { label: 'Availability', value: plainText(candidate.availability) || (candidate.jobType ? plainText(candidate.jobType) : '') },
    { label: 'Current Role', value: plainText(candidate.currentRole) },
    { label: 'Current Company', value: plainText(candidate.currentCompany) },
    { label: 'Phone', value: plainText(candidate.phone) },
    { label: 'E-mail', value: plainText(candidate.email) },
  ].filter((item) => item.value)

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,260px)_1fr]">
      {/* ─── Identity card ─── */}
      <div className="rounded-xl border bg-white p-5 text-center" style={{ borderColor: BORDER }}>
        <div className="relative mx-auto w-fit">
          <Avatar className="mx-auto h-24 w-24">
            {candidate?.avatar ? <AvatarImage src={candidate.avatar} alt={candidate?.name || 'Candidate'} /> : null}
            <AvatarFallback className="text-2xl font-semibold" style={{ backgroundColor: `${ACCENT}14`, color: DARK }}>
              {name.split(' ').map((n) => n[0]).slice(0, 2).join('').toUpperCase() || '?'}
            </AvatarFallback>
          </Avatar>
          {candidate.emailVerified && (
            <span title="E-mail verified" className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white" style={{ backgroundColor: '#0a7d43' }}>
              <BadgeCheck className="h-3.5 w-3.5 text-white" />
            </span>
          )}
        </div>
        <p className="mt-3 text-base font-semibold" style={{ color: DARK }}>{name || 'Candidate'}</p>
        <p className="mt-0.5 text-sm" style={{ color: MUTED }}>{headline}</p>
        {plainText(candidate.expectedSalary) && (
          <p className="mt-1 text-sm font-semibold" style={{ color: ACCENT }}>{plainText(candidate.expectedSalary)}</p>
        )}
        {(plainText(candidate.bio) || plainText(candidate.resume?.summary)) && (
          <p className="mt-3 text-xs leading-relaxed" style={{ color: MUTED }}>
            {plainText(candidate.bio) || plainText(candidate.resume?.summary)}
          </p>
        )}
        {skills.length > 0 && (
          <div className="mt-4 border-t pt-3 text-left" style={{ borderColor: BORDER }}>
            <p className="mb-2 text-xs font-semibold" style={{ color: DARK }}>Skill:</p>
            <div className="flex flex-wrap gap-1.5">
              {skills.map((skill, i) => (
                <Badge key={i} variant="outline" className="h-6 bg-[#F6F9FB] border-0 text-[11px] font-medium" style={{ color: DARK }}>{skill}</Badge>
              ))}
            </div>
          </div>
        )}
        {(plainText(candidate.linkedInUrl) || plainText(candidate.portfolioUrl) || plainText(candidate.githubUrl)) && (
          <div className="mt-3 flex flex-col items-start gap-1 border-t pt-3" style={{ borderColor: BORDER }}>
            {[
              { label: 'LinkedIn', url: plainText(candidate.linkedInUrl) },
              { label: 'Portfolio', url: plainText(candidate.portfolioUrl) },
              { label: 'GitHub', url: plainText(candidate.githubUrl) },
            ].filter((l) => l.url).map((link) => (
              <a key={link.label} href={link.url} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium hover:underline" style={{ color: ACCENT }}>
                {link.label} <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        )}
      </div>

      {/* ─── Right column ─── */}
      <div className="min-w-0 space-y-4">
        {/* Basic information */}
        <div className="rounded-xl border bg-white p-5" style={{ borderColor: BORDER }}>
          <p className="mb-3 text-sm font-bold" style={{ color: DARK }}>Basic Information:</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {basicInfo.map((item) => (
              <div key={item.label} className="min-w-0">
                <p className="text-[11px]" style={{ color: MUTED }}>{item.label}:</p>
                <p className="truncate text-sm font-semibold" style={{ color: DARK }} title={item.value}>{item.value}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 border-t pt-3" style={{ borderColor: BORDER }}>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F9FB] px-2.5 py-1 text-[11px] font-medium" style={{ color: DARK }}>
              <Briefcase className="h-3 w-3" /> {experienceYears} yrs experience
            </span>
            {candidate.profileComplete != null && candidate.profileComplete > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F9FB] px-2.5 py-1 text-[11px] font-medium" style={{ color: DARK }}>
                <GradIcon className="h-3 w-3" /> profile {Math.round(candidate.profileComplete)}% complete
              </span>
            )}
            {candidate.aiSkillScore != null && candidate.aiSkillScore > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F9FB] px-2.5 py-1 text-[11px] font-medium" style={{ color: DARK }}>
                <Award className="h-3 w-3" /> AI score {Math.round(candidate.aiSkillScore)}
              </span>
            )}
            {candidate.memberSince && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F9FB] px-2.5 py-1 text-[11px] font-medium" style={{ color: DARK }}>
                <Clock className="h-3 w-3" /> joined {new Date(candidate.memberSince).toLocaleDateString()}
              </span>
            )}
            {candidate.lastLoginAt && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F6F9FB] px-2.5 py-1 text-[11px] font-medium" style={{ color: DARK }}>
                <Clock className="h-3 w-3" /> last seen {new Date(candidate.lastLoginAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>

        {/* Experience | Education | Certification tabs */}
        <div className="rounded-xl border bg-white p-5" style={{ borderColor: BORDER }}>
          <div className="flex gap-6 border-b" style={{ borderColor: BORDER }}>
            {([
              { id: 'experience', label: 'Experience', count: experienceEntries.length },
              { id: 'education', label: 'Education', count: educationEntries.length },
              { id: 'certification', label: 'Certification', count: certifications.length },
            ] as const).map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`-mb-px border-b-2 pb-2 text-sm font-semibold transition-colors ${tab === t.id ? '' : 'border-transparent'}`}
                style={{ color: tab === t.id ? DARK : MUTED, borderColor: tab === t.id ? ACCENT : 'transparent' }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-4">
            {shownEntries.length === 0 ? (
              <p className="py-6 text-center text-sm" style={{ color: MUTED }}>{emptyText}</p>
            ) : (
              shownEntries.map((entry, i) => (
                <div key={i} className={`flex items-start gap-3 ${i < shownEntries.length - 1 ? 'pb-4' : ''} ${i < shownEntries.length - 1 ? 'border-b' : ''}`} style={{ borderColor: '#EAEDF7' }}>
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xs font-bold"
                    style={{ backgroundColor: `${ACCENT}12`, color: ACCENT }}
                  >
                    {entryInitial(entry)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold" style={{ color: DARK }}>{entry.title}</p>
                    {entry.subtitle && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs" style={{ color: MUTED }}>
                        {tab === 'experience' ? <Building2 className="h-3 w-3 shrink-0" /> : <GraduationCap className="h-3 w-3 shrink-0" />}
                        <span className="truncate">{entry.subtitle}</span>
                      </p>
                    )}
                    {entry.description && (
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed" style={{ color: MUTED }} title={entry.description}>{entry.description}</p>
                    )}
                    {entry.period && (
                      <p className="mt-1 flex items-center gap-1.5 text-[11px]" style={{ color: MUTED }}>
                        <Clock className="h-3 w-3 shrink-0" /> {entry.period}
                      </p>
                    )}
                  </div>
                  {(plainText(candidate.location) && tab === 'experience') && (
                    <span className="hidden shrink-0 items-center gap-1 text-[11px] sm:flex" style={{ color: MUTED }}>
                      <MapPin className="h-3 w-3" /> {plainText(candidate.location)}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
