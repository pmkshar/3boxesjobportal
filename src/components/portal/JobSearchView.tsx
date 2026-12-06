'use client'

import { apiFetch } from '@/lib/api-client'
import { detectGpsCity } from '@/components/site/SiteTracker'
import { COUNTRY_TABS, cityMatchesCountry, locationKeywordsFor, locationOptionsFor } from '@/lib/geo'
import { useState, useEffect, useRef } from 'react'
import { useAuthStore } from '@/lib/store'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import {
  Search, MapPin, Briefcase, Building2, Clock, ChevronRight,
  Filter, ChevronLeft, Wifi, X, ArrowLeft, Bookmark, Share2,
  CalendarDays, Users, IndianRupee, Star, TrendingUp, Award,
  CheckCircle2, Phone, Mail, Linkedin, Facebook, Twitter,
  LayoutGrid, List, MapPinned, SlidersHorizontal, ChevronDown,
  Home, ShieldCheck, Heart,
} from 'lucide-react'

// Green color palette (3 Boxes brand)
const S = {
  primary: '#05264e',
  primaryHover: '#3c65f5',
  accent: '#3c65f5',
  success: '#3c65f5',
  danger: '#d93025',
  textPrimary: '#202124',
  textSecondary: '#5f6368',
  border: '#ecedf2',
  bgLight: '#f5f7fc',
  bgCard: '#ffffff',
}

// Company color palette for avatars
const companyColors = [
  'bg-[#05264e]', 'bg-[#3c65f5]', 'bg-[#3c65f5]', 'bg-[#d93025]',
  'bg-[#7c66ff]', 'bg-[#a55fff]', 'bg-[#00cc9a]', 'bg-[#2869fe]',
]

const getCompanyInitial = (name?: string) => name ? name.charAt(0).toUpperCase() : 'C'

const getCompanyColor = (name?: string) => {
  if (!name) return companyColors[0]
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash)
  return companyColors[Math.abs(hash) % companyColors.length]
}

const formatSalary = (min?: number, max?: number) => {
  if (!min && !max) return 'Not disclosed'
  const fmt = (n: number) => n >= 100000 ? `${(n / 100000).toFixed(0)}L` : `${(n / 1000).toFixed(0)}K`
  if (min && max) return `₹${fmt(min)} - ₹${fmt(max)}/mo`
  return min ? `₹${fmt(min)}+/mo` : `Up to ₹${fmt(max!)}/mo`
}

const timeAgo = (dateStr: string) => {
  const diff = Date.now() - new Date(dateStr).getTime()
  const hours = Math.floor(diff / 3600000)
  if (hours < 1) return 'Just now'
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  if (days < 30) return `${Math.floor(days / 7)}w ago`
  return new Date(dateStr).toLocaleDateString()
}

// Category filter options
const categoryOptions = [
  { value: 'all', label: 'All Categories' },
  { value: 'IT & Software', label: 'IT & Software' },
  { value: 'Finance', label: 'Banking & Finance' },
  { value: 'Healthcare', label: 'Healthcare' },
  { value: 'Marketing', label: 'Marketing' },
  { value: 'Education', label: 'Education' },
  { value: 'Sales', label: 'Sales' },
  { value: 'Engineering', label: 'Engineering' },
]

// Industry groups — the API matches these keywords against title/description/skills
const industryOptions = [
  { label: 'IT & Software', keywords: ['React', 'Node', 'Python', 'TypeScript', 'AWS', 'Docker', 'Software', 'Developer'] },
  { label: 'Banking & Finance', keywords: ['CA', 'CFA', 'Accounting', 'Banking', 'Investment', 'Finance'] },
  { label: 'Healthcare', keywords: ['Doctor', 'Nurse', 'Pharma', 'Medical', 'Clinical', 'Healthcare'] },
  { label: 'Marketing', keywords: ['SEO', 'Content', 'Social Media', 'Brand', 'Growth', 'Marketing'] },
  { label: 'Education', keywords: ['Teacher', 'Professor', 'Trainer', 'Curriculum', 'Education'] },
  { label: 'Sales', keywords: ['B2B', 'B2C', 'Enterprise', 'SaaS', 'Revenue', 'Sales'] },
  { label: 'Engineering', keywords: ['Civil', 'Mechanical', 'Electrical', 'Project Mgmt', 'Engineering'] },
  { label: 'Data Science', keywords: ['ML', 'AI', 'Analytics', 'Python', 'Statistics', 'Data Science'] },
]

// Split salary into big text + small suffix (JobBox card style)
const salaryParts = (job: any) => {
  const fmt = (n: number) => n >= 100000 ? `${(n / 100000).toFixed(0)}L` : `${(n / 1000).toFixed(0)}K`
  if (job.salaryMin && job.salaryMax) return { big: `₹${fmt(job.salaryMin)} - ₹${fmt(job.salaryMax)}`, suffix: '/month' }
  if (job.salaryMin) return { big: `₹${fmt(job.salaryMin)}+`, suffix: '/month' }
  if (job.salaryMax) return { big: `Up to ₹${fmt(job.salaryMax)}`, suffix: '/month' }
  return { big: 'Not disclosed', suffix: '' }
}

const jobLevelOptions = [
  { value: 'all', label: 'All Levels' },
  { value: 'entry', label: 'Entry Level' },
  { value: 'mid', label: 'Mid Level' },
  { value: 'senior', label: 'Senior Level' },
  { value: 'lead', label: 'Team Lead' },
  { value: 'manager', label: 'Manager' },
]

