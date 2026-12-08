'use client'

/**
 * Admin → Data Sourcing
 *
 * Two flows, driven entirely from this screen:
 *  1. Job posts — paste a link from Instagram / Facebook / LinkedIn / any page
 *     (or paste the post text when the platform hides it behind a login wall),
 *     review the extracted facts, save the lead, convert it into a corporate
 *     account + recruiter account + a live job, and send the invite e-mail
 *     from the configured sender (Admin → Email & SMTP).
 *  2. Resumes — upload resume files, review the parsed candidate facts,
 *     create the job-seeker account and send the welcome e-mail.
 */

import { apiJson, getAuthToken } from '@/lib/api-client'
import { Fragment, useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  AlertTriangle, Building2, CheckCircle2, Download, Eye, Globe, GraduationCap, ImagePlus, Loader2,
  Mail, Pencil, RefreshCw, Send, Trash2, Upload, Wand2,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────

interface ExtractedJob {
  companyName: string
  jobRoles: string
  experienceMin: number | null
  experienceMax: number | null
  contactPerson: string
  contactEmail: string
  contactPhone: string
  location: string
  salary: string
  jobDescription: string
  found: string[]
}

interface ExtractResponse {
  platform: string
  method: string
  warnings: string[]
  extracted: ExtractedJob
  rawText: string
  sourceUrl?: string
}

interface Lead {
  id: string
  kind: string
  sourcePlatform: string
  sourceUrl: string | null
  companyName: string | null
  jobRoles: string | null
  experienceMin: number | null
  experienceMax: number | null
  contactPerson: string | null
  contactEmail: string | null
  contactPhone: string | null
  candidateName: string | null
  location: string | null
  jobDescription: string | null
  salary: string | null
  status: string
  statusNote: string | null
  emailSent: boolean
  emailSentAt: string | null
  createdAt: string
}

interface Credential {
  label: string
  email: string
  tempPassword: string
}

interface ResumeUploadResult {
  leadId?: string
  fileName: string
  name?: string
  email?: string | null
  phone?: string | null
  title?: string | null
  status: string
  error?: string
  parseWarning?: string | null
}

const emptyExtracted: ExtractedJob = {
  companyName: '', jobRoles: '', experienceMin: null, experienceMax: null,
  contactPerson: '', contactEmail: '', contactPhone: '', location: '', salary: '',
  jobDescription: '', found: [],
}

function StatusBadge({ status, emailSent }: { status: string; emailSent?: boolean }) {
  const map: Record<string, { bg: string; fg: string; label: string }> = {
    pending: { bg: '#FEF3C7', fg: '#92400E', label: 'Pending' },
    converted: { bg: '#D1FAE5', fg: '#065F46', label: 'Converted' },
    rejected: { bg: '#F3F4F6', fg: '#6B7280', label: 'Rejected' },
    ready: { bg: '#D1FAE5', fg: '#065F46', label: 'Ready' },
    'needs-email': { bg: '#FEF3C7', fg: '#92400E', label: 'Needs e-mail' },
    failed: { bg: '#FEE2E2', fg: '#991B1B', label: 'Failed' },
  }
  const cfg = map[status] || map.pending
  return (
    <span className="inline-flex items-center gap-1">
      <Badge className="border-0 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: cfg.bg, color: cfg.fg }}>
        {cfg.label}
      </Badge>
      {emailSent && (
        <Badge className="border-0 rounded-full px-2 py-0.5 text-[10px] font-semibold" style={{ backgroundColor: '#DBEAFE', color: '#1E40AF' }}>
          <Mail className="h-3 w-3 mr-0.5" />E-mailed
        </Badge>
      )}
    </span>
  )
}

// ─── Component ────────────────────────────────────────────────────

export function DataSourcingView() {
  const [tab, setTab] = useState('jobs')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0E0E23]">Data Sourcing</h1>
        <p className="text-sm text-[#7F839A] mt-1">
          Turn job posts shared on Instagram, Facebook, LinkedIn or any site into company &amp; recruiter
          accounts with a live job — and resumes into job-seeker accounts. Posts whose details live inside
          the picture can be uploaded as an image — a vision model reads them. No post or file at hand? Type
          the details manually. Invite e-mails go out from the sender configured under Admin → Email &amp; SMTP.
        </p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="bg-white border border-[#E4E7F0]">
          <TabsTrigger value="jobs" className="flex items-center gap-2"><Building2 className="h-4 w-4" />Job Posts</TabsTrigger>
          <TabsTrigger value="resumes" className="flex items-center gap-2"><GraduationCap className="h-4 w-4" />Resumes</TabsTrigger>
        </TabsList>
        <TabsContent value="jobs"><JobPostsTab /></TabsContent>
        <TabsContent value="resumes"><ResumesTab /></TabsContent>
      </Tabs>
    </div>
  )
}

// ─── Job Posts tab ────────────────────────────────────────────────

