'use client'

/**
 * Admin → Jobs & Companies
 *
 * Super-admin control over everything published on the job portal:
 *  1. Jobs tab — the approval queue. Jobs posted by companies / recruiters are
 *     created in DRAFT ("Pending approval") and never reach the public portal
 *     until approved here (→ ACTIVE). Rejected postings are archived. Full
 *     field editing for any job, in any status.
 *  2. Companies tab — the company profiles whose overview / info renders on
 *     the public "Find Jobs" pages; the super admin corrects or completes the
 *     live data here and can flip verification.
 */

import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import { apiFetch } from '@/lib/api-client'
import { plainText } from '@/lib/text'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { apiJson } from '@/lib/api-client'
import { CompanyDocReviewDialog, VerificationChip, type ReviewCompany } from './CompanyDocReviewDialog'
import {
  Briefcase, Building2, CheckCircle2, ExternalLink, Eye, Loader2,
  Pencil, RefreshCw, Search, XCircle, Trash2 } from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────

interface AdminJob {
  id: string
  title: string
  description: string
  jobType: string
  status: string
  salaryMin: number | null
  salaryMax: number | null
  experienceMin: number | null
  experienceMax: number | null
  location: string | null
  isRemote: boolean
  skills: string | null
  openings: number
  contactEmail: string | null
  contactPhone: string | null
  applyUrl: string | null
  closingDate: string | null
  postedDate: string
  createdAt: string
  applicationCount: number
  corporate: { id: string; companyName: string; companyLogo: string | null; isVerified: boolean } | null
  postedBy: { name: string; email: string; role: string } | null
}

interface AdminCompany {
  id: string
  companyName: string
  companyLogo: string | null
  industry: string | null
  companySize: string | null
  website: string | null
  description: string | null
  location: string | null
  foundedYear: number | null
  linkedInUrl: string | null
  contactEmail: string | null
  contactPhone: string | null
  isVerified: boolean
  verificationStatus?: string | null
  verificationNote?: string | null
  verificationSubmittedAt?: string | null
  verificationReviewedAt?: string | null
  documents?: ReviewCompany['documents']
  jobCount: number
  user: { email: string; isActive: boolean } | null
}

const JOB_STATUS_META: Record<string, { label: string; bg: string; fg: string }> = {
  DRAFT: { label: 'Pending approval', bg: '#FEF3C7', fg: '#92400E' },
  ACTIVE: { label: 'Active', bg: '#D1FAE5', fg: '#065F46' },
  PAUSED: { label: 'Paused', bg: '#E0E7FF', fg: '#3730A3' },
  CLOSED: { label: 'Closed', bg: '#F3F4F6', fg: '#6B7280' },
  ARCHIVED: { label: 'Rejected', bg: '#FEE2E2', fg: '#991B1B' },
}

const JOB_TYPES = ['full-time', 'part-time', 'contract', 'remote', 'hybrid', 'internship']
const COMPANY_SIZES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+']

function StatusChip({ status }: { status: string }) {
  const cfg = JOB_STATUS_META[status] || JOB_STATUS_META.DRAFT
  return (
    <Badge className="border-0 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: cfg.bg, color: cfg.fg }}>
      {cfg.label}
    </Badge>
  )
}

const shortDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' }) : '—'

/** Salary as a clean ₹ LPA range — the schema stores whole-year figures. */
function salaryText(job: Pick<AdminJob, 'salaryMin' | 'salaryMax'>): string {
  if (job.salaryMin == null && job.salaryMax == null) return 'Not disclosed'
  const inr = (n: number) => n.toLocaleString('en-IN')
  if (job.salaryMin != null && job.salaryMax != null) return `₹${inr(job.salaryMin)}–${inr(job.salaryMax)} LPA`
  if (job.salaryMin != null) return `₹${inr(job.salaryMin)}+ LPA`
  return `up to ₹${inr(job.salaryMax!)} LPA`
}

// ─── Component ────────────────────────────────────────────────────

