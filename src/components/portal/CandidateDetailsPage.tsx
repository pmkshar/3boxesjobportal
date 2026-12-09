'use client'

/**
 * Candidate details page — replaces the old view/edit popups with ONE
 * full-width inline page in the candidates section. It opens in "view"
 * mode showing every field in the same form layout the editor uses, and
 * the Edit button switches the same form into edit mode in place. Data is
 * fetched fresh on every open and re-fetched after every save, so the
 * view can never show values that were edited elsewhere.
 */
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, Briefcase, FileText, Loader2, Pencil } from 'lucide-react'
import { apiFetch } from '@/lib/api-client'
import { plainText } from '@/lib/text'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

export interface CandidateDetailsPageProps {
  userId: string
  /** 'edit' when opened via a card's Edit button, 'view' via View Profile. */
  initialMode?: 'view' | 'edit'
  onBack: () => void
  /** Refreshes the candidate list after a successful save. */
  onSaved?: () => void
  /** Opens this candidate's resume in the in-app viewer. */
  onViewResume: () => void
}

interface DetailApplication {
  id: string
  status: string
  appliedDate: string
  aiMatchScore?: number | null
  job?: { title?: string | null; corporate?: { companyName?: string | null } | null } | null
}

interface DetailResume {
  id: string
  title?: string | null
  updatedAt?: string | null
  fileName?: string | null
  fileType?: string | null
}

interface CandidateDetail {
  id: string
  name?: string | null
  email?: string | null
  avatar?: string | null
  phone?: string | null
  location?: string | null
  isActive?: boolean
  createdAt?: string | null
  jobSeekerProfile?: Record<string, unknown> | null
  applications?: DetailApplication[]
  resumes?: DetailResume[]
  _count?: { applications?: number; resumes?: number }
}

interface CandidateForm {
  name: string; email: string; status: 'active' | 'inactive'; phone: string; location: string
  headline: string; currentRole: string; currentCompany: string; experienceYears: string
  expectedSalary: string; availability: string; skills: string; education: string
}