function JobPostsTab() {
  const [url, setUrl] = useState('')
  const [pasteText, setPasteText] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])
  const [extracted, setExtracted] = useState<ExtractedJob | null>(null)
  const [rawText, setRawText] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [platform, setPlatform] = useState('')
  const [saving, setSaving] = useState(false)
  const [leads, setLeads] = useState<Lead[]>([])
  const [loadingLeads, setLoadingLeads] = useState(false)
  const [convertingId, setConvertingId] = useState<string | null>(null)
  const [mailingId, setMailingId] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<{ title: string; items: Credential[]; note?: string } | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [extractingImage, setExtractingImage] = useState(false)
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null)
  const [editing, setEditing] = useState<Lead | null>(null)
  const [viewing, setViewing] = useState<Lead | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [scraping, setScraping] = useState(false)
  const imageInput = useRef<HTMLInputElement>(null)
  const messageRef = useRef<HTMLDivElement>(null)

  const loadLeads = useCallback(async () => {
    setLoadingLeads(true)
    try {
      const data = await apiJson<{ leads: Lead[] }>('/api/admin/sourcing/leads?kind=job&take=100')
      setLeads(data.leads)
    } catch { /* the RoleGuard handles session expiry */ } finally {
      setLoadingLeads(false)
    }
  }, [])

  useEffect(() => { loadLeads() }, [loadLeads])

  /** Errors show in the banner at the top (scrolled into view) and right under the failing lead. */
  function showError(text: string, leadId?: string) {
    setMessage({ tone: 'error', text })
    setRowError(leadId ? { id: leadId, text } : null)
    setTimeout(() => messageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  async function extractFromImage(files: FileList | null) {
    const file = files && files[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return showError('Image is larger than 5 MB — crop it or take a smaller screenshot')
    setExtractingImage(true); setMessage(null); setWarnings([]); setRowError(null)
    try {
      const form = new FormData()
      form.append('file', file)
      if (url.trim()) form.append('sourceUrl', url.trim())
      const res = await fetch('/api/admin/sourcing/extract-image', {
        method: 'POST',
        headers: { Authorization: `Bearer ${await bearerToken()}` },
        body: form,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Could not read the image')
      applyExtract(data as ExtractResponse, url.trim())
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not read the image')
    } finally {
      setExtractingImage(false)
      if (imageInput.current) imageInput.current.value = ''
    }
  }

  async function extractFromUrl() {
    if (!url.trim()) return showError('Enter the post URL first')
    setExtracting(true); setMessage(null); setWarnings([]); setRowError(null)
    try {
      const data = await apiJson<ExtractResponse>('/api/admin/sourcing/fetch', {
        method: 'POST', body: JSON.stringify({ url: url.trim() }),
      })
      applyExtract(data, url.trim())
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not scrape that URL')
    } finally { setExtracting(false) }
  }

  async function extractFromText() {
    if (pasteText.trim().length < 10) return showError('Paste the post text first')
    setExtracting(true); setMessage(null); setWarnings([]); setRowError(null)
    try {
      const data = await apiJson<ExtractResponse>('/api/admin/sourcing/extract', {
        method: 'POST', body: JSON.stringify({ text: pasteText, sourceUrl: url.trim() }),
      })
      applyExtract(data, url.trim())
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not read that text')
    } finally { setExtracting(false) }
  }

  function applyExtract(data: ExtractResponse, link: string) {
    setExtracted(data.extracted)
    setRawText(data.rawText || '')
    setSourceUrl(link)
    setPlatform(data.platform)
    setWarnings(data.warnings || [])
    setMessage({ tone: 'ok', text: `Facts extracted (${data.method}). Review every field, then save the lead.` })
  }

  async function saveLead() {
    if (!extracted) return
    setSaving(true); setMessage(null); setRowError(null)
    try {
      await apiJson('/api/admin/sourcing/leads', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'job', sourcePlatform: platform || 'manual', sourceUrl: sourceUrl || null,
          rawText, scrapeData: JSON.stringify(extracted), ...extracted,
        }),
      })
      setMessage({ tone: 'ok', text: 'Lead saved — convert it when the details look right.' })
      setExtracted(null); setPasteText(''); setUrl(''); setSourceUrl(''); setPlatform('')
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not save the lead')
    } finally { setSaving(false) }
  }

  async function convertLead(lead: Lead) {
    setConvertingId(lead.id); setMessage(null); setRowError(null)
    try {
      const data = await apiJson<{ corporate: Credential; recruiter: Credential | null; jobTitle: string; jobId: string; recruiterEmailNote?: string }>(
        `/api/admin/sourcing/leads/${lead.id}/convert`, { method: 'POST' }
      )
      const items: Credential[] = [{ label: 'Corporate', email: data.corporate.email, tempPassword: data.corporate.tempPassword }]
      if (data.recruiter) items.push({ label: 'Recruiter', email: data.recruiter.email, tempPassword: data.recruiter.tempPassword })
      setCredentials({
        title: `Accounts created for ${lead.companyName || lead.contactEmail}`,
        items,
        note: data.recruiterEmailNote,
      })
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Conversion failed — the details above explain what to fix', lead.id)
    } finally { setConvertingId(null) }
  }

  // ── bulk actions + job-board fetch ────────────────────────────────
  function toggleSelect(id: string) {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }
  const allSelected = leads.length > 0 && leads.every(l => selectedIds.includes(l.id))
  function selectAll() {
    setSelectedIds(allSelected ? [] : leads.map(l => l.id))
  }
  async function runBulk(endpoint: 'bulk-convert' | 'bulk-email') {
    if (selectedIds.length === 0) return
    setBulkBusy(true); setMessage(null)
    try {
      const data = await apiJson<{ ok: boolean; message: string; error?: string; notConfigured?: boolean; results?: { id: string; ok: boolean; message: string }[]; items?: { id: string; ok: boolean; message: string }[] }>(
        `/api/admin/sourcing/leads/${endpoint}`, { method: 'POST', body: JSON.stringify({ ids: selectedIds }) })
      if (!data.ok && data.error) throw new Error(data.error)
      const fails = [...(data.results || []), ...(data.items || [])].filter(r => !r.ok)
      setMessage({
        tone: 'ok',
        text: data.message + (fails.length ? ` Issues: ${fails.slice(0, 3).map(f => f.message).join('; ')}${fails.length > 3 ? '…' : ''}` : ''),
      })
      setSelectedIds([])
      loadLeads()
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'The bulk action failed' })
    } finally {
      setBulkBusy(false)
    }
  }
  async function scrapeBoards() {
    setScraping(true); setMessage(null)
    try {
      const data = await apiJson<{ ok: boolean; message: string; error?: string }>(
        '/api/admin/sourcing/scrape', { method: 'POST', body: JSON.stringify({}) })
      if (!data.ok && data.error) throw new Error(data.error)
      setMessage({ tone: 'ok', text: data.message })
      loadLeads()
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'The job-board fetch failed' })
    } finally {
      setScraping(false)
    }
  }

  async function sendEmail(lead: Lead, kind: 'company' | 'candidate') {
    setMailingId(lead.id); setMessage(null); setRowError(null)
    try {
      const data = await apiJson<{ message: string; credentials: Credential[] }>(
        `/api/admin/sourcing/leads/${lead.id}/send-email`,
        { method: 'POST', body: JSON.stringify({ kind: lead.kind === 'resume' ? 'candidate' : kind }) }
      )
      setCredentials({ title: 'E-mail sent', items: data.credentials || [], note: data.message })
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not send the e-mail', lead.id)
    } finally { setMailingId(null) }
  }

  async function deleteLead(lead: Lead) {
    if (!window.confirm(`Delete the ${lead.kind === 'resume' ? 'resume lead' : 'lead for ' + (lead.companyName || 'this post')}? This cannot be undone.`)) return
    try {
      await apiJson(`/api/admin/sourcing/leads/${lead.id}`, { method: 'DELETE' })
      setRowError(null)
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not delete the lead', lead.id)
    }
  }

  const field = (label: string, key: keyof ExtractedJob, placeholder = '', type = 'text') => (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-[#0E0E23]">
        {label}
        {extracted?.found.includes(key) && <span className="ml-1.5 text-[10px] text-emerald-600 font-semibold">auto</span>}
      </Label>
      {key === 'jobDescription' ? (
        <Textarea
          value={String(extracted?.[key] ?? '')}
          onChange={e => setExtracted(prev => prev && { ...prev, jobDescription: e.target.value })}
          placeholder={placeholder}
          className="min-h-[80px] text-sm"
        />
      ) : (
        <Input
          type={type}
          value={String(extracted?.[key] ?? '')}
          onChange={e => setExtracted(prev => prev && { ...prev, [key]: type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value } as ExtractedJob)}
          placeholder={placeholder}
          className="text-sm"
        />
      )}
    </div>
  )

  return (
    <div className="space-y-6">
      {message && (
        <div ref={messageRef} className={`rounded-lg border px-4 py-3 text-sm ${message.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {message.text}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#0E0E23]"><Globe className="h-5 w-5" />Source a job post</CardTitle>
          <CardDescription>
            Paste a link (Instagram, Facebook, LinkedIn, careers page…). If the platform hides the post behind a
            login wall, copy the post text and extract from it instead — that always works.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <Input
              value={url} onChange={e => setUrl(e.target.value)}
              placeholder="https://www.linkedin.com/posts/… or https://instagram.com/p/…"
              className="text-sm flex-1"
            />
            <Button onClick={extractFromUrl} disabled={extracting} className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
              {extracting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Wand2 className="h-4 w-4 mr-2" />}
              Fetch &amp; Extract
            </Button>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium text-[#0E0E23]">…or paste the post text</Label>
            <Textarea
              value={pasteText} onChange={e => setPasteText(e.target.value)}
              placeholder={'Hiring: React Developer (2-4 years)\nCompany: Acme Technologies, Pune\nContact: Ramesh Kumar — 9876543210, hr@acme.com\n…'}
              className="min-h-[120px] text-sm"
            />
            <Button onClick={extractFromText} disabled={extracting} variant="outline" className="border-[#0E0E23] text-[#0E0E23] hover:bg-[#0E0E23]/5">
              {extracting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Wand2 className="h-4 w-4 mr-2" />}
              Extract from Text
            </Button>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium text-[#0E0E23]">…or upload the post image — Instagram posts often carry the details inside the picture</Label>
            <input
              ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={e => extractFromImage(e.target.files)} className="hidden"
            />
            <button
              type="button" onClick={() => imageInput.current?.click()} disabled={extracting || extractingImage}
              className="w-full rounded-xl border-2 border-dashed border-[#C7D2E5] bg-[#F6F9FB] hover:border-[#4d7cff] hover:bg-[#eef2fb] transition-colors py-6 flex flex-col items-center justify-center gap-2 text-[#0E0E23]"
            >
              {extractingImage ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}
              <span className="text-sm font-medium">{extractingImage ? 'Reading the image…' : 'Click to choose the post image'}</span>
              <span className="text-xs text-[#7F839A]">A vision model reads the details from the screenshot — review them below, then save the lead</span>
            </button>
          </div>
          <div className="flex justify-center border-t border-[#E4E7F0] pt-3">
            <Button
              variant="outline" size="sm" disabled={extracting || extractingImage}
              onClick={() => { setExtracted({ ...emptyExtracted }); setPlatform('manual'); setSourceUrl(''); setRawText(''); setWarnings([]); setMessage(null); setRowError(null) }}
              className="border-[#0E0E23] text-[#0E0E23] hover:bg-[#0E0E23]/5"
            >
              <Pencil className="h-4 w-4 mr-2" />
              Or type the details manually — no post needed
            </Button>
          </div>
          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 space-y-1">
              {warnings.map((w, i) => (
                <p key={i} className="flex items-start gap-2"><AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />{w}</p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {extracted && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-[#0E0E23]"><Building2 className="h-5 w-5" />{platform === 'manual' ? 'Manual entry — type the details' : 'Extracted details — review & correct'}</CardTitle>
            <CardDescription>
              {platform === 'manual'
                ? 'Type the company, contact e-mail, number and requirement yourself, then save it as a lead — conversion works the same way.'
                : <>Fields marked <span className="text-emerald-600 font-semibold">auto</span> were read from the post; everything else is waiting for you.</>}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {field('Company name', 'companyName', 'Acme Technologies')}
              {field('Role(s) / designation(s)', 'jobRoles', 'React Developer, Frontend Developer')}
              {field('Contact person', 'contactPerson', 'Ramesh Kumar')}
              {field('Contact e-mail', 'contactEmail', 'hr@acme.com', 'email')}
              {field('Contact number', 'contactPhone', '+91 98765 43210')}
              {field('Location', 'location', 'Pune')}
              {field('Min experience (years)', 'experienceMin', '2', 'number')}
              {field('Max experience (years)', 'experienceMax', '4', 'number')}
              {field('Salary (as posted)', 'salary', '4-6 LPA')}
            </div>
            {field('Requirement description', 'jobDescription', 'The full requirement text…')}
            <div className="flex justify-end">
              <Button onClick={saveLead} disabled={saving} className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
                {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
                Save as Lead
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-[#0E0E23]"><Building2 className="h-5 w-5" />Saved job leads</CardTitle>
            <CardDescription>Convert a lead to create the corporate + recruiter accounts and the live job.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={scrapeBoards} disabled={scraping}
              className="border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
              title="Fetch live postings from the free job boards (Arbeitnow + Remotive) into the leads table">
              {scraping ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Globe className="h-4 w-4 mr-1" />}
              Fetch from job boards
            </Button>
            <Button variant="outline" size="sm" onClick={loadLeads} className="border-[#E4E7F0]">
              <RefreshCw className={`h-4 w-4 ${loadingLeads ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {selectedIds.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#E4E7F0] bg-[#F6F9FB] px-3 py-2">
              <span className="text-sm font-medium text-[#0E0E23]">{selectedIds.length} selected</span>
              <Button size="sm" onClick={() => runBulk('bulk-convert')} disabled={bulkBusy}
                className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
                {bulkBusy ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                Convert selected
              </Button>
              <Button size="sm" variant="outline" onClick={() => runBulk('bulk-email')} disabled={bulkBusy}
                className="border-[#0E0E23] text-[#0E0E23] hover:bg-[#0E0E23]/5">
                {bulkBusy ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Send className="h-3 w-3 mr-1" />}
                Send emails selected
              </Button>
              <button onClick={() => setSelectedIds([])} className="text-xs text-[#7F839A] underline">Clear selection</button>
            </div>
          )}
          {leads.length === 0 && !loadingLeads ? (
            <p className="text-sm text-[#7F839A] py-6 text-center">No job leads yet — source the first post above or fetch from the job boards.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8">
                      <input type="checkbox" checked={allSelected} onChange={selectAll} aria-label="Select all job leads" className="h-3.5 w-3.5 accent-[#0E0E23]" />
                    </TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Role(s)</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Exp.</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leads.map(lead => (
                    <Fragment key={lead.id}>
                      <TableRow>
                      <TableCell>
                        <input type="checkbox" checked={selectedIds.includes(lead.id)} onChange={() => toggleSelect(lead.id)}
                          aria-label={`Select the lead from ${lead.companyName || lead.contactEmail || 'unknown'}`} className="h-3.5 w-3.5 accent-[#0E0E23]" />
                      </TableCell>
                        <TableCell className="text-sm font-medium text-[#0E0E23]">
                          {lead.companyName || '—'}
                          {lead.sourceUrl && (
                            <a href={lead.sourceUrl} target="_blank" rel="noreferrer" className="block text-xs text-[#4d7cff] underline truncate max-w-[180px]">{lead.sourceUrl}</a>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">{lead.jobRoles || '—'}</TableCell>
                        <TableCell className="text-sm">
                          <div>{lead.contactPerson || '—'}</div>
                          <div className="text-xs text-[#7F839A]">{lead.contactEmail || 'no e-mail'}</div>
                          <div className="text-xs text-[#7F839A]">{lead.contactPhone || ''}</div>
                        </TableCell>
                        <TableCell className="text-sm">{lead.experienceMin ?? '—'}{lead.experienceMax != null ? `–${lead.experienceMax}` : ''}</TableCell>
                        <TableCell><StatusBadge status={lead.status} emailSent={lead.emailSent} /></TableCell>
                        <TableCell className="text-right space-x-2">
                          {(lead.status === 'pending' || lead.status === 'converted') && (
                            <Button size="sm" variant="outline" onClick={() => { setRowError(null); setEditing(lead) }}
                              className="border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]">
                              <Pencil className="h-3 w-3 mr-1" />Edit
                            </Button>
                          )}
                          {lead.status === 'converted' && (
                            <Button size="sm" variant="outline" onClick={() => setViewing(lead)}
                              className="border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]">
                              <Eye className="h-3 w-3 mr-1" />View
                            </Button>
                          )}
                          {lead.status === 'pending' ? (
                            <Button size="sm" onClick={() => convertLead(lead)} disabled={convertingId === lead.id}
                              className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
                              {convertingId === lead.id ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                              Convert
                            </Button>
                          ) : lead.status === 'converted' ? (
                            <Button size="sm" onClick={() => sendEmail(lead, 'company')} disabled={mailingId === lead.id}
                              variant="outline" className="border-[#0E0E23] text-[#0E0E23] hover:bg-[#0E0E23]/5">
                              {mailingId === lead.id ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Send className="h-3 w-3 mr-1" />}
                              Send Email
                            </Button>
                          ) : null}
                          <Button size="sm" variant="ghost" onClick={() => deleteLead(lead)} className="text-red-600 hover:text-red-700 hover:bg-red-50">
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {rowError?.id === lead.id && (
                        <TableRow className="hover:bg-red-50/50">
                          <TableCell colSpan={7} className="bg-red-50/60 border-red-100">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-1">
                              <p className="text-xs text-red-700 flex items-start gap-2">
                                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                                {rowError.text}
                              </p>
                              {lead.status === 'pending' && (
                                <Button size="sm" variant="outline" onClick={() => { setRowError(null); setEditing(lead) }}
                                  className="border-red-300 text-red-700 hover:bg-red-100 flex-shrink-0">
                                  <Pencil className="h-3 w-3 mr-1" />Edit &amp; fix
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <CredentialsDialog credentials={credentials} onClose={() => setCredentials(null)} />
      {editing && (
        <EditLeadDialog
          lead={editing}
          onClose={() => setEditing(null)}
          onSaved={msg => { setEditing(null); setMessage({ tone: 'ok', text: msg }); setRowError(null); loadLeads() }}
        />
      )}
      {viewing && <ViewLeadDialog lead={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}

// ─── Resumes tab ──────────────────────────────────────────────────

function ResumesTab() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [results, setResults] = useState<ResumeUploadResult[]>([])
  const [leads, setLeads] = useState<Lead[]>([])
  const [loadingLeads, setLoadingLeads] = useState(false)
  const [convertingId, setConvertingId] = useState<string | null>(null)
  const [mailingId, setMailingId] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<{ title: string; items: Credential[]; note?: string } | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null)
  const [editing, setEditing] = useState<Lead | null>(null)
  const [viewing, setViewing] = useState<Lead | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const messageRef = useRef<HTMLDivElement>(null)
  const emptyManualResume = {
    candidateName: '', contactEmail: '', contactPhone: '', location: '',
    title: '', currentCompany: '', skills: '', education: '', experienceYears: '', summary: '',
  }
  const [manualResume, setManualResume] = useState(emptyManualResume)
  const [savingManual, setSavingManual] = useState(false)

  async function saveManualResume() {
    setSavingManual(true); setMessage(null); setRowError(null)
    try {
      const rawText = [
        manualResume.summary,
        manualResume.currentCompany ? `Current company: ${manualResume.currentCompany}` : '',
        manualResume.skills ? `Skills: ${manualResume.skills}` : '',
        manualResume.education ? `Education: ${manualResume.education}` : '',
        manualResume.experienceYears ? `Experience: ${manualResume.experienceYears} years` : '',
      ].filter(Boolean).join('\n')
      await apiJson('/api/admin/sourcing/leads', {
        method: 'POST',
        body: JSON.stringify({
          kind: 'resume', sourcePlatform: 'manual', sourceUrl: null, rawText,
          candidateName: manualResume.candidateName, contactEmail: manualResume.contactEmail,
          contactPhone: manualResume.contactPhone, location: manualResume.location,
          scrapeData: JSON.stringify({
            name: manualResume.candidateName, title: manualResume.title, company: manualResume.currentCompany,
            summary: manualResume.summary, education: manualResume.education, skills: manualResume.skills,
            experienceYears: Number(manualResume.experienceYears) || 0, source: 'Manual entry',
          }),
        }),
      })
      setMessage({ tone: 'ok', text: 'Candidate saved as a lead — convert it below to create the job-seeker account.' })
      setManualResume(emptyManualResume)
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not save the candidate')
    } finally { setSavingManual(false) }
  }

  const loadLeads = useCallback(async () => {
    setLoadingLeads(true)
    try {
      const data = await apiJson<{ leads: Lead[] }>('/api/admin/sourcing/leads?kind=resume&take=100')
      setLeads(data.leads)
    } catch { /* the RoleGuard handles session expiry */ } finally {
      setLoadingLeads(false)
    }
  }, [])

  useEffect(() => { loadLeads() }, [loadLeads])

  /** Errors show in the banner at the top (scrolled into view) and right under the failing lead. */
  function showError(text: string, leadId?: string) {
    setMessage({ tone: 'error', text })
    setRowError(leadId ? { id: leadId, text } : null)
    setTimeout(() => messageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  async function uploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    setUploading(true); setMessage(null); setResults([]); setRowError(null)
    try {
      const form = new FormData()
      for (const file of Array.from(files).slice(0, 50)) form.append('files', file)
      const res = await fetch('/api/admin/sourcing/resume', {
        method: 'POST',
        headers: { Authorization: `Bearer ${await bearerToken()}` },
        body: form,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Upload failed')
      setResults(data.results || [])
      setMessage({ tone: 'ok', text: data.message })
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function convertLead(lead: Lead) {
    setConvertingId(lead.id); setMessage(null); setRowError(null)
    try {
      const data = await apiJson<{ candidate: Credential; resumeStored: boolean }>(
        `/api/admin/sourcing/leads/${lead.id}/convert`, { method: 'POST' }
      )
      setCredentials({
        title: `Job-seeker account created for ${lead.candidateName || lead.contactEmail}`,
        items: [data.candidate],
        note: data.resumeStored ? 'The parsed resume was stored on the candidate profile.' : undefined,
      })
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not create the account — fix the details and try again', lead.id)
    } finally { setConvertingId(null) }
  }

  // ── bulk actions ──────────────────────────────────────────────────
  function toggleSelect(id: string) {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }
  const allSelected = leads.length > 0 && leads.every(l => selectedIds.includes(l.id))
  function selectAll() {
    setSelectedIds(allSelected ? [] : leads.map(l => l.id))
  }
  async function runBulk(endpoint: 'bulk-convert' | 'bulk-email') {
    if (selectedIds.length === 0) return
    setBulkBusy(true); setMessage(null)
    try {
      const data = await apiJson<{ ok: boolean; message: string; error?: string; notConfigured?: boolean; results?: { id: string; ok: boolean; message: string }[]; items?: { id: string; ok: boolean; message: string }[] }>(
        `/api/admin/sourcing/leads/${endpoint}`, { method: 'POST', body: JSON.stringify({ ids: selectedIds }) })
      if (!data.ok && data.error) throw new Error(data.error)
      const fails = [...(data.results || []), ...(data.items || [])].filter(r => !r.ok)
      setMessage({
        tone: 'ok',
        text: data.message + (fails.length ? ` Issues: ${fails.slice(0, 3).map(f => f.message).join('; ')}${fails.length > 3 ? '…' : ''}` : ''),
      })
      setSelectedIds([])
      loadLeads()
    } catch (err) {
      setMessage({ tone: 'error', text: err instanceof Error ? err.message : 'The bulk action failed' })
    } finally {
      setBulkBusy(false)
    }
  }

  async function sendEmail(lead: Lead) {
    setMailingId(lead.id); setMessage(null); setRowError(null)
    try {
      const data = await apiJson<{ message: string; credentials: Credential[] }>(
        `/api/admin/sourcing/leads/${lead.id}/send-email`,
        { method: 'POST', body: JSON.stringify({ kind: 'candidate' }) }
      )
      setCredentials({ title: 'Welcome e-mail sent', items: data.credentials || [], note: data.message })
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not send the e-mail', lead.id)
    } finally { setMailingId(null) }
  }

  async function deleteLead(lead: Lead) {
    if (!window.confirm(`Delete the resume lead for ${lead.candidateName || lead.contactEmail || 'this candidate'}?`)) return
    try {
      await apiJson(`/api/admin/sourcing/leads/${lead.id}`, { method: 'DELETE' })
      setRowError(null)
      loadLeads()
    } catch (err: unknown) {
      showError(err instanceof Error ? err.message : 'Could not delete the lead', lead.id)
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <div ref={messageRef} className={`rounded-lg border px-4 py-3 text-sm ${message.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {message.text}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#0E0E23]"><Upload className="h-5 w-5" />Upload resumes</CardTitle>
          <CardDescription>
            .docx, .txt, .csv, text-layer .pdf, legacy .doc, resume images (.png/.jpg — Instagram posts, photos of CVs)
            — or a .zip of those (up to 50 files, 4 MB each). Each resume is parsed for the candidate&apos;s name,
            e-mail and phone and saved as a lead.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <input
            ref={fileInput} type="file" multiple accept=".docx,.doc,.txt,.csv,.pdf,.zip,.png,.jpg,.jpeg,.webp"
            onChange={e => uploadFiles(e.target.files)} className="hidden"
          />
          <button
            type="button" onClick={() => fileInput.current?.click()} disabled={uploading}
            className="w-full rounded-xl border-2 border-dashed border-[#C7D2E5] bg-[#F6F9FB] hover:border-[#4d7cff] hover:bg-[#eef2fb] transition-colors py-10 flex flex-col items-center justify-center gap-3 text-[#0E0E23]"
          >
            {uploading ? <Loader2 className="h-8 w-8 animate-spin" /> : <Upload className="h-8 w-8" />}
            <span className="text-sm font-medium">{uploading ? 'Parsing resumes…' : 'Click to choose resume files'}</span>
            <span className="text-xs text-[#7F839A]">Parsed candidates appear below — review, add anything that is missing with Edit, then create their accounts</span>
          </button>
          {results.length > 0 && (
            <div className="mt-4 space-y-2">
              {results.map((r, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-[#E4E7F0] bg-white px-4 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#0E0E23] truncate">{r.name || r.fileName}</p>
                    <p className="text-xs text-[#7F839A] truncate">{r.email || r.error || r.fileName}</p>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#0E0E23]"><Pencil className="h-5 w-5" />Or type the candidate manually</CardTitle>
          <CardDescription>
            No file? Type the name, e-mail and number yourself — the skills and experience are optional and
            land on the candidate&apos;s profile when you convert the lead.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Candidate name</Label>
              <Input value={manualResume.candidateName} onChange={e => setManualResume(p => ({ ...p, candidateName: e.target.value }))} placeholder="Priya Sharma" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">E-mail <span className="text-red-500">*</span></Label>
              <Input type="email" value={manualResume.contactEmail} onChange={e => setManualResume(p => ({ ...p, contactEmail: e.target.value }))} placeholder="priya@example.com" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Contact number</Label>
              <Input value={manualResume.contactPhone} onChange={e => setManualResume(p => ({ ...p, contactPhone: e.target.value }))} placeholder="+91 98765 43210" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Location</Label>
              <Input value={manualResume.location} onChange={e => setManualResume(p => ({ ...p, location: e.target.value }))} placeholder="Hyderabad" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Current role / headline</Label>
              <Input value={manualResume.title} onChange={e => setManualResume(p => ({ ...p, title: e.target.value }))} placeholder="React Developer" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Current company</Label>
              <Input value={manualResume.currentCompany} onChange={e => setManualResume(p => ({ ...p, currentCompany: e.target.value }))} placeholder="Acme Technologies" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Skills (comma-separated)</Label>
              <Input value={manualResume.skills} onChange={e => setManualResume(p => ({ ...p, skills: e.target.value }))} placeholder="React, TypeScript, Node.js" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Education</Label>
              <Input value={manualResume.education} onChange={e => setManualResume(p => ({ ...p, education: e.target.value }))} placeholder="B.Tech CSE, JNTU 2021" className="text-sm" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Experience (years)</Label>
              <Input type="number" min="0" max="60" value={manualResume.experienceYears} onChange={e => setManualResume(p => ({ ...p, experienceYears: e.target.value }))} placeholder="3" className="text-sm" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Summary (optional)</Label>
            <Textarea value={manualResume.summary} onChange={e => setManualResume(p => ({ ...p, summary: e.target.value }))} placeholder="Frontend developer with 3 years of experience in e-commerce products…" className="min-h-[70px] text-sm" />
          </div>
          <div className="flex justify-end">
            <Button
              onClick={saveManualResume} disabled={savingManual || !manualResume.contactEmail.trim()}
              className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white"
            >
              {savingManual ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
              Save as Lead
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-[#0E0E23]"><GraduationCap className="h-5 w-5" />Resume leads</CardTitle>
            <CardDescription>Create the job-seeker account, then send the welcome e-mail.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={loadLeads} className="border-[#E4E7F0]">
            <RefreshCw className={`h-4 w-4 ${loadingLeads ? 'animate-spin' : ''}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {selectedIds.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#E4E7F0] bg-[#F6F9FB] px-3 py-2">
              <span className="text-sm font-medium text-[#0E0E23]">{selectedIds.length} selected</span>
              <Button size="sm" onClick={() => runBulk('bulk-convert')} disabled={bulkBusy}
                className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
                {bulkBusy ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                Convert selected
              </Button>
              <Button size="sm" variant="outline" onClick={() => runBulk('bulk-email')} disabled={bulkBusy}
                className="border-[#0E0E23] text-[#0E0E23] hover:bg-[#0E0E23]/5">
                {bulkBusy ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Send className="h-3 w-3 mr-1" />}
                Send emails selected
              </Button>
              <button onClick={() => setSelectedIds([])} className="text-xs text-[#7F839A] underline">Clear selection</button>
            </div>
          )}
          {leads.length === 0 && !loadingLeads ? (
            <p className="text-sm text-[#7F839A] py-6 text-center">No resume leads yet — upload the first resumes above or type a candidate manually.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8">
                      <input type="checkbox" checked={allSelected} onChange={selectAll} aria-label="Select all resume leads" className="h-3.5 w-3.5 accent-[#0E0E23]" />
                    </TableHead>
                    <TableHead>Candidate</TableHead>
                    <TableHead>E-mail</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {leads.map(lead => (
                    <Fragment key={lead.id}>
                      <TableRow>
                      <TableCell>
                        <input type="checkbox" checked={selectedIds.includes(lead.id)} onChange={() => toggleSelect(lead.id)}
                          aria-label={`Select the candidate ${lead.candidateName || lead.contactEmail || 'unknown'}`} className="h-3.5 w-3.5 accent-[#0E0E23]" />
                      </TableCell>
                        <TableCell className="text-sm font-medium text-[#0E0E23]">{lead.candidateName || '—'}</TableCell>
                        <TableCell className="text-sm">{lead.contactEmail || <span className="text-red-600 text-xs">no e-mail — click Edit to add it</span>}</TableCell>
                        <TableCell className="text-sm">{lead.contactPhone || '—'}</TableCell>
                        <TableCell><StatusBadge status={lead.status} emailSent={lead.emailSent} /></TableCell>
                        <TableCell className="text-right space-x-2">
                          {(lead.status === 'pending' || lead.status === 'converted') && (
                            <Button size="sm" variant="outline" onClick={() => { setRowError(null); setEditing(lead) }}
                              className="border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]">
                              <Pencil className="h-3 w-3 mr-1" />Edit
                            </Button>
                          )}
                          {lead.status === 'converted' && (
                            <Button size="sm" variant="outline" onClick={() => setViewing(lead)}
                              className="border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]">
                              <Eye className="h-3 w-3 mr-1" />View
                            </Button>
                          )}
                          {lead.status === 'pending' ? (
                            <Button size="sm" onClick={() => convertLead(lead)} disabled={convertingId === lead.id}
                              className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">
                              {convertingId === lead.id ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <CheckCircle2 className="h-3 w-3 mr-1" />}
                              Create Account
                            </Button>
                          ) : lead.status === 'converted' ? (
                            <Button size="sm" onClick={() => sendEmail(lead)} disabled={mailingId === lead.id}
                              variant="outline" className="border-[#0E0E23] text-[#0E0E23] hover:bg-[#0E0E23]/5">
                              {mailingId === lead.id ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Send className="h-3 w-3 mr-1" />}
                              Send Welcome
                            </Button>
                          ) : null}
                          <Button size="sm" variant="ghost" onClick={() => deleteLead(lead)} className="text-red-600 hover:text-red-700 hover:bg-red-50">
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {rowError?.id === lead.id && (
                        <TableRow className="hover:bg-red-50/50">
                          <TableCell colSpan={6} className="bg-red-50/60 border-red-100">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-1">
                              <p className="text-xs text-red-700 flex items-start gap-2">
                                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                                {rowError.text}
                              </p>
                              {lead.status === 'pending' && (
                                <Button size="sm" variant="outline" onClick={() => { setRowError(null); setEditing(lead) }}
                                  className="border-red-300 text-red-700 hover:bg-red-100 flex-shrink-0">
                                  <Pencil className="h-3 w-3 mr-1" />Edit &amp; fix
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <CredentialsDialog credentials={credentials} onClose={() => setCredentials(null)} />
      {editing && (
        <EditLeadDialog
          lead={editing}
          onClose={() => setEditing(null)}
          onSaved={msg => { setEditing(null); setMessage({ tone: 'ok', text: msg }); setRowError(null); loadLeads() }}
        />
      )}
      {viewing && <ViewLeadDialog lead={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}

// ─── Edit lead dialog ─────────────────────────────────────────────

const VALID_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function EditLeadDialog({ lead, onClose, onSaved }: { lead: Lead; onClose: () => void; onSaved: (message: string) => void }) {
  const isJob = lead.kind === 'job'
  const [form, setForm] = useState({
    companyName: lead.companyName || '',
    jobRoles: lead.jobRoles || '',
    contactPerson: lead.contactPerson || '',
    contactEmail: lead.contactEmail || '',
    contactPhone: lead.contactPhone || '',
    candidateName: lead.candidateName || '',
    location: lead.location || '',
    salary: lead.salary || '',
    jobDescription: lead.jobDescription || '',
    experienceMin: lead.experienceMin != null ? String(lead.experienceMin) : '',
    experienceMax: lead.experienceMax != null ? String(lead.experienceMax) : '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (key: keyof typeof form) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm(prev => ({ ...prev, [key]: e.target.value }))

  async function save() {
    const email = form.contactEmail.trim()
    if (email && !VALID_EMAIL_RE.test(email)) {
      setError('That e-mail address does not look valid — check it and try again'); return
    }
    if (isJob) {
      if (!form.companyName.trim()) { setError('The company name is required before the lead can be converted'); return }
      if (!form.jobRoles.trim()) { setError('The role/designation is required before the lead can be converted'); return }
    } else if (!email) {
      setError('A candidate e-mail is required before the account can be created'); return
    }

    setSaving(true); setError('')
    try {
      const body: Record<string, unknown> = {
        contactEmail: email,
        contactPhone: form.contactPhone,
        location: form.location,
      }
      if (isJob) {
        Object.assign(body, {
          companyName: form.companyName,
          jobRoles: form.jobRoles,
          contactPerson: form.contactPerson,
          salary: form.salary,
          jobDescription: form.jobDescription,
          experienceMin: form.experienceMin,
          experienceMax: form.experienceMax,
        })
      } else {
        body.candidateName = form.candidateName
      }
      await apiJson(`/api/admin/sourcing/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify(body) })
      const converted = lead.status === 'converted'
      onSaved(isJob
        ? (converted ? 'Lead updated.' : 'Lead updated — you can convert it now.')
        : (converted ? 'Candidate details updated.' : 'Candidate details updated — you can create the account now.'))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save the changes')
    } finally { setSaving(false) }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[#0E0E23]">
            {isJob ? `Edit job lead — ${lead.companyName || 'details'}` : `Edit candidate — ${lead.candidateName || 'unnamed'}`}
          </DialogTitle>
          <DialogDescription>
            {lead.status === 'converted'
              ? 'Update the saved details of this converted lead.'
              : 'Fix or complete the details, then convert. Conversion tells you exactly what is still missing.'}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {isJob && (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0E0E23]">Company name *</Label>
                <Input value={form.companyName} onChange={set('companyName')} className="text-sm" placeholder="Acme Technologies" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0E0E23]">Role(s) / designation(s) *</Label>
                <Input value={form.jobRoles} onChange={set('jobRoles')} className="text-sm" placeholder="React Developer" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0E0E23]">Contact person</Label>
                <Input value={form.contactPerson} onChange={set('contactPerson')} className="text-sm" placeholder="Ramesh Kumar" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0E0E23]">Salary (as posted)</Label>
                <Input value={form.salary} onChange={set('salary')} className="text-sm" placeholder="4-6 LPA" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0E0E23]">Min experience (years)</Label>
                <Input type="number" min={0} max={60} value={form.experienceMin} onChange={set('experienceMin')} className="text-sm" placeholder="2" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0E0E23]">Max experience (years)</Label>
                <Input type="number" min={0} max={60} value={form.experienceMax} onChange={set('experienceMax')} className="text-sm" placeholder="4" />
              </div>
            </>
          )}
          {!isJob && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0E0E23]">Candidate name</Label>
              <Input value={form.candidateName} onChange={set('candidateName')} className="text-sm" placeholder="Priya Sharma" />
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">E-mail {isJob ? '' : '*'}</Label>
            <Input type="email" value={form.contactEmail} onChange={set('contactEmail')} className="text-sm" placeholder={isJob ? 'hr@acme.com' : 'candidate@gmail.com'} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-[#0E0E23]">Phone</Label>
            <Input value={form.contactPhone} onChange={set('contactPhone')} className="text-sm" placeholder="+91 98765 43210" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs font-medium text-[#0E0E23]">Location</Label>
            <Input value={form.location} onChange={set('location')} className="text-sm" placeholder="Pune" />
          </div>
          {isJob && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-medium text-[#0E0E23]">Requirement description</Label>
              <Textarea value={form.jobDescription} onChange={set('jobDescription')} className="min-h-[80px] text-sm" placeholder="The full requirement text…" />
            </div>
          )}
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

// ─── View lead dialog (read-only, mainly for converted leads) ─────

function ViewLeadDialog({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const isJob = lead.kind === 'job'
  const text = (v: string | null) => v?.trim() || '—'
  const rows: { label: string; value: string }[] = isJob ? [
    { label: 'Company name', value: text(lead.companyName) },
    { label: 'Role(s) / designation(s)', value: text(lead.jobRoles) },
    {
      label: 'Experience',
      value: lead.experienceMin != null || lead.experienceMax != null
        ? `${lead.experienceMin ?? '?'}–${lead.experienceMax ?? '?'} yrs`
        : '—',
    },
    { label: 'Salary (as posted)', value: text(lead.salary) },
    { label: 'Contact person', value: text(lead.contactPerson) },
    { label: 'E-mail', value: text(lead.contactEmail) },
    { label: 'Phone', value: text(lead.contactPhone) },
    { label: 'Location', value: text(lead.location) },
  ] : [
    { label: 'Candidate name', value: text(lead.candidateName) },
    { label: 'E-mail', value: text(lead.contactEmail) },
    { label: 'Phone', value: text(lead.contactPhone) },
    { label: 'Location', value: text(lead.location) },
  ]
  return (
    <Dialog open onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-[#0E0E23]">
            {isJob ? `Job lead — ${lead.companyName || 'details'}` : `Candidate — ${lead.candidateName || 'unnamed'}`}
          </DialogTitle>
          <DialogDescription>
            {isJob
              ? 'The corporate account, recruiter and live job were created from these details.'
              : 'The job-seeker account was created from these details.'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {rows.map(r => (
            <div key={r.label} className="space-y-0.5">
              <p className="text-xs font-medium text-[#0E0E23]">{r.label}</p>
              <p className="text-sm text-[#33475E] break-words">{r.value}</p>
            </div>
          ))}
          {isJob && lead.jobDescription && (
            <div className="space-y-0.5 sm:col-span-2">
              <p className="text-xs font-medium text-[#0E0E23]">Requirement description</p>
              <p className="text-sm text-[#33475E] whitespace-pre-wrap break-words">{lead.jobDescription}</p>
            </div>
          )}
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-[#0E0E23]">Source</p>
            <p className="text-sm text-[#33475E] break-words">
              {text(lead.sourcePlatform)}
              {lead.sourceUrl && (
                <a href={lead.sourceUrl} target="_blank" rel="noreferrer" className="block text-xs text-[#4d7cff] underline break-all">{lead.sourceUrl}</a>
              )}
            </p>
          </div>
          {lead.statusNote && (
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-[#0E0E23]">Status note</p>
              <p className="text-sm text-[#33475E] break-words">{lead.statusNote}</p>
            </div>
          )}
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-[#0E0E23]">Saved on</p>
            <p className="text-sm text-[#33475E]">{new Date(lead.createdAt).toLocaleString()}</p>
          </div>
          {lead.emailSent && (
            <div className="space-y-0.5">
              <p className="text-xs font-medium text-[#0E0E23]">Invite e-mail</p>
              <p className="text-sm text-[#33475E]">{lead.emailSentAt ? `Sent ${new Date(lead.emailSentAt).toLocaleString()}` : 'Sent'}</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Shared bits ──────────────────────────────────────────────────

async function bearerToken(): Promise<string> {
  return getAuthToken() || ''
}

function CredentialsDialog({ credentials, onClose }: { credentials: { title: string; items: Credential[]; note?: string } | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  if (!credentials) return null
  return (
    <Dialog open onOpenChange={open => { if (!open) { setCopied(false); onClose() } }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-[#0E0E23]">{credentials.title}</DialogTitle>
          <DialogDescription>
            Temporary passwords (recipients must change them at first login). Share them manually if the
            e-mail could not go out.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {credentials.items.map((c, i) => (
            <div key={i} className="rounded-lg border border-[#E4E7F0] bg-[#F6F9FB] px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#7F839A]">{c.label} login</p>
              <p className="text-sm text-[#0E0E23] font-medium mt-1">{c.email}</p>
              <p className="text-sm font-mono font-bold text-[#0E0E23]">{c.tempPassword}</p>
            </div>
          ))}
          {credentials.note && <p className="text-xs text-[#7F839A]">{credentials.note}</p>}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(
                credentials.items.map(c => `${c.label}: ${c.email} / ${c.tempPassword}`).join('\n')
              )
              setCopied(true)
            }}
          >
            {copied ? 'Copied!' : 'Copy credentials'}
          </Button>
          <Button onClick={onClose} className="bg-[#0E0E23] hover:bg-[#0E0E23]/90 text-white">Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