export function AdminJobsView() {
  const [subTab, setSubTab] = useState<'jobs' | 'companies'>('jobs')
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  // jobs state
  const [jobs, setJobs] = useState<AdminJob[]>([])
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({})
  const [statusFilter, setStatusFilter] = useState<string>('DRAFT')
  const [search, setSearch] = useState('')
  const [loadingJobs, setLoadingJobs] = useState(false)
  const [editingJob, setEditingJob] = useState<AdminJob | null>(null)
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null)
  const [actingJobId, setActingJobId] = useState<string | null>(null)

  // companies state
  const [companies, setCompanies] = useState<AdminCompany[]>([])
  const [companySearch, setCompanySearch] = useState('')
  const [loadingCompanies, setLoadingCompanies] = useState(false)
  const [editingCompany, setEditingCompany] = useState<AdminCompany | null>(null)
  const [reviewingCompany, setReviewingCompany] = useState<AdminCompany | null>(null)

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true)
    try {
      const params = new URLSearchParams({ status: statusFilter === 'all' ? 'all' : statusFilter, limit: '50' })
      if (search.trim()) params.set('search', search.trim())
      const data = await apiJson<{ jobs: AdminJob[]; statusCounts: Record<string, number> }>(`/api/admin/jobs?${params}`)
      setJobs(data.jobs || [])
      setStatusCounts(data.statusCounts || {})
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not load the jobs' })
    } finally {
      setLoadingJobs(false)
    }
  }, [statusFilter, search])
  const deleteJob = async (job: { id: string; title: string }) => {
    if (!window.confirm(`Delete "${job.title}" permanently? Applications and saved-jobs for it are removed too.`)) return
    setDeletingJobId(job.id)
    try {
      const res = await apiFetch(`/api/jobs?id=${encodeURIComponent(job.id)}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Delete failed')
      toast.success('Job deleted')
      loadJobs()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not delete the job')
    } finally {
      setDeletingJobId(null)
    }
  }


  const loadCompanies = useCallback(async () => {
    setLoadingCompanies(true)
    try {
      const params = new URLSearchParams({ limit: '100' })
      if (companySearch.trim()) params.set('search', companySearch.trim())
      const data = await apiJson<{ companies: AdminCompany[] }>(`/api/admin/companies?${params}`)
      setCompanies(data.companies || [])
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not load the companies' })
    } finally {
      setLoadingCompanies(false)
    }
  }, [companySearch])

  useEffect(() => { if (subTab === 'jobs') loadJobs() }, [subTab, loadJobs])
  useEffect(() => { if (subTab === 'companies') loadCompanies() }, [subTab, loadCompanies])

  async function setJobStatus(job: AdminJob, status: string) {
    setActingJobId(job.id)
    setMessage(null)
    try {
      const data = await apiJson<{ message: string }>(`/api/admin/jobs/${job.id}`, { method: 'PATCH', body: JSON.stringify({ status }) })
      setMessage({ tone: 'ok', text: data.message || 'Job updated.' })
      loadJobs()
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'Could not update the job' })
    } finally {
      setActingJobId(null)
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-[#E4E7F0]">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
          <div>
            <CardTitle className="text-lg text-[#0E0E23] flex items-center gap-2">
              <Briefcase className="h-5 w-5" /> Jobs &amp; Companies
            </CardTitle>
            <CardDescription>
              {subTab === 'jobs'
                ? 'Approve, reject or edit every posting. New company / recruiter posts wait here until you approve them.'
                : 'Correct the company overview and info that the public Find Jobs pages display.'}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant={subTab === 'jobs' ? 'default' : 'outline'}
              onClick={() => setSubTab('jobs')}
              className={subTab === 'jobs' ? 'bg-[#0E0E23] text-white hover:bg-[#0E0E23]/90' : 'border-[#E4E7F0] text-[#0E0E23]'}>
              <Briefcase className="h-3.5 w-3.5 mr-1" /> Jobs
            </Button>
            <Button size="sm" variant={subTab === 'companies' ? 'default' : 'outline'}
              onClick={() => setSubTab('companies')}
              className={subTab === 'companies' ? 'bg-[#0E0E23] text-white hover:bg-[#0E0E23]/90' : 'border-[#E4E7F0] text-[#0E0E23]'}>
              <Building2 className="h-3.5 w-3.5 mr-1" /> Companies
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {message && (
            <div className={`mb-3 rounded-lg border px-3 py-2 text-sm ${message.tone === 'ok' ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
              {message.text}
            </div>
          )}

          {subTab === 'jobs' ? (
            <>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-3">
                <div className="flex flex-wrap gap-1.5">
                  {(['DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED', 'ARCHIVED', 'all'] as const).map(s => (
                    <button key={s} onClick={() => setStatusFilter(s)}
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${statusFilter === s ? 'bg-[#0E0E23] text-white' : 'bg-[#F6F9FB] text-[#0E0E23] hover:bg-[#E4E7F0]'}`}>
                      {s === 'all' ? 'All' : JOB_STATUS_META[s].label}
                      {s !== 'all' && statusCounts[s] ? ` (${statusCounts[s]})` : ''}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7F839A]" />
                    <Input value={search} onChange={(e: ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
                      placeholder="Search title or company…" className="pl-8 h-9 w-48 text-sm border-[#E4E7F0]" />
                  </div>
                  <Button size="sm" variant="outline" onClick={loadJobs} className="border-[#E4E7F0]">
                    <RefreshCw className={`h-4 w-4 ${loadingJobs ? 'animate-spin' : ''}`} />
                  </Button>
                </div>
              </div>

              {jobs.length === 0 && !loadingJobs ? (
                <p className="text-sm text-[#7F839A] py-6 text-center">
                  {statusFilter === 'DRAFT' ? 'No postings waiting for approval.' : 'No jobs match this filter.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Job</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Salary</TableHead>
                        <TableHead>Posted</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {jobs.map(job => {
                        const title = plainText(job.title) || '(untitled posting)'
                        const company = plainText(job.corporate?.companyName)
                        const location = plainText(job.location)
                        return (
                          <TableRow key={job.id}>
                            <TableCell className="text-sm max-w-[280px]">
                              <p className="font-medium text-[#0E0E23] truncate" title={title}>{title}</p>
                              <p className="text-xs text-[#7F839A] truncate">
                                {company || '—'} · {job.applicationCount} application{job.applicationCount === 1 ? '' : 's'}
                                {job.postedBy?.role === 'RECRUITER' ? ' · via recruiter' : ''}
                              </p>
                            </TableCell>
                            <TableCell className="text-sm whitespace-nowrap max-w-[150px] truncate" title={job.isRemote ? 'Remote' : location}>
                              {job.isRemote ? 'Remote' : location || '—'}
                            </TableCell>
                            <TableCell className="text-sm capitalize whitespace-nowrap">{job.jobType}</TableCell>
                            <TableCell className="text-sm whitespace-nowrap">{salaryText(job)}</TableCell>
                            <TableCell className="text-xs text-[#7F839A] whitespace-nowrap">{shortDate(job.postedDate)}</TableCell>
                            <TableCell><StatusChip status={job.status} /></TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              <div className="flex justify-end gap-1">
                                {job.status === 'DRAFT' && (
                                  <>
                                    <Button size="icon" title="Approve and publish" aria-label="Approve and publish"
                                      onClick={() => setJobStatus(job, 'ACTIVE')} disabled={actingJobId === job.id}
                                      className="size-8 bg-[#0a7d43] hover:bg-[#0a7d43]/90 text-white">
                                      {actingJobId === job.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                                    </Button>
                                    <Button size="icon" variant="outline" title="Reject (archive)" aria-label="Reject"
                                      onClick={() => setJobStatus(job, 'ARCHIVED')} disabled={actingJobId === job.id}
                                      className="size-8 border-red-300 text-red-700 hover:bg-red-50">
                                      <XCircle className="h-4 w-4" />
                                    </Button>
                                  </>
                                )}
                                <Button size="icon" variant="outline" title="Edit job" aria-label="Edit job"
                                  onClick={() => setEditingJob(job)}
                                  className="size-8 border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]">
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button size="icon" variant="outline" title="Delete job" aria-label="Delete job"
                                  onClick={() => deleteJob(job)} disabled={deletingJobId === job.id}
                                  className="size-8 border-red-300 text-red-700 hover:bg-red-50">
                                  {deletingJobId === job.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                </Button>
                                <a href={`/jobs/${job.id}`} target="_blank" rel="noreferrer"
                                  className="inline-flex items-center justify-center size-8 rounded-md border border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                                  title="Open the public job page" aria-label="Open the public job page">
                                  <ExternalLink className="h-4 w-4" />
                                </a>
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex justify-end gap-2 mb-3">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#7F839A]" />
                  <Input value={companySearch} onChange={(e: ChangeEvent<HTMLInputElement>) => setCompanySearch(e.target.value)}
                    placeholder="Search company…" className="pl-8 h-9 w-48 text-sm border-[#E4E7F0]" />
                </div>
                <Button size="sm" variant="outline" onClick={loadCompanies} className="border-[#E4E7F0]">
                  <RefreshCw className={`h-4 w-4 ${loadingCompanies ? 'animate-spin' : ''}`} />
                </Button>
              </div>

              {companies.length === 0 && !loadingCompanies ? (
                <p className="text-sm text-[#7F839A] py-6 text-center">No companies yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Company</TableHead>
                        <TableHead>Industry</TableHead>
                        <TableHead>Size</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead>Verification</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {companies.map(c => {
                        const companyName = plainText(c.companyName) || '—'
                        const companyEmail = plainText(c.user?.email)
                        const industry = plainText(c.industry)
                        const companyLocation = plainText(c.location)
                        const docCount = c.documents?.length || 0
                        const verificationStatus = c.verificationStatus || (c.isVerified ? 'APPROVED' : 'NOT_SUBMITTED')
                        return (
                          <TableRow key={c.id}>
                            <TableCell className="text-sm max-w-[220px]">
                              <p className="font-medium text-[#0E0E23] truncate" title={companyName}>{companyName}</p>
                              <p className="text-xs text-[#7F839A] truncate">{companyEmail || '—'}</p>
                            </TableCell>
                            <TableCell className="text-sm whitespace-nowrap max-w-[150px] truncate" title={industry}>{industry || '—'}</TableCell>
                            <TableCell className="text-sm whitespace-nowrap">{c.companySize || '—'}</TableCell>
                            <TableCell className="text-sm whitespace-nowrap max-w-[150px] truncate" title={companyLocation}>{companyLocation || '—'}</TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1.5">
                                <VerificationChip status={verificationStatus} />
                                {docCount > 0 && <span className="text-[10px] text-[#7F839A]" title={`${docCount} documents uploaded`}>{docCount} doc{docCount === 1 ? '' : 's'}</span>}
                              </div>
                            </TableCell>
                            <TableCell className="text-right space-x-2 whitespace-nowrap">
                              <Button size="sm" variant="outline" onClick={() => setReviewingCompany(c)}
                                className="border-[#4d7cff] text-[#4d7cff] hover:bg-[#F6F9FB]">
                                <Eye className="h-3 w-3 mr-1" />Review
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setEditingCompany(c)}
                                className="border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]">
                                <Pencil className="h-3 w-3 mr-1" />Edit
                              </Button>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {editingJob && (
        <EditJobDialog
          job={editingJob}
          onClose={() => setEditingJob(null)}
          onSaved={msg => { setEditingJob(null); setMessage({ tone: 'ok', text: msg }); loadJobs() }}
        />
      )}
      {editingCompany && (
        <EditCompanyDialog
          company={editingCompany}
          onClose={() => setEditingCompany(null)}
          onSaved={msg => { setEditingCompany(null); setMessage({ tone: 'ok', text: msg }); loadCompanies() }}
        />
      )}
      {reviewingCompany && (
        <CompanyDocReviewDialog
          company={reviewingCompany}
          onClose={() => setReviewingCompany(null)}
          onSaved={msg => { setReviewingCompany(null); setMessage({ tone: 'ok', text: msg }); loadCompanies() }}
        />
      )}
    </div>
  )
}

// ─── Edit job dialog ──────────────────────────────────────────────

function EditJobDialog({ job, onClose, onSaved }: { job: AdminJob; onClose: () => void; onSaved: (message: string) => void }) {
  const [form, setForm] = useState({
    title: job.title,
    description: job.description,
    status: job.status,
    jobType: job.jobType,
    location: job.location || '',
    salaryMin: job.salaryMin != null ? String(job.salaryMin) : '',
    salaryMax: job.salaryMax != null ? String(job.salaryMax) : '',
    experienceMin: job.experienceMin != null ? String(job.experienceMin) : '',
    experienceMax: job.experienceMax != null ? String(job.experienceMax) : '',
    openings: String(job.openings ?? 1),
    skills: job.skills || '',
    contactEmail: job.contactEmail || '',
    contactPhone: job.contactPhone || '',
    applyUrl: job.applyUrl || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }))

  async function save() {
    if (!form.title.trim()) { setError('The job title is required'); return }
    setSaving(true); setError('')
    try {
      const body: Record<string, unknown> = {
        title: form.title,
        description: form.description,
        status: form.status,
        jobType: form.jobType,
        location: form.location,
        skills: form.skills,
        contactEmail: form.contactEmail || null,
        contactPhone: form.contactPhone || null,
        applyUrl: form.applyUrl || null,
        salaryMin: form.salaryMin === '' ? null : Number(form.salaryMin),
        salaryMax: form.salaryMax === '' ? null : Number(form.salaryMax),
        experienceMin: form.experienceMin === '' ? null : Number(form.experienceMin),
        experienceMax: form.experienceMax === '' ? null : Number(form.experienceMax),
        openings: Number(form.openings) || 1,
      }
      const data = await apiJson<{ message: string }>(`/api/admin/jobs/${job.id}`, { method: 'PATCH', body: JSON.stringify(body) })
      onSaved(data.message || 'Job updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the changes')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[#0E0E23]">Edit job — {plainText(job.corporate?.companyName) || 'unknown company'}</DialogTitle>
          <DialogDescription>
            Approve it (status → Active) to publish it on the portal, or reject it (status → Rejected).
          </DialogDescription>
        </DialogHeader>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-medium text-[#0E0E23]">Job title *</Label>
            <Input value={form.title} onChange={set('title')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Status</Label>
            <select value={form.status} onChange={(e: ChangeEvent<HTMLSelectElement>) => setForm(p => ({ ...p, status: e.target.value }))}
              className="w-full h-9 rounded-md border border-[#E4E7F0] bg-white px-3 text-sm">
              {Object.entries(JOB_STATUS_META).map(([value, meta]) => (
                <option key={value} value={value}>{meta.label}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Job type</Label>
            <select value={form.jobType} onChange={(e: ChangeEvent<HTMLSelectElement>) => setForm(p => ({ ...p, jobType: e.target.value }))}
              className="w-full h-9 rounded-md border border-[#E4E7F0] bg-white px-3 text-sm">
              {JOB_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Location</Label>
            <Input value={form.location} onChange={set('location')} className="text-sm" placeholder="Hyderabad" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Openings</Label>
            <Input type="number" min={1} value={form.openings} onChange={set('openings')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Salary min (LPA)</Label>
            <Input type="number" min={0} value={form.salaryMin} onChange={set('salaryMin')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Salary max (LPA)</Label>
            <Input type="number" min={0} value={form.salaryMax} onChange={set('salaryMax')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Min experience (years)</Label>
            <Input type="number" min={0} value={form.experienceMin} onChange={set('experienceMin')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Max experience (years)</Label>
            <Input type="number" min={0} value={form.experienceMax} onChange={set('experienceMax')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Contact e-mail</Label>
            <Input type="email" value={form.contactEmail} onChange={set('contactEmail')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Contact phone</Label>
            <Input value={form.contactPhone} onChange={set('contactPhone')} className="text-sm" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-medium text-[#0E0E23]">Apply URL</Label>
            <Input value={form.applyUrl} onChange={set('applyUrl')} className="text-sm" placeholder="https://company.com/careers" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-medium text-[#0E0E23]">Skills (comma-separated)</Label>
            <Input value={form.skills} onChange={set('skills')} className="text-sm" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-medium text-[#0E0E23]">Description</Label>
            <Textarea value={form.description} onChange={set('description')} className="min-h-[110px] text-sm" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Edit company dialog ──────────────────────────────────────────

function EditCompanyDialog({ company, onClose, onSaved }: { company: AdminCompany; onClose: () => void; onSaved: (message: string) => void }) {
  const [form, setForm] = useState({
    companyName: company.companyName,
    industry: company.industry || '',
    companySize: company.companySize || '',
    website: company.website || '',
    description: company.description || '',
    location: company.location || '',
    foundedYear: company.foundedYear != null ? String(company.foundedYear) : '',
    linkedInUrl: company.linkedInUrl || '',
    contactEmail: company.contactEmail || '',
    contactPhone: company.contactPhone || '',
    isVerified: company.isVerified,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }))

  async function save() {
    if (!form.companyName.trim()) { setError('The company name is required'); return }
    setSaving(true); setError('')
    try {
      const body: Record<string, unknown> = {
        companyName: form.companyName,
        industry: form.industry || null,
        companySize: form.companySize || null,
        website: form.website || null,
        description: form.description || null,
        location: form.location || null,
        foundedYear: form.foundedYear === '' ? null : Number(form.foundedYear),
        linkedInUrl: form.linkedInUrl || null,
        contactEmail: form.contactEmail || null,
        contactPhone: form.contactPhone || null,
        isVerified: form.isVerified,
      }
      const data = await apiJson<{ message: string }>(`/api/admin/companies/${company.id}`, { method: 'PATCH', body: JSON.stringify(body) })
      onSaved(data.message || 'Company updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the changes')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[#0E0E23]">Edit company — {plainText(company.companyName)}</DialogTitle>
          <DialogDescription>
            These fields are the live company overview / info shown on the public Find Jobs pages.
          </DialogDescription>
        </DialogHeader>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-medium text-[#0E0E23]">Company name *</Label>
            <Input value={form.companyName} onChange={set('companyName')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Industry</Label>
            <Input value={form.industry} onChange={set('industry')} className="text-sm" placeholder="Information Technology" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Company size</Label>
            <select value={form.companySize} onChange={(e: ChangeEvent<HTMLSelectElement>) => setForm(p => ({ ...p, companySize: e.target.value }))}
              className="w-full h-9 rounded-md border border-[#E4E7F0] bg-white px-3 text-sm">
              <option value="">Not disclosed</option>
              {COMPANY_SIZES.map(s => <option key={s} value={s}>{s} employees</option>)}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Website</Label>
            <Input value={form.website} onChange={set('website')} className="text-sm" placeholder="https://company.com" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Location</Label>
            <Input value={form.location} onChange={set('location')} className="text-sm" placeholder="Hyderabad" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Founded year</Label>
            <Input type="number" min={1800} max={2100} value={form.foundedYear} onChange={set('foundedYear')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">LinkedIn URL</Label>
            <Input value={form.linkedInUrl} onChange={set('linkedInUrl')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Contact e-mail</Label>
            <Input type="email" value={form.contactEmail} onChange={set('contactEmail')} className="text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Contact phone</Label>
            <Input value={form.contactPhone} onChange={set('contactPhone')} className="text-sm" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-medium text-[#0E0E23]">Company overview</Label>
            <Textarea value={form.description} onChange={set('description')} className="min-h-[90px] text-sm"
              placeholder="What the company does — shown as the overview on the job pages." />
          </div>
          <label className="flex items-center gap-2 sm:col-span-2 text-sm text-[#0E0E23] cursor-pointer">
            <input type="checkbox" checked={form.isVerified} onChange={(e: ChangeEvent<HTMLInputElement>) => setForm(p => ({ ...p, isVerified: e.target.checked }))} />
            Verified company (shows the verified badge on the portal)
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