export function JobSearchView({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuthStore()
  const [jobs, setJobs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  // Country scope of the board (tab above the search bar). India is the
  // default — the portal currently lists Indian jobs only.
  const [country, setCountry] = useState('IN')
  const [jobType, setJobType] = useState('')
  const [experience, setExperience] = useState('')
  const [isRemote, setIsRemote] = useState(false)
  const [category, setCategory] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [totalJobs, setTotalJobs] = useState(0)
  const [selectedJob, setSelectedJob] = useState<any>(null)
  // Public permalink of the job currently open in the detail overlay (used by the share buttons).
  const shareUrl = typeof window !== 'undefined' && selectedJob
    ? `${window.location.origin}/jobs/${selectedJob.id}`
    : 'https://3boxesjobs.com/find-jobs'
  const [applying, setApplying] = useState(false)
  const [savedJobs, setSavedJobs] = useState<Set<string>>(new Set())
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [pageSize, setPageSize] = useState(12)
  const [industryCounts, setIndustryCounts] = useState<Record<string, number>>({})
  const [sortBy, setSortBy] = useState('newest')
  const [showMobileFilter, setShowMobileFilter] = useState(false)
  // Search tags
  const [searchTags, setSearchTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  // Sequence guard: only the most recently dispatched job query may paint the
  // list — the GPS pre-fill fires a second request after the unfiltered one,
  // and without this guard whichever response arrives last wins the race.
  const fetchSeq = useRef(0)
  // Banner between the header and the results (e.g. GPS filter applied, or a
  // location that matched nothing fell back to the full board).
  const [notice, setNotice] = useState('')

  useEffect(() => { loadJobs() }, [page, jobType, category, pageSize])

  // Read ?search= from the URL once (homepage category tiles link here with a keyword)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search')
    if (q) { setSearch(q); loadJobs({ search: q, page: 1 }) }
  }, [])

  // GPS city: with permission, detect the visitor's city once and pre-fill the
  // location filter so searches start local (cached in localStorage with a
  // TTL). Applied only as a VISIBLE filter, and only when the detected city
  // is inside the board's country — a visitor abroad always sees the whole
  // board. If the city matches no jobs the query automatically falls back to
  // the full board with a notice, so a stale or wrong city can never silently
  // hide jobs posted from the admin.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const params = new URLSearchParams(window.location.search)
      if (params.get('location')) return // an explicit location always wins
      const city = await detectGpsCity()
      if (!cancelled && city && !window.location.search.includes('location=') && country !== 'ALL') {
        if (!cityMatchesCountry(city, country as 'IN' | 'KE')) return
        setLocation((prev) => prev || city)
        setNotice(`Showing jobs near "${city}" (detected from your device) — use the Location filter to change it.`)
        loadJobs({ location: city, page: 1 })
      }
    })()
    return () => { cancelled = true }
  }, [])

  // Real per-industry counts (one light count query per industry)
  useEffect(() => {
    ;(async () => {
      const results: Record<string, number> = {}
      await Promise.all(industryOptions.map(async (ind) => {
        try {
          const res = await fetch(`/api/jobs?category=${encodeURIComponent(ind.keywords.join(','))}&limit=1`)
          if (res.ok) { const d = await res.json(); results[ind.label] = d.total || 0 }
        } catch {}
      }))
      setIndustryCounts(results)
    })()
  }, [])

  const loadJobs = async (overrides: { search?: string; location?: string; country?: string; page?: number } = {}) => {
    setLoading(true)
    const effSearch = overrides.search ?? search
    const effLocationLabel = overrides.location ?? location
    const effCountry = overrides.country ?? country
    const effPage = overrides.page ?? page
    const seq = ++fetchSeq.current
    const locKeywords = locationKeywordsFor(effLocationLabel, effCountry)
    const runFetch = (withLocation: boolean) => {
      const params = new URLSearchParams({
        search: effSearch, page: String(effPage), limit: String(pageSize),
        ...(effCountry !== 'ALL' && { country: effCountry }),
        ...(jobType && jobType !== 'all' && { jobType }),
        ...(isRemote && { isRemote: 'true' }),
        ...(withLocation && locKeywords.length > 0 && { location: locKeywords.join(',') }),
        ...(experience && { experienceMin: experience }),
        ...(category && { category: (industryOptions.find(i => i.label === category)?.keywords || [category]).join(',') }),
      })
      return fetch(`/api/jobs?${params}`)
    }
    try {
      let data: any = {}
      const res = await runFetch(locKeywords.length > 0)
      data = await res.json().catch(() => ({}))
      if (seq !== fetchSeq.current) return // a newer query superseded this one
      // A location that matches nothing must never blank the board (stale GPS
      // city, admin jobs posted in another city, foreign country): clear the
      // filter, refetch everything and tell the visitor what happened.
      if (effLocationLabel && (data.total ?? 0) === 0) {
        setLocation('')
        const all = await runFetch(false)
        data = await all.json().catch(() => ({}))
        if (seq !== fetchSeq.current) return
        setNotice(`No jobs in "${effLocationLabel}" right now — showing all ${data.total ?? (data.jobs || []).length} live jobs.`)
      }
      // The notice bar is cleared only by explicit user actions (changing the
      // location filter, country tab, Clear filters, Show all jobs) — never by
      // a routine load, so the GPS banner cannot be wiped by its own fetch.
      setJobs(data.jobs || [])
      setTotalPages(data.totalPages || 1)
      setTotalJobs(data.total || (data.jobs || []).length)
    } catch {} finally { if (seq === fetchSeq.current) setLoading(false) }
  }

  const handleApply = async (jobId: string) => {
    if (!user) { toast.error('Please login first'); return }
    setApplying(true)
    try {
      const res = await apiFetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, userId: user.id }),
      })
      const data = await res.json()
      if (res.ok) {
        toast.success(`Application submitted! AI Match: ${data.aiMatchScore}%`)
      } else {
        toast.error(data.error || 'Failed to apply')
      }
    } catch { toast.error('Network error') }
    finally { setApplying(false) }
  }

  const toggleSave = (jobId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSavedJobs(prev => {
      const next = new Set(prev)
      if (next.has(jobId)) { next.delete(jobId); toast.info('Job removed from saved') }
      else { next.add(jobId); toast.success('Job saved!') }
      return next
    })
  }

  const clearFilters = () => {
    setSearch(''); setLocation(''); setJobType(''); setExperience(''); setIsRemote(false)
    setCategory(''); setSearchTags([]); setPage(1); setNotice('')
  }

  // Country tab: switching scope resets the location filter (a state of one
  // country cannot match jobs of another) and reloads with the new country.
  const switchCountry = (code: string) => {
    if (code === country) return
    setCountry(code); setLocation(''); setNotice(''); setPage(1)
    loadJobs({ country: code, location: '', page: 1 })
  }

  const hasActiveFilters = search || location || (jobType && jobType !== 'all') || experience || isRemote || category || searchTags.length > 0

  // Add search tag
  const addSearchTag = (tag: string) => {
    const t = tag.trim()
    if (t && !searchTags.includes(t)) {
      setSearchTags(prev => [...prev, t])
      setSearch(prev => prev ? `${prev} ${t}` : t)
    }
  }

  const removeSearchTag = (tag: string) => {
    setSearchTags(prev => prev.filter(t => t !== tag))
    setSearch(prev => prev.replace(tag, '').replace(/\s+/g, ' ').trim())
  }

  // Related jobs
  const relatedJobs = jobs.filter(j => j.id !== selectedJob?.id).slice(0, 4)

  // ========== FULL-PAGE JOB DETAIL VIEW ==========
  if (selectedJob) {
    return (
      <div className="fixed inset-0 z-50 bg-white overflow-y-auto">
        {/* Sticky top action bar */}
        <div className="sticky top-0 z-10 bg-gradient-to-r from-[#05264e] to-[#3c65f5] py-3 px-4 sm:px-6 shadow-lg">
          <div className="max-w-5xl mx-auto flex items-center gap-3">
            <button onClick={() => { setSelectedJob(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="flex items-center gap-2 text-white/90 hover:text-white text-sm transition-colors group bg-white/10 hover:bg-white/20 rounded-lg px-3 py-2">
              <ArrowLeft className="h-4 w-4 group-hover:-translate-x-1 transition-transform" /> Back to Jobs
            </button>
            <div className="flex-1" />
            <Button className="bg-[#3c65f5] hover:bg-[#e85a05] text-[#202124] font-semibold h-9 px-5 shadow-md" disabled={applying} onClick={() => handleApply(selectedJob.id)}>
              {applying ? 'Applying...' : 'Apply Now'}
            </Button>
            <Button variant="outline" className="h-9 px-3 bg-transparent border-white/20 text-white hover:bg-white/20" onClick={(e) => toggleSave(selectedJob.id, e)}>
              <Bookmark className={`h-4 w-4 ${savedJobs.has(selectedJob.id) ? 'fill-white' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Job Header - Green banner */}
        <div className="relative bg-gradient-to-r from-[#05264e] to-[#3c65f5] pb-8 pt-4 px-4 sm:px-6 overflow-hidden">
          <div className="absolute inset-0 opacity-10" style={{backgroundImage: 'url("data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23ffffff\' fill-opacity=\'0.4\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")'}} />
          <div className="max-w-5xl mx-auto relative z-10">
            <div className="flex flex-col sm:flex-row items-start gap-4">
              <div className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl ${getCompanyColor(selectedJob.corporate?.companyName)} flex items-center justify-center text-white font-bold text-2xl sm:text-3xl flex-shrink-0 shadow-lg ring-2 ring-white/30`}>
                {getCompanyInitial(selectedJob.corporate?.companyName)}
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-white">{selectedJob.title}</h1>
                <p className="text-white/80 mt-0.5 text-sm sm:text-base">{selectedJob.corporate?.companyName}</p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-white/70 mt-2">
                  <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" /> {selectedJob.location || 'Remote'}</span>
                  {selectedJob.experienceMin && (
                    <span className="flex items-center gap-1.5"><Briefcase className="h-4 w-4" /> {selectedJob.experienceMin}-{selectedJob.experienceMax} Yrs</span>
                  )}
                  <span className="flex items-center gap-1.5"><IndianRupee className="h-4 w-4" /> {formatSalary(selectedJob.salaryMin, selectedJob.salaryMax)}</span>
                  {selectedJob.postedDate && (
                    <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" /> {timeAgo(selectedJob.postedDate)}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 mt-4">
              <Badge className="bg-[rgba(22,163,74,0.3)] text-white border-0 rounded-full px-4 py-1">{selectedJob.jobType}</Badge>
              {selectedJob.isRemote && <Badge className="bg-[rgba(4,163,49,0.3)] text-white border-0 rounded-full px-4 py-1">Remote Friendly</Badge>}
              {selectedJob.openings && <Badge className="bg-[rgba(242,100,5,0.3)] text-white border-0 rounded-full px-4 py-1"><Users className="h-3 w-3 mr-1" />{selectedJob.openings} Openings</Badge>}
            </div>
          </div>
        </div>

        {/* Main Content - Two Column Layout */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          <div className="grid lg:grid-cols-3 gap-8">
            {/* Left - Main Content */}
            <div className="lg:col-span-2 space-y-6">
              {selectedJob.description && (
                <Card className="border-[#ecedf2]">
                  <CardContent className="p-6">
                    <h3 className="font-semibold text-[#202124] text-lg mb-4">Job Description</h3>
                    <div className="text-[#5f6368] text-[15px] leading-[26px] whitespace-pre-line">{selectedJob.description}</div>
                  </CardContent>
                </Card>
              )}

              {selectedJob.responsibilities && (
                <Card className="border-[#ecedf2]">
                  <CardContent className="p-6">
                    <h3 className="font-semibold text-[#202124] text-lg mb-4">Key Responsibilities</h3>
                    <ul className="space-y-2.5">
                      {selectedJob.responsibilities.split('\n').filter((l: string) => l.trim()).map((line: string, i: number) => (
                        <li key={i} className="flex items-start gap-2.5 text-[#5f6368] text-[15px] leading-[22px]">
                          <CheckCircle2 className="h-5 w-5 text-[#05264e] flex-shrink-0 mt-0.5" />
                          <span>{line.replace(/^[-•*]\s*/, '')}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {selectedJob.requirements && (
                <Card className="border-[#ecedf2]">
                  <CardContent className="p-6">
                    <h3 className="font-semibold text-[#202124] text-lg mb-4">Skills & Experience</h3>
                    <ul className="space-y-2.5">
                      {selectedJob.requirements.split('\n').filter((l: string) => l.trim()).map((line: string, i: number) => (
                        <li key={i} className="flex items-start gap-2.5 text-[#5f6368] text-[15px] leading-[22px]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#05264e] flex-shrink-0 mt-2" />
                          <span>{line.replace(/^[-•*]\s*/, '')}</span>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              <Card className="border-[#ecedf2]">
                <CardContent className="p-6">
                  <h3 className="font-semibold text-[#202124] text-lg mb-4">Share This Job</h3>
                  <div className="flex gap-3">
                    <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer"
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#05264e] text-white text-sm font-medium hover:opacity-90 transition-opacity">
                      <Facebook className="h-4 w-4" /> Facebook
                    </a>
                    <a href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(selectedJob.title + ' — ' + (selectedJob.corporate?.companyName || ''))}`} target="_blank" rel="noreferrer"
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3c65f5] text-white text-sm font-medium hover:opacity-90 transition-opacity">
                      <Twitter className="h-4 w-4" /> Twitter
                    </a>
                    <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noreferrer"
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#3c65f5] text-white text-sm font-medium hover:opacity-90 transition-opacity">
                      <Linkedin className="h-4 w-4" /> LinkedIn
                    </a>
                  </div>
                </CardContent>
              </Card>

              {/* Related Jobs */}
              {relatedJobs.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-semibold text-[#202124] text-lg">Related Jobs</h3>
                    <span className="text-sm text-[#5f6368]">{jobs.length} jobs live</span>
                  </div>
                  <div className="space-y-3">
                    {relatedJobs.map((job) => (
                      <Card key={job.id} className="border-[#ecedf2] hover:shadow-md transition-all cursor-pointer group"
                        onClick={() => { setSelectedJob(job); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
                        <CardContent className="p-4">
                          <div className="flex items-center gap-3">
                            <div className={`w-11 h-11 rounded-xl ${getCompanyColor(job.corporate?.companyName)} flex items-center justify-center text-white font-bold text-base flex-shrink-0`}>
                              {getCompanyInitial(job.corporate?.companyName)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <h4 className="font-medium text-[#202124] text-sm group-hover:text-[#05264e] transition-colors truncate">{job.title}</h4>
                              <div className="flex items-center gap-3 text-xs text-[#5f6368] mt-0.5">
                                <span className="flex items-center gap-1"><Building2 className="h-3 w-3" /> {job.corporate?.companyName}</span>
                                <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {job.location || 'Remote'}</span>
                                <span className="font-medium text-[#05264e]">{formatSalary(job.salaryMin, job.salaryMax)}</span>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1 flex-shrink-0">
                              <Badge className="bg-[rgba(22,163,74,0.15)] text-[#05264e] border-0 text-[11px] rounded-full px-3">{job.jobType}</Badge>
                              {job.isRemote && <Badge className="bg-[rgba(4,163,49,0.15)] text-[#3c65f5] border-0 text-[11px] rounded-full px-3">Remote</Badge>}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Sidebar */}
            <div className="space-y-6">
              <Card className="border-[#ecedf2]">
                <CardContent className="p-5">
                  <h4 className="font-semibold text-[#202124] mb-4">Job Overview</h4>
                  <div className="space-y-4">
                    {[
                      { icon: CalendarDays, label: 'Date Posted', value: selectedJob.postedDate ? timeAgo(selectedJob.postedDate) : 'Recently', color: 'text-[#05264e]' },
                      { icon: Clock, label: 'Expiration', value: selectedJob.closingDate ? timeAgo(selectedJob.closingDate) : 'Not specified', color: 'text-[#5f6368]' },
                      { icon: MapPin, label: 'Location', value: selectedJob.location || 'Remote', color: 'text-[#3c65f5]' },
                      { icon: Briefcase, label: 'Job Title', value: selectedJob.title, color: 'text-[#05264e]' },
                      { icon: Clock, label: 'Hours', value: selectedJob.jobType === 'part-time' ? 'Part Time' : 'Full Time', color: 'text-[#3c65f5]' },
                      { icon: Star, label: 'Rate', value: selectedJob.jobType || 'Full Time', color: 'text-[#05264e]' },
                      { icon: IndianRupee, label: 'Salary', value: formatSalary(selectedJob.salaryMin, selectedJob.salaryMax), color: 'text-[#3c65f5]' },
                    ].map((item, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#f5f7fc] flex items-center justify-center flex-shrink-0">
                          <item.icon className={`h-4 w-4 ${item.color}`} />
                        </div>
                        <div>
                          <p className="text-xs text-[#5f6368]">{item.label}</p>
                          <p className="text-sm font-medium text-[#202124] truncate">{item.value}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {selectedJob.skills && (
                <Card className="border-[#ecedf2]">
                  <CardContent className="p-5">
                    <h4 className="font-semibold text-[#202124] mb-4">Job Skills</h4>
                    <div className="flex flex-wrap gap-2">
                      {selectedJob.skills.split(',').map((s: string) => (
                        <Badge key={s.trim()} className="bg-[#f5f7fc] text-[#5f6368] border border-[#ecedf2] hover:bg-[#eff2fb] hover:text-[#05264e] rounded-md px-3 py-1.5 text-sm font-normal transition-colors cursor-pointer">
                          {s.trim()}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              <Card className="border-[#ecedf2]">
                <CardContent className="p-5">
                  <h4 className="font-semibold text-[#202124] mb-4">Company Info</h4>
                  <div className="flex items-center gap-3 mb-4">
                    {selectedJob.corporate?.companyLogo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={selectedJob.corporate.companyLogo} alt={selectedJob.corporate?.companyName || 'Company logo'} className="w-14 h-14 rounded-xl object-cover" />
                    ) : (
                      <div className={`w-14 h-14 rounded-xl ${getCompanyColor(selectedJob.corporate?.companyName)} flex items-center justify-center text-white font-bold text-xl`}>
                        {getCompanyInitial(selectedJob.corporate?.companyName)}
                      </div>
                    )}
                    <div>
                      <p className="font-semibold text-[#202124]">{selectedJob.corporate?.companyName}</p>
                      {selectedJob.corporate?.website && (
                        <a href={selectedJob.corporate.website} target="_blank" rel="noreferrer" className="text-sm text-[#05264e] hover:underline">Visit company website</a>
                      )}
                    </div>
                  </div>
                  {selectedJob.corporate?.description && (
                    <p className="text-sm text-[#5f6368] mb-4 line-clamp-4">{selectedJob.corporate.description}</p>
                  )}
                  <div className="space-y-3">
                    {[
                      { icon: Building2, label: 'Primary Industry', value: selectedJob.corporate?.industry || '' },
                      { icon: Users, label: 'Company Size', value: selectedJob.corporate?.companySize ? `${selectedJob.corporate.companySize} employees` : '' },
                      { icon: CalendarDays, label: 'Founded In', value: selectedJob.corporate?.foundedYear?.toString() || '' },
                      { icon: Phone, label: 'Phone', value: selectedJob.contactPhone || selectedJob.corporate?.contactPhone || '' },
                      { icon: Mail, label: 'Email', value: selectedJob.contactEmail || selectedJob.corporate?.contactEmail || '' },
                      { icon: MapPin, label: 'Company Location', value: selectedJob.corporate?.location || '' },
                    ].filter(item => item.value).map((item, i) => (
                      <div key={i} className="flex items-center gap-2.5 text-sm">
                        <item.icon className="h-4 w-4 text-[#5f6368] flex-shrink-0" />
                        <span className="text-[#5f6368] min-w-[110px]">{item.label}:</span>
                        <span className="font-medium text-[#202124] truncate">{item.value}</span>
                      </div>
                    ))}
                    {!selectedJob.corporate?.industry && !selectedJob.corporate?.companySize && !selectedJob.corporate?.description && !selectedJob.corporate?.location && (
                      <p className="text-sm text-[#5f6368]">The company profile has not been completed yet.</p>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="border-[#ecedf2] bg-gradient-to-br from-[#05264e] to-[#3c65f5]">
                <CardContent className="p-5 text-center">
                  <h4 className="font-semibold text-white mb-2">Interested in this job?</h4>
                  <p className="text-white/70 text-sm mb-4">Apply now and get a response within 48 hours</p>
                  <Button className="w-full bg-[#3c65f5] hover:bg-[#e85a05] text-[#202124] font-semibold h-11 shadow-md" disabled={applying} onClick={() => handleApply(selectedJob.id)}>
                    {applying ? 'Applying...' : 'Apply For This Job'}
                  </Button>
                  <Button variant="outline" className="w-full mt-2 bg-transparent border-white/20 text-white hover:bg-white/20 h-10" onClick={(e) => toggleSave(selectedJob.id, e)}>
                    <Bookmark className={`h-4 w-4 mr-2 ${savedJobs.has(selectedJob.id) ? 'fill-white' : ''}`} />
                    {savedJobs.has(selectedJob.id) ? 'Saved' : 'Save Job'}
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Client-side sort (server already returns newest first)
  const sortedJobs = [...jobs].sort((a: any, b: any) => {
    if (sortBy === 'oldest') return new Date(a.postedDate || 0).getTime() - new Date(b.postedDate || 0).getTime()
    if (sortBy === 'salary-high') return (b.salaryMax || b.salaryMin || 0) - (a.salaryMax || a.salaryMin || 0)
    if (sortBy === 'salary-low') return (a.salaryMin || a.salaryMax || 0) - (b.salaryMin || b.salaryMax || 0)
    return 0
  })

  const applyToJob = (job: any, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!user) { toast.error('Please login to apply'); window.location.href = '/login'; return }
    handleApply(job.id)
  }

  // ========== MAIN JOB GRID VIEW (JobBox jobs-grid) ==========
  return (
    <div className={embedded ? "bg-[#f5f7fc]" : "min-h-screen bg-[#f5f7fc]"}>
      {/* ===== HERO BANNER (JobBox jobs-grid) ===== */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="relative bg-[#eff2fb] rounded-2xl overflow-hidden">
          {/* side illustrations (template banner-imgs) */}
          <div className="absolute inset-y-0 left-0 w-36 sm:w-52 lg:w-60 hidden sm:flex items-end pointer-events-none select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/hero-left.png" alt="" className="w-full mix-blend-multiply" draggable={false} />
          </div>
          <div className="absolute inset-y-0 right-0 w-36 sm:w-52 lg:w-60 hidden sm:flex items-end pointer-events-none select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/hero-right.png" alt="" className="w-full mix-blend-multiply" draggable={false} />
          </div>

          <div className="relative max-w-3xl mx-auto px-4 py-10 sm:py-14 text-center">
            <h1 className="text-2xl sm:text-[34px] font-bold text-[#05264e]">
              <span className="text-[#3c65f5]">{loading ? '…' : totalJobs} Jobs</span> Available Now
            </h1>
            <p className="text-sm sm:text-base text-[#66789c] mt-2 max-w-xl mx-auto">
              Browse live openings from verified employers — filter by industry, location and
              keyword to find the role that fits you.
            </p>

            {notice && (
              <div className="mt-4 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-lg border border-blue-100 bg-blue-50 px-4 py-2.5 text-sm text-[#05264e]">
                <span className="min-w-0 truncate">{notice}</span>
                <button
                  onClick={() => { setNotice(''); if (location) { setLocation(''); loadJobs({ location: '', page: 1 }) } }}
                  className="shrink-0 text-xs font-bold text-[#3c65f5] underline"
                >
                  Show all jobs
                </button>
              </div>
            )}

            {/* Country tabs — India is the default scope of the board */}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              {COUNTRY_TABS.map((t) => (
                <button
                  key={t.code}
                  onClick={() => switchCountry(t.code)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${country === t.code ? 'bg-[#05264e] text-white shadow' : 'border border-[#e0e6f7] bg-white text-[#66789c] hover:text-[#05264e]'}`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Search bar — template form-find: Industry / Location / keyword / Search */}
            <div className="mt-8 bg-white rounded-xl border border-[#e0e6f7] shadow-[0_12px_30px_-12px_rgba(10,42,105,0.18)] p-3 flex flex-col sm:flex-row items-stretch gap-2 text-left">
              <Select
                value={category || 'all'}
                onValueChange={(v) => setCategory(v === 'all' ? '' : v)}
              >
                <SelectTrigger className="w-full sm:w-[165px] h-11 bg-gray-50 border-0 rounded-md text-sm font-medium text-[#4f5e64] focus:ring-2 focus:ring-[#3c65f5] shadow-none">
                  <Briefcase className="h-4 w-4 mr-1.5 text-[#a0abb8]" />
                  <SelectValue placeholder="Industry" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Industry</SelectItem>
                  {industryOptions.map(ind => <SelectItem key={ind.label} value={ind.label}>{ind.label}</SelectItem>)}
                </SelectContent>
              </Select>

              <Select
                value={location || 'all'}
                onValueChange={(v) => { const loc = v === 'all' ? '' : v; setLocation(loc); setNotice(''); setPage(1); loadJobs({ location: loc, page: 1 }) }}
              >
                <SelectTrigger className="w-full sm:w-[165px] h-11 bg-gray-50 border-0 rounded-md text-sm font-medium text-[#4f5e64] focus:ring-2 focus:ring-[#3c65f5] shadow-none">
                  <MapPin className="h-4 w-4 mr-1.5 text-[#a0abb8]" />
                  <SelectValue placeholder="Location" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Location</SelectItem>
                  {locationOptionsFor(country).filter(o => o.label !== location).map(o => <SelectItem key={o.label} value={o.label}>{o.label}</SelectItem>)}
                  {location && !locationOptionsFor(country).some(o => o.label === location) && <SelectItem value={location}>{location}</SelectItem>}
                </SelectContent>
              </Select>

              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a0abb8] pointer-events-none" />
                <Input
                  placeholder="Your keyword..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10 h-11 bg-gray-50 border-0 rounded-md text-sm text-[#05264e] placeholder:text-[#a0abb8] focus:bg-white focus:ring-2 focus:ring-[#3c65f5]"
                  onKeyDown={(e) => e.key === 'Enter' && loadJobs({ page: 1 })}
                />
              </div>

              <button
                onClick={() => loadJobs({ page: 1 })}
                className="h-11 px-7 bg-[#3c65f5] hover:bg-[#05264e] text-white text-sm font-semibold rounded-md flex items-center justify-center gap-2 transition-colors flex-shrink-0"
              >
                <Search className="h-4 w-4" /> Search
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ===== MAIN CONTENT AREA ===== */}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 sm:pt-24 pb-12">
        <div className="flex flex-col lg:flex-row gap-8">

          {/* ===== LEFT SIDEBAR (Advance Filter — JobBox jobs-grid) ===== */}
          <aside className="w-full lg:w-[280px] flex-shrink-0 order-2 lg:order-1">
            {/* Mobile filter toggle */}
            <button
              onClick={() => setShowMobileFilter(!showMobileFilter)}
              className="lg:hidden w-full flex items-center justify-between bg-white rounded-lg p-4 border border-[#e0e6f7] mb-4"
            >
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#05264e]" />
                <span className="font-medium text-sm text-[#05264e]">Advance Filter</span>
              </div>
              <ChevronDown className={`h-4 w-4 text-[#66789c] transition-transform ${showMobileFilter ? 'rotate-180' : ''}`} />
            </button>

            <div className={`${showMobileFilter ? 'block' : 'hidden'} lg:block lg:sticky lg:top-24`}>

              {/* Header + Reset (template block-filter) */}
              <div className="flex items-center justify-between pb-3 border-b border-[#e0e6f7]">
                <h3 className="text-lg font-bold text-[#05264e]">Advance Filter</h3>
                <button onClick={clearFilters} className="text-sm text-[#66789c] hover:text-[#3c65f5] transition-colors">
                  Reset
                </button>
              </div>

              {/* Location */}
              <div className="pt-5">
                <div className="relative">
                  <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a0abb8] pointer-events-none" />
                  <Input
                    placeholder="City, state, or country"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="pl-10 h-11 bg-white border-[#e0e6f7] text-sm rounded-md text-[#05264e] placeholder:text-[#a0abb8] focus:border-[#3c65f5] focus:ring-2 focus:ring-[#3c65f5]"
                    onKeyDown={(e) => e.key === 'Enter' && loadJobs({ page: 1 })}
                  />
                </div>
              </div>

              {/* Industry checkboxes with real counts */}
              <div className="pt-7">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Industry</h4>
                <div className="space-y-3">
                  <label className="flex items-center justify-between cursor-pointer group">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={!category}
                        onChange={() => setCategory('')}
                        className="w-4 h-4 rounded accent-[#3c65f5] cursor-pointer"
                      />
                      <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors">All</span>
                    </div>
                    <Badge className="text-[10px] bg-[#eff2fb] text-[#3c65f5] border-0 rounded-full px-2 py-0.5 font-semibold">{loading ? '…' : totalJobs}</Badge>
                  </label>
                  {industryOptions.map((ind) => (
                    <label key={ind.label} className="flex items-center justify-between cursor-pointer group">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={category === ind.label}
                          onChange={() => setCategory(category === ind.label ? '' : ind.label)}
                          className="w-4 h-4 rounded accent-[#3c65f5] cursor-pointer"
                        />
                        <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors truncate">{ind.label}</span>
                      </div>
                      <Badge className="text-[10px] bg-[#eff2fb] text-[#3c65f5] border-0 rounded-full px-2 py-0.5 font-semibold flex-shrink-0">
                        {industryCounts[ind.label] ?? '…'}
                      </Badge>
                    </label>
                  ))}
                </div>
              </div>

              {/* Job Type */}
              <div className="pt-7">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Job Type</h4>
                <div className="space-y-3">
                  {[
                    { value: 'all', label: 'All Types' },
                    { value: 'full-time', label: 'Full Time' },
                    { value: 'part-time', label: 'Part Time' },
                    { value: 'contract', label: 'Contract' },
                    { value: 'remote', label: 'Remote' },
                  ].map((type) => (
                    <label key={type.value} className="flex items-center gap-2.5 cursor-pointer group">
                      <input
                        type="radio"
                        name="jobType"
                        checked={jobType === type.value || (!jobType && type.value === 'all')}
                        onChange={() => setJobType(type.value)}
                        className="w-4 h-4 accent-[#3c65f5] cursor-pointer"
                      />
                      <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors">{type.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Experience */}
              <div className="pt-7">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Experience</h4>
                <div className="space-y-3">
                  {[
                    { value: '', label: 'All Experience' },
                    { value: '0', label: 'Fresher' },
                    { value: '1', label: '1+ Years' },
                    { value: '3', label: '3+ Years' },
                    { value: '5', label: '5+ Years' },
                    { value: '10', label: '10+ Years' },
                  ].map((exp) => (
                    <label key={exp.value} className="flex items-center gap-2.5 cursor-pointer group">
                      <input
                        type="radio"
                        name="experience"
                        checked={experience === exp.value}
                        onChange={() => setExperience(exp.value)}
                        className="w-4 h-4 accent-[#3c65f5] cursor-pointer"
                      />
                      <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors">{exp.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Popular Tags */}
              <div className="pt-7 pb-2">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Popular Tags</h4>
                <div className="flex flex-wrap gap-2">
                  {['React', 'Node.js', 'Python', 'AWS', 'Java', 'SQL', 'TypeScript', 'Docker', 'ML', 'Data Science', 'DevOps'].map(tag => (
                    <Badge key={tag} onClick={() => { addSearchTag(tag); }}
                      className="text-xs bg-white text-[#4f5e64] border border-[#e0e6f7] hover:bg-[#eff2fb] hover:text-[#3c65f5] hover:border-[#3c65f5]/40 rounded-md px-2.5 py-1 cursor-pointer transition-all font-normal">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>

            </div>
          </aside>

          
          <div className="flex-1 min-w-0 order-1 lg:order-2">

            {/* Results Header Bar — template: count left, Show + Sort + view toggles right */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-[#e0e6f7]">
              <span className="text-sm text-[#66789c]">
                {loading ? 'Searching…' : (
                  <>Showing {Math.max(jobs.length, 0) === 0 ? 0 : (page - 1) * pageSize + 1}–{(page - 1) * pageSize + jobs.length} of <strong className="text-[#05264e]">{totalJobs}</strong> jobs</>
                )}
              </span>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#66789c]">Show:</span>
                  <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                    <SelectTrigger className="w-[74px] h-9 text-xs bg-white border-[#e0e6f7] rounded-md shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="12">12</SelectItem>
                      <SelectItem value="24">24</SelectItem>
                      <SelectItem value="36">36</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#66789c]">Sort by:</span>
                  <Select value={sortBy} onValueChange={setSortBy}>
                    <SelectTrigger className="w-[132px] h-9 text-xs bg-white border-[#e0e6f7] rounded-md shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="newest">Newest Post</SelectItem>
                      <SelectItem value="oldest">Oldest Post</SelectItem>
                      <SelectItem value="salary-high">Highest Salary</SelectItem>
                      <SelectItem value="salary-low">Lowest Salary</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {/* View Toggle — template square icon buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setViewMode('list')}
                    aria-label="List view"
                    className={`p-2 rounded-md transition-colors ${viewMode === 'list' ? 'bg-[#3c65f5] text-white' : 'bg-white border border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5]'}`}
                  >
                    <List className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setViewMode('grid')}
                    aria-label="Grid view"
                    className={`p-2 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-[#3c65f5] text-white' : 'bg-white border border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5]'}`}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* ===== JOB CARDS ===== */}
            {loading ? (
              <div className={viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6' : 'space-y-4'}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <Card key={i} className="animate-pulse border border-[#e0e6f7] rounded-lg bg-white">
                    <CardContent className="p-5">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-14 h-14 bg-[#eff2fb] rounded-xl" />
                        <div className="space-y-2 flex-1">
                          <div className="h-3.5 bg-[#eff2fb] rounded w-2/3" />
                          <div className="h-3 bg-[#eff2fb] rounded w-1/2" />
                        </div>
                      </div>
                      <div className="h-4 bg-[#eff2fb] rounded w-3/4 mb-3" />
                      <div className="h-3 bg-[#eff2fb] rounded w-full mb-2" />
                      <div className="h-3 bg-[#eff2fb] rounded w-2/3 mb-4" />
                      <div className="flex justify-between items-center">
                        <div className="h-5 bg-[#eff2fb] rounded w-24" />
                        <div className="h-9 bg-[#eff2fb] rounded-md w-24" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : sortedJobs.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-lg border border-[#e0e6f7]">
                <Briefcase className="h-16 w-16 mx-auto mb-4 text-[#e0e6f7]" />
                <p className="text-xl font-semibold text-[#05264e]">No jobs found</p>
                <p className="text-sm text-[#66789c] mt-1">Try adjusting your search criteria</p>
                <Button variant="outline" className="mt-4 border-[#3c65f5] text-[#3c65f5] hover:bg-[#eff2fb] rounded-md" onClick={clearFilters}>
                  Reset filters
                </Button>
              </div>
            ) : viewMode === 'grid' ? (
              /* ===== GRID VIEW — JobBox card ===== */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {sortedJobs.map((job: any, i: number) => {
                  const sal = salaryParts(job)
                  return (
                    <Card key={job.id}
                      className="group cursor-pointer bg-white border border-[#e0e6f7] rounded-lg shadow-none hover:shadow-[0_12px_24px_-8px_rgba(10,42,105,0.14)] hover:-translate-y-0.5 transition-all overflow-hidden"
                      onClick={() => setSelectedJob(job)}>
                      <CardContent className="p-5">
                        {/* Company header */}
                        <div className="flex items-start justify-between gap-2 mb-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-14 h-14 rounded-xl ${getCompanyColor(job.corporate?.companyName)} flex items-center justify-center text-white text-xl font-bold flex-shrink-0`}>
                              {getCompanyInitial(job.corporate?.companyName)}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-[#05264e] text-[15px] truncate">{job.corporate?.companyName || 'Company'}</h4>
                              <p className="flex items-center gap-1 text-xs text-[#66789c] mt-0.5">
                                <MapPin className="h-3.5 w-3.5 flex-shrink-0" /> <span className="truncate">{job.location || 'Remote'}</span>
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            <button
                              onClick={(e) => toggleSave(job.id, e)}
                              aria-label="Save job"
                              className="p-1 rounded-md hover:bg-[#eff2fb] transition-colors"
                            >
                              <Bookmark className={`h-4 w-4 ${savedJobs.has(job.id) ? 'fill-[#3c65f5] text-[#3c65f5]' : 'text-[#a0abb8]'}`} />
                            </button>
                          </div>
                        </div>

                        {/* Title */}
                        <h3 className="font-bold text-[#05264e] text-lg leading-snug mb-3 group-hover:text-[#3c65f5] transition-colors line-clamp-2">
                          {job.title}
                        </h3>

                        {/* Type chip + posted time */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#66789c] mb-3">
                          <span className="inline-flex items-center gap-1.5 border border-[#e0e6f7] rounded-md px-2.5 py-1 font-medium capitalize">
                            <Briefcase className="h-3.5 w-3.5" /> {(job.jobType || 'Full time').replace('-', ' ')}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" /> {job.postedDate ? timeAgo(job.postedDate) : 'Recently'}
                          </span>
                        </div>

                        {/* Description */}
                        <p className="text-sm text-[#66789c] leading-relaxed line-clamp-3 mb-4">
                          {job.description || 'Apply now and take the next step in your career.'}
                        </p>

                        {/* Skills */}
                        {(job.skills || '').split(',').filter(Boolean).length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-4">
                            {(job.skills || '').split(',').filter(Boolean).slice(0, 3).map((sk: string) => (
                              <span key={sk} className="text-xs text-[#4f5e64] border border-[#e0e6f7] bg-white rounded-md px-3 py-1.5">
                                {sk.trim()}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Salary + Apply */}
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2.5">
                          <span className="text-lg font-bold text-[#3c65f5] whitespace-nowrap">
                            {sal.big}{sal.suffix && <span className="text-[10px] text-[#66789c] font-medium"> {sal.suffix}</span>}
                          </span>
                          <button
                            onClick={(e) => applyToJob(job, e)}
                            className="bg-[#3c65f5]/10 text-[#3c65f5] hover:bg-[#3c65f5] hover:text-white text-sm font-semibold rounded-md px-4 py-2 transition-colors flex-shrink-0"
                          >
                            Apply Now
                          </button>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            ) : (
              /* ===== LIST VIEW — JobBox horizontal card ===== */
              <div className="space-y-4">
                {sortedJobs.map((job: any, i: number) => {
                  const sal = salaryParts(job)
                  return (
                    <Card key={job.id}
                      className="group cursor-pointer bg-white border border-[#e0e6f7] rounded-lg shadow-none hover:shadow-[0_12px_24px_-8px_rgba(10,42,105,0.14)] transition-all overflow-hidden"
                      onClick={() => setSelectedJob(job)}>
                      <CardContent className="p-5">
                        <div className="flex flex-col sm:flex-row gap-4">
                          {/* Company block */}
                          <div className="flex sm:flex-col items-center sm:items-start gap-3 sm:w-[150px] flex-shrink-0">
                            <div className={`w-14 h-14 rounded-xl ${getCompanyColor(job.corporate?.companyName)} flex items-center justify-center text-white text-xl font-bold flex-shrink-0`}>
                              {getCompanyInitial(job.corporate?.companyName)}
                            </div>
                            <div className="sm:min-w-0 min-w-0">
                              <h4 className="font-bold text-[#05264e] text-[15px] truncate">{job.corporate?.companyName || 'Company'}</h4>
                              <p className="flex items-center gap-1 text-xs text-[#66789c] mt-0.5">
                                <MapPin className="h-3.5 w-3.5 flex-shrink-0" /> <span className="truncate">{job.location || 'Remote'}</span>
                              </p>
                            </div>
                          </div>

                          {/* Body */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-bold text-[#05264e] text-lg group-hover:text-[#3c65f5] transition-colors truncate">{job.title}</h3>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button onClick={(e) => toggleSave(job.id, e)} aria-label="Save job" className="p-1 rounded-md hover:bg-[#eff2fb] transition-colors">
                                  <Bookmark className={`h-4 w-4 ${savedJobs.has(job.id) ? 'fill-[#3c65f5] text-[#3c65f5]' : 'text-[#a0abb8]'}`} />
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#66789c] mt-1.5">
                              <span className="inline-flex items-center gap-1.5 border border-[#e0e6f7] rounded-md px-2.5 py-1 font-medium capitalize">
                                <Briefcase className="h-3.5 w-3.5" /> {(job.jobType || 'Full time').replace('-', ' ')}
                              </span>
                              <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {job.postedDate ? timeAgo(job.postedDate) : 'Recently'}</span>
                            </div>
                            <p className="text-sm text-[#66789c] leading-relaxed line-clamp-2 mt-2.5">
                              {job.description || 'Apply now and take the next step in your career.'}
                            </p>
                            {(job.skills || '').split(',').filter(Boolean).length > 0 && (
                              <div className="flex flex-wrap gap-2 mt-2.5">
                                {(job.skills || '').split(',').filter(Boolean).slice(0, 4).map((sk: string) => (
                                  <span key={sk} className="text-xs text-[#4f5e64] border border-[#e0e6f7] bg-white rounded-md px-3 py-1.5">{sk.trim()}</span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Salary + Apply */}
                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 flex-shrink-0 sm:w-[150px]">
                            <span className="text-lg font-bold text-[#3c65f5] whitespace-nowrap">
                              {sal.big}{sal.suffix && <span className="text-xs text-[#66789c] font-medium"> {sal.suffix}</span>}
                            </span>
                            <button
                              onClick={(e) => applyToJob(job, e)}
                              className="bg-[#3c65f5]/10 text-[#3c65f5] hover:bg-[#3c65f5] hover:text-white text-sm font-semibold rounded-md px-5 py-2.5 transition-colors flex-shrink-0"
                            >
                              Apply Now
                            </button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}

            {/* ===== PAGINATION ===== */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-8 pb-2">
                <p className="text-sm text-[#66789c]">
                  Page <strong className="text-[#05264e]">{page}</strong> of <strong className="text-[#05264e]">{totalPages}</strong>
                </p>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}
                    className="border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5] h-9 w-9 p-0 rounded-md">
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {Array.from({ length: Math.min(totalPages, 5) }).map((_, i) => {
                    const pageNum = i + 1
                    return (
                      <Button key={pageNum} variant="outline" size="sm"
                        className={`w-9 h-9 rounded-md border ${page === pageNum ? 'bg-[#3c65f5] hover:bg-[#05264e] text-white border-[#3c65f5]' : 'bg-white border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5]'}`}
                        onClick={() => setPage(pageNum)}>
                        {pageNum}
                      </Button>
                    )
                  })}
                  <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}
                    className="border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5] h-9 w-9 p-0 rounded-md">
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
