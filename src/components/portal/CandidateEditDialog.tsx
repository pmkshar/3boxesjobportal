/**
 * Candidate details editor — the Edit action on candidate cards opens this
 * profile-centric form (headline, skills, experience, education, contact,
 * expected salary, availability) instead of the generic user-account dialog.
 * Saves through PATCH /api/users/{id}, which routes these fields to the
 * candidate's jobSeekerProfile.
 */
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { apiFetch } from '@/lib/api-client'
import { plainText } from '@/lib/text'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'

export interface CandidateEditDialogProps {
  /** Opens the editor for this candidate; null keeps it closed. */
  userId: string | null
  onClose: () => void
  /** Refreshes the list after a successful save. */
  onSaved?: () => void
}

interface CandidateForm {
  name: string
  email: string
  status: 'active' | 'inactive'
  phone: string
  location: string
  headline: string
  currentRole: string
  currentCompany: string
  experienceYears: string
  expectedSalary: string
  availability: string
  skills: string
  education: string
}

const EMPTY_FORM: CandidateForm = {
  name: '', email: '', status: 'active', phone: '', location: '', headline: '',
  currentRole: '', currentCompany: '', experienceYears: '', expectedSalary: '',
  availability: '', skills: '', education: '',
}

/** Maps the freshly-loaded record to the form; parsed resumes go through plainText(). */
function toForm(user: Record<string, unknown>): CandidateForm {
  const profile = (user.jobSeekerProfile || {}) as Record<string, unknown>
  const str = (value: unknown): string => (typeof value === 'string' ? value : '')
  return {
    name: plainText(str(user.name)) || '',
    email: plainText(str(user.email)) || '',
    status: user.isActive === false ? 'inactive' : 'active',
    phone: plainText(str(user.phone)) || '',
    location: plainText(str(user.location)) || '',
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

export function CandidateEditDialog({ userId, onClose, onSaved }: CandidateEditDialogProps) {
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [email, setEmail] = useState('')
  const [form, setForm] = useState<CandidateForm>(EMPTY_FORM)
  const [original, setOriginal] = useState<CandidateForm>(EMPTY_FORM)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    setLoading(true)
    apiFetch(`/api/users/${userId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('load failed')
        const data = await res.json()
        if (cancelled) return
        const user = (data.user || {}) as Record<string, unknown>
        const mapped = toForm(user)
        setForm(mapped)
        setOriginal(mapped)
        setEmail(mapped.email)
      })
      .catch(() => {
        if (!cancelled) toast.error('Could not load the candidate details')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [userId])

  const set = (key: keyof CandidateForm) => (value: string) => setForm((f) => ({ ...f, [key]: value }))

  const save = async () => {
    if (!userId) return
    if (!form.name.trim()) { toast.error('Please give the candidate a name.'); return }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) { toast.error('Please give a valid email address.'); return }
    const normalized = { ...form, email: form.email.trim() }
    const changes = diffChanges(normalized, original)
    if (Object.keys(changes).length === 0) {
      toast.info('Nothing to change — the details are already saved.')
      onClose()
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
      toast.success(`${form.name}'s details were updated.`)
      onSaved?.()
      onClose()
    } catch (error) {
      toast.error(error instanceof Error && !error.message.includes('failed') ? error.message : 'Could not update the candidate')
    } finally {
      setSaving(false)
    }
  }

  const field = (label: string, key: keyof CandidateForm, placeholder: string) => (
    <div className="space-y-1.5">
      <Label className="text-[#0E0E23]">{label}</Label>
      <Input value={form[key]} onChange={(e) => set(key)(e.target.value)} placeholder={placeholder} className="bg-white" />
    </div>
  )

  return (
    <Dialog open={userId !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-2xl bg-white max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-[#0E0E23]">Edit candidate details</DialogTitle>
          <p className="text-xs text-[#7F839A]">{email}</p>
        </DialogHeader>

        {loading ? (
          <div className="py-10 text-center"><Loader2 className="h-6 w-6 animate-spin mx-auto text-[#7F839A]" /></div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {field('Full name', 'name', 'Candidate name')}
              {field('Email', 'email', 'candidate@example.com')}
              <div className="space-y-1.5">
                <Label className="text-[#0E0E23]">Account status</Label>
                <Select value={form.status} onValueChange={(v) => set('status')(v)}>
                  <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {field('Phone', 'phone', '+91 …')}
              {field('Location', 'location', 'City, State')}
            </div>

            <Separator />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {field('Headline', 'headline', 'e.g. QA engineer with 3 years in SaaS')}
              {field('Expected salary (monthly)', 'expectedSalary', 'e.g. 12500')}
              {field('Current role', 'currentRole', 'e.g. Driver')}
              {field('Current company', 'currentCompany', 'e.g. Ola')}
              <div className="space-y-1.5">
                <Label className="text-[#0E0E23]">Experience (years)</Label>
                <Input type="number" min={0} max={60} value={form.experienceYears}
                  onChange={(e) => set('experienceYears')(e.target.value)} placeholder="0" className="bg-white" />
              </div>
              {field('Availability', 'availability', 'immediate, 2-weeks, 1-month')}
            </div>

            <div className="space-y-1.5">
              <Label className="text-[#0E0E23]">Key skills</Label>
              <Textarea value={form.skills} onChange={(e) => set('skills')(e.target.value)}
                placeholder="Comma-separated, e.g. Private Car Driving, Automatic Car Driving" className="bg-white min-h-[64px]" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-[#0E0E23]">Education</Label>
              <Textarea value={form.education} onChange={(e) => set('education')(e.target.value)}
                placeholder="e.g. 12th Pass, B.Com from Delhi University" className="bg-white min-h-[56px]" />
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || loading} className="text-white bg-[#4d7cff] hover:bg-[#3d6bf0]">
            {saving ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" /> Saving…</> : 'Save details'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