const EMPTY_FORM: CandidateForm = {
  name: '', email: '', status: 'active', phone: '', location: '', headline: '',
  currentRole: '', currentCompany: '', experienceYears: '', expectedSalary: '',
  availability: '', skills: '', education: '',
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

function toForm(detail: CandidateDetail): CandidateForm {
  const profile = detail.jobSeekerProfile || {}
  return {
    name: plainText(str(detail.name)) || '',
    email: plainText(str(detail.email)) || '',
    status: detail.isActive === false ? 'inactive' : 'active',
    phone: plainText(str(detail.phone)) || '',
    location: plainText(str(detail.location)) || '',
    headline: plainText(str(profile.headline)) || '',
    currentRole: plainText(str(profile.currentRole)) || '',
    currentCompany: plainText(str(profile.currentCompany)) || '',
    experienceYears: profile.experienceYears != null ? String(profile.experienceYears) : '',
    expectedSalary: plainText(str(profile.expectedSalary)) || '',
    availability: plainText(str(profile.availability)) || '',
    skills: plainText(str(profile.skills)) || '',
    education: plainText(str(profile.education)) || '',
  }
}

/** Only fields the admin actually changed are sent — mirrors the account-edit flow. */
function diffChanges(form: CandidateForm, original: CandidateForm): Record<string, unknown> {
  const changes: Record<string, unknown> = {}
  if (form.name !== original.name) changes.name = form.name
  if (form.email !== original.email) changes.email = form.email
  if (form.status !== original.status) changes.status = form.status
  if (form.phone !== original.phone) changes.phone = form.phone
  if (form.location !== original.location) changes.location = form.location
  if (form.headline !== original.headline) changes.headline = form.headline
  if (form.currentRole !== original.currentRole) changes.currentRole = form.currentRole
  if (form.currentCompany !== original.currentCompany) changes.currentCompany = form.currentCompany
  if (form.experienceYears !== original.experienceYears) {
    const years = Number(form.experienceYears)
    changes.experienceYears = form.experienceYears.trim() === '' ? 0 : Number.isNaN(years) ? form.experienceYears : years
  }
  if (form.expectedSalary !== original.expectedSalary) changes.expectedSalary = form.expectedSalary
  if (form.availability !== original.availability) changes.availability = form.availability
  if (form.skills !== original.skills) changes.skills = form.skills
  if (form.education !== original.education) changes.education = form.education
  return changes
}

const APPLICATION_LABELS: Record<string, string> = {
  APPLIED: 'Submitted', SCREENING: 'Screening', SHORTLISTED: 'Shortlisted',
  INTERVIEW_SCHEDULED: 'Interview', INTERVIEWED: 'Interviewed', OFFERED: 'Offer',
  HIRED: 'Hired', REJECTED: 'Not selected', WITHDRAWN: 'Withdrawn',
}

const fieldLabels = {
  name: 'Full name', email: 'Email', status: 'Account status', phone: 'Phone', location: 'Location',
  headline: 'Headline', expectedSalary: 'Expected salary (monthly)', currentRole: 'Current role',
  currentCompany: 'Current company', experienceYears: 'Experience (years)', availability: 'Availability',
  skills: 'Key skills', education: 'Education',
} as const

export function CandidateDetailsPage({ userId, initialMode = 'view', onBack, onSaved, onViewResume }: CandidateDetailsPageProps) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [mode, setMode] = useState<'view' | 'edit'>(initialMode)
  const [detail, setDetail] = useState<CandidateDetail | null>(null)
  const [form, setForm] = useState<CandidateForm>(EMPTY_FORM)
  const [original, setOriginal] = useState<CandidateForm>(EMPTY_FORM)

  const load = useCallback(() => {
    let cancelled = false
    setLoading(true)
    apiFetch(`/api/users/${userId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('load failed')
        const data = await res.json()
        if (cancelled) return
        const user = (data.user || {}) as CandidateDetail
        setDetail(user)
        const mapped = toForm(user)
        setForm(mapped)
        setOriginal(mapped)
      })
      .catch(() => { if (!cancelled) toast.error('Could not load the candidate details') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [userId])

  useEffect(() => { load() }, [load])

  const set = (key: keyof CandidateForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }))

  const save = async () => {
    if (!form.name.trim()) { toast.error('Please give the candidate a name.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { toast.error('Please give a valid email address.'); return }
    const normalized = { ...form, email: form.email.trim() }
    const changes = diffChanges(normalized, original)
    if (Object.keys(changes).length === 0) {
      toast.info('Nothing to change — the details are already saved.')
      setMode('view')
      return
    }
    setSaving(true)
    try {
      const res = await apiFetch(`/api/users/${userId}`, { method: 'PATCH', body: JSON.stringify(changes) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'save failed')
      if (data?.user?.id !== userId) {
        toast.error('The server updated a different account — nothing was changed.')
        return
      }
      toast.success(`${normalized.name}'s details were saved.`)
      onSaved?.()
      setMode('view')
      load() // re-fetch so the view always shows exactly what is stored
    } catch (error) {
      toast.error(error instanceof Error && !error.message.includes('failed') ? error.message : 'Could not update the candidate')
    } finally {
      setSaving(false)
    }
  }

  /** The read-only value shown for a field in view mode. */
  const value = (key: keyof CandidateForm): string => {
    if (key === 'status') return form.status === 'active' ? 'Active' : 'Inactive'
    if (key === 'experienceYears') return form.experienceYears === '' ? '—' : `${form.experienceYears} year${form.experienceYears === '1' ? '' : 's'}`
    return form[key].trim() ? form[key] : '—'
  }

  const textField = (key: keyof CandidateForm, editing: boolean, placeholder: string) => (
    <div className="space-y-1.5">
      <Label className="text-[#0E0E23]">{fieldLabels[key]}</Label>
      {editing ? (
        <Input value={form[key]} onChange={(e) => set(key)(e.target.value)} placeholder={placeholder} className="bg-white" />
      ) : (
        <p className="min-h-[36px] flex items-center text-sm text-[#0E0E23] bg-[#F6F9FB] border border-[#E4E7F0] rounded-lg px-3 break-words">{value(key)}</p>
      )}
    </div>
  )

  const statusField = (editing: boolean) => (
    <div className="space-y-1.5">
      <Label className="text-[#0E0E23]">{fieldLabels.status}</Label>
      {editing ? (
        <Select value={form.status} onValueChange={(v) => set('status')(v)}>
          <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
      ) : (
        <p className="min-h-[36px] flex items-center text-sm text-[#0E0E23] bg-[#F6F9FB] border border-[#E4E7F0] rounded-lg px-3">
          <Badge className={`border-0 rounded-full px-2 py-0.5 text-xs ${form.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>{value('status')}</Badge>
        </p>
      )}
    </div>
  )

  const areaField = (key: 'skills' | 'education', editing: boolean, placeholder: string) => (
    <div className="space-y-1.5">
      <Label className="text-[#0E0E23]">{fieldLabels[key]}</Label>
      {editing ? (
        <Textarea value={form[key]} onChange={(e) => set(key)(e.target.value)} placeholder={placeholder} className="bg-white min-h-[64px]" />
      ) : (
        <p className="text-sm text-[#0E0E23] bg-[#F6F9FB] border border-[#E4E7F0] rounded-lg px-3 py-2 min-h-[40px] whitespace-pre-wrap break-words">{value(key)}</p>
      )}
    </div>
  )

  const applications = detail?.applications || []
  const resumes = detail?.resumes || []
  const editing = mode === 'edit'

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <Button variant="outline" onClick={onBack} className="h-9 rounded-lg text-sm gap-1.5 self-start">
          <ArrowLeft className="h-4 w-4" /> Back to candidates
        </Button>
        <div className="flex-1" />
        {editing ? (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => { setForm(original); setMode('view') }} disabled={saving} className="h-9 rounded-lg text-sm">Cancel</Button>
            <Button onClick={save} disabled={saving || loading} className="h-9 rounded-lg text-sm text-white bg-[#4d7cff] hover:bg-[#3d6bf0]">
              {saving ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Saving…</> : 'Save details'}
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            {resumes.length > 0 && (
              <Button variant="outline" onClick={onViewResume} className="h-9 rounded-lg text-sm gap-1.5">
                <FileText className="h-3.5 w-3.5" /> View resume
              </Button>
            )}
            <Button onClick={() => setMode('edit')} className="h-9 rounded-lg text-sm text-white bg-[#0E0E23] hover:bg-[#4d7cff] gap-1.5">
              <Pencil className="h-3.5 w-3.5" /> Edit details
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-14 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-[#7F839A]" /></div>
      ) : (
        <>
          {/* Identity card */}
          <div className="bg-white rounded-xl border border-[#E4E7F0] p-4">
            <div className="flex items-center gap-3">
              <Avatar className="h-11 w-11 flex-shrink-0">
                {detail?.avatar ? <AvatarImage src={detail.avatar} alt={detail?.name || 'Candidate'} />
                  : <AvatarFallback className="bg-[#0E0E23] text-white text-sm font-bold">
                      {(detail?.name || '?').slice(0, 1).toUpperCase()}
                    </AvatarFallback>}
              </Avatar>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#0E0E23] truncate">{detail?.name || 'Candidate'}</h2>
                <p className="text-xs text-[#7F839A] truncate">{detail?.email || '—'}</p>
              </div>
              <div className="flex-1" />
              <Badge className={`border-0 rounded-full px-2.5 py-1 text-xs ${form.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
                {form.status === 'active' ? 'Active account' : 'Inactive account'}
              </Badge>
            </div>
          </div>

          {/* The one form — read-only in view mode, editable in edit mode */}
          <div className="bg-white rounded-xl border border-[#E4E7F0] p-4 space-y-4">
            <h3 className="text-sm font-bold text-[#0E0E23]">Candidate details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {textField('name', editing, 'Candidate name')}
              {textField('email', editing, 'candidate@example.com')}
              {statusField(editing)}
              {textField('phone', editing, '+91 …')}
              {textField('location', editing, 'City, State')}
            </div>
            <Separator />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {textField('headline', editing, 'e.g. QA engineer with 3 years in SaaS')}
              {textField('expectedSalary', editing, 'e.g. 12500')}
              {textField('currentRole', editing, 'e.g. Driver')}
              {textField('currentCompany', editing, 'e.g. Ola')}
              {textField('experienceYears', editing, '0')}
              {textField('availability', editing, 'immediate, 2-weeks, 1-month')}
            </div>
            <Separator />
            {areaField('skills', editing, 'Comma-separated, e.g. Private Car Driving, Automatic Car Driving')}
            {areaField('education', editing, 'e.g. 12th Pass, B.Com from Delhi University')}
          </div>

          {/* Applications */}
          <div className="bg-white rounded-xl border border-[#E4E7F0] p-4">
            <h3 className="text-sm font-bold text-[#0E0E23] mb-3">Applications ({applications.length})</h3>
            {applications.length === 0 ? (
              <p className="text-sm text-[#7F839A]">No applications yet.</p>
            ) : (
              <div className="space-y-2">
                {applications.map((app) => (
                  <div key={app.id} className="flex items-center gap-3 border border-[#E4E7F0] rounded-lg px-3 py-2">
                    <Briefcase className="h-3.5 w-3.5 text-[#7F839A] flex-shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-[#0E0E23] truncate">{plainText(str(app.job?.title)) || 'Untitled job'}</p>
                      <p className="text-xs text-[#7F839A] truncate">
                        {plainText(str(app.job?.corporate?.companyName)) || 'Unknown company'}
                        {app.aiMatchScore != null ? ` · match ${Math.round(app.aiMatchScore)}%` : ''}
                      </p>
                    </div>
                    <Badge variant="outline" className="border-[#E4E7F0] text-[#7F839A] text-xs flex-shrink-0">
                      {APPLICATION_LABELS[app.status] || app.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Resumes */}
          <div className="bg-white rounded-xl border border-[#E4E7F0] p-4">
            <h3 className="text-sm font-bold text-[#0E0E23] mb-3">Resumes ({resumes.length})</h3>
            {resumes.length === 0 ? (
              <p className="text-sm text-[#7F839A]">No resumes on file.</p>
            ) : (
              <div className="space-y-2">
                {resumes.map((resume) => (
                  <div key={resume.id} className="flex items-center gap-3 border border-[#E4E7F0] rounded-lg px-3 py-2">
                    <FileText className="h-3.5 w-3.5 text-[#7F839A] flex-shrink-0" />
                    <p className="text-sm text-[#0E0E23] truncate flex-1">{plainText(str(resume.title)) || plainText(str(resume.fileName)) || 'Resume'}</p>
                    <Button variant="outline" size="sm" onClick={onViewResume} className="h-7 text-xs rounded-md flex-shrink-0">View</Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
