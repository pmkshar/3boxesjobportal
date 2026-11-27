'use client'

import { apiFetch } from '@/lib/api-client'
import { useState, useEffect, useCallback } from 'react'
import { useAuthStore } from '@/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import {
  Brain, Users, Star, TrendingUp, GraduationCap, Heart,
  Briefcase, CheckCircle2, XCircle, Eye, Calendar,
  ArrowUpDown, Filter, Loader2, Search, ChevronDown,
  FileText, Zap, AlertCircle, UserCheck, Mail,
} from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────────

interface Job {
  id: string
  title: string
  description?: string
  skills?: string
  experienceMin?: number
  experienceMax?: number
  corporateId: string
}

interface Application {
  id: string
  jobId: string
  userId: string
  status: string
  aiMatchScore?: number
  user: {
    id: string
    name: string
    email: string
  }
  resume?: {
    id: string
    skills?: string
    experience?: string
    education?: string
    summary?: string
    rawText?: string
  }
}

interface RankResult {
  candidateId: string
  name: string
  overallScore: number
  skillMatch: number
  experienceMatch: number
  educationMatch: number
  cultureFit: number
  reasons: string[]
}

type SortField = 'overallScore' | 'skillMatch' | 'experienceMatch' | 'educationMatch' | 'cultureFit'
type SortDir = 'asc' | 'desc'
type FilterLevel = 'all' | 'high' | 'medium' | 'low'

// ─── Score Color Helper ─────────────────────────────────────────────

function scoreColor(score: number): string {
  if (score >= 80) return 'text-emerald-600'
  if (score >= 60) return 'text-amber-600'
  return 'text-red-500'
}

function scoreBg(score: number): string {
  if (score >= 80) return 'bg-emerald-50 border-emerald-200'
  if (score >= 60) return 'bg-amber-50 border-amber-200'
  return 'bg-red-50 border-red-200'
}

function scoreBarColor(score: number): string {
  if (score >= 80) return 'bg-emerald-500'
  if (score >= 60) return 'bg-amber-500'
  return 'bg-red-500'
}

function scoreBadgeVariant(score: number): 'default' | 'secondary' | 'destructive' {
  if (score >= 80) return 'default'
  if (score >= 60) return 'secondary'
  return 'destructive'
}

// ─── Component ──────────────────────────────────────────────────────

export function CandidateRankingView() {
  const { user, token } = useAuthStore()
  const [jobs, setJobs] = useState<Job[]>([])
  const [selectedJobId, setSelectedJobId] = useState<string>('')
  const [applications, setApplications] = useState<Application[]>([])
  const [rankings, setRankings] = useState<RankResult[]>([])
  const [loading, setLoading] = useState(false)
  const [rankingLoading, setRankingLoading] = useState(false)
  const [sortField, setSortField] = useState<SortField>('overallScore')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [filterLevel, setFilterLevel] = useState<FilterLevel>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // Load jobs
  useEffect(() => {
    if (!user) return
    const loadJobs = async () => {
      try {
        const profileRes = await fetch(`/api/auth/me?userId=${user.id}`)
        const profile = await profileRes.json()
        const res = await fetch(`/api/jobs?search=&limit=100`)
        if (res.ok) {
          const data = await res.json()
          let myJobs = data.jobs || []
          if (profile.corporateProfile) {
            myJobs = myJobs.filter((j: Job) => j.corporateId === profile.corporateProfile.id)
          }
          setJobs(myJobs)
        }
      } catch (err) {
        console.error('Failed to load jobs:', err)
      }
    }
    loadJobs()
  }, [user])

  // Load applications for selected job
  const loadApplications = useCallback(async (jobId: string) => {
    setLoading(true)
    setRankings([])
    setSelectedIds(new Set())
    try {
      const res = await apiFetch(`/api/applications?jobId=${jobId}`)
      if (res.ok) {
        const data = await res.json()
        setApplications(data.applications || data || [])
      }
    } catch (err) {
      console.error('Failed to load applications:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (selectedJobId) {
      loadApplications(selectedJobId)
    }
  }, [selectedJobId, loadApplications])

  // Run AI ranking
  const runRanking = async () => {
    if (!selectedJobId || !applications.length || !token) return
    setRankingLoading(true)
    try {
      const job = jobs.find((j) => j.id === selectedJobId)
      if (!job) return

      const candidates = applications.map((app) => ({
        candidateId: app.userId,
        name: app.user?.name || 'Unknown',
        skills: app.resume?.skills ? JSON.parse(app.resume.skills).map((s: any) => typeof s === 'string' ? s : s.name || s) : [],
        experience: app.resume?.experience || '',
        education: app.resume?.education || '',
        summary: app.resume?.summary || '',
        resumeText: app.resume?.rawText || '',
      }))

      const res = await fetch('/api/ai/rank-candidates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          job: {
            title: job.title,
            description: job.description,
            requiredSkills: job.skills ? job.skills.split(',').map((s: string) => s.trim()) : [],
            experienceLevel: job.experienceMin ? `${job.experienceMin}-${job.experienceMax || 'inf'} years` : undefined,
          },
          candidates,
        }),
      })

      if (res.ok) {
        const data = await res.json()
        setRankings(data.data || [])
        toast.success(`Ranked ${candidates.length} candidates successfully`)
      } else {
        const err = await res.json()
        toast.error(err.error || 'Ranking failed')
      }
    } catch (err) {
      toast.error('Failed to rank candidates')
    } finally {
      setRankingLoading(false)
    }
  }

  // Shortlist / Reject
  const updateApplicationStatus = async (appId: string, status: 'SHORTLISTED' | 'REJECTED') => {
    try {
      const res = await apiFetch(`/api/applications/${appId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (res.ok) {
        setApplications((prev) =>
          prev.map((a) => (a.id === appId ? { ...a, status } : a))
        )
        toast.success(`Application ${status === 'SHORTLISTED' ? 'shortlisted' : 'rejected'}`)
      } else {
        const data = await res.json().catch(() => null)
        toast.error(data?.error || 'Failed to update status')
      }
    } catch {
      toast.error('Failed to update status')
    }
  }

  // Bulk actions
  const bulkAction = async (status: 'SHORTLISTED' | 'REJECTED') => {
    if (!selectedIds.size) return
    const promises: Promise<void>[] = []
    applications.forEach((app) => {
      if (selectedIds.has(app.userId)) {
        promises.push(updateApplicationStatus(app.id, status))
      }
    })
    await Promise.all(promises)
    setSelectedIds(new Set())
  }

  // Sort & filter
  const sortedRankings = rankings
    .filter((r) => {
      if (filterLevel === 'high') return r.overallScore >= 80
      if (filterLevel === 'medium') return r.overallScore >= 60 && r.overallScore < 80
      if (filterLevel === 'low') return r.overallScore < 60
      return true
    })
    .filter((r) => {
      if (!searchQuery) return true
      return r.name.toLowerCase().includes(searchQuery.toLowerCase())
    })
    .sort((a, b) => {
      const aVal = a[sortField]
      const bVal = b[sortField]
      return sortDir === 'desc' ? bVal - aVal : aVal - bVal
    })

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))
    } else {
      setSortField(field)
      setSortDir('desc')
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAll = () => {
    if (selectedIds.size === sortedRankings.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(sortedRankings.map((r) => r.candidateId)))
    }
  }

  const selectedJob = jobs.find((j) => j.id === selectedJobId)

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Brain className="h-6 w-6 text-purple-600" />
            AI Candidate Ranking
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Select a job to rank candidates using AI-powered analysis
          </p>
        </div>
      </div>

      {/* Job Selector */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-end">
            <div className="flex-1 w-full">
              <label className="text-sm font-medium text-gray-700 mb-1.5 block">Select Job Position</label>
              <Select value={selectedJobId} onValueChange={setSelectedJobId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose a job to rank candidates..." />
                </SelectTrigger>
                <SelectContent>
                  {jobs.map((job) => (
                    <SelectItem key={job.id} value={job.id}>
                      {job.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selectedJobId && (
              <Button
                onClick={runRanking}
                disabled={rankingLoading || !applications.length}
                className="bg-purple-600 hover:bg-purple-700 text-white gap-2"
              >
                {rankingLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Zap className="h-4 w-4" />
                )}
                {rankingLoading ? 'Ranking...' : 'Run AI Ranking'}
              </Button>
            )}
          </div>
          {selectedJob && (
            <div className="mt-3 flex flex-wrap gap-2">
              {selectedJob.skills?.split(',').map((skill, i) => (
                <Badge key={i} variant="outline" className="text-xs">
                  {skill.trim()}
                </Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
          <span className="ml-3 text-gray-600">Loading applications...</span>
        </div>
      )}

      {/* Applications loaded but no rankings yet */}
      {!loading && selectedJobId && applications.length > 0 && rankings.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center">
            <Brain className="h-12 w-12 text-purple-300 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-gray-700">
              {applications.length} Applications Found
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              Click &ldquo;Run AI Ranking&rdquo; to analyze and rank all candidates
            </p>
          </CardContent>
        </Card>
      )}

      {/* No applications */}
      {!loading && selectedJobId && applications.length === 0 && (
        <Card>
          <CardContent className="p-8 text-center">
            <Users className="h-12 w-12 text-gray-300 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-gray-700">No Applications Yet</h3>
            <p className="text-sm text-gray-500 mt-1">
              This job hasn&apos;t received any applications yet
            </p>
          </CardContent>
        </Card>
      )}

      {/* Rankings */}
      {rankings.length > 0 && (
        <>
          {/* Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
                <Input
                  placeholder="Search candidates..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 w-56"
                />
              </div>
              <Select value={filterLevel} onValueChange={(v) => setFilterLevel(v as FilterLevel)}>
                <SelectTrigger className="w-36">
                  <Filter className="h-4 w-4 mr-1" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Scores</SelectItem>
                  <SelectItem value="high">High (80+)</SelectItem>
                  <SelectItem value="medium">Medium (60-79)</SelectItem>
                  <SelectItem value="low">Low (&lt;60)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">{selectedIds.size} selected</span>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1 text-emerald-600 border-emerald-300 hover:bg-emerald-50"
                  onClick={() => bulkAction('SHORTLISTED')}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Bulk Shortlist
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1 text-red-500 border-red-300 hover:bg-red-50"
                  onClick={() => bulkAction('REJECTED')}
                >
                  <XCircle className="h-3.5 w-3.5" /> Bulk Reject
                </Button>
              </div>
            )}
          </div>

          {/* Stats summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Candidates', value: rankings.length, icon: Users, color: 'text-purple-600' },
              { label: 'High Match', value: rankings.filter((r) => r.overallScore >= 80).length, icon: Star, color: 'text-emerald-600' },
              { label: 'Medium Match', value: rankings.filter((r) => r.overallScore >= 60 && r.overallScore < 80).length, icon: TrendingUp, color: 'text-amber-600' },
              { label: 'Low Match', value: rankings.filter((r) => r.overallScore < 60).length, icon: AlertCircle, color: 'text-red-500' },
            ].map((stat) => (
              <Card key={stat.label}>
                <CardContent className="p-3 flex items-center gap-3">
                  <stat.icon className={`h-5 w-5 ${stat.color}`} />
                  <div>
                    <p className="text-xs text-gray-500">{stat.label}</p>
                    <p className="text-lg font-bold text-gray-900">{stat.value}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Sort header */}
          <div className="flex items-center gap-2 text-xs text-gray-500 font-medium px-4">
            <Checkbox
              checked={selectedIds.size === sortedRankings.length && sortedRankings.length > 0}
              onCheckedChange={selectAll}
              className="mr-1"
            />
            {([
              ['overallScore', 'Overall'],
              ['skillMatch', 'Skills'],
              ['experienceMatch', 'Experience'],
              ['educationMatch', 'Education'],
              ['cultureFit', 'Culture Fit'],
            ] as [SortField, string][]).map(([field, label]) => (
              <button
                key={field}
                onClick={() => toggleSort(field)}
                className="flex items-center gap-1 hover:text-gray-700 transition-colors"
              >
                {label}
                <ArrowUpDown className="h-3 w-3" />
              </button>
            ))}
          </div>

          {/* Ranked candidate list */}
          <div className="space-y-3">
            {sortedRankings.map((rank, idx) => {
              const app = applications.find((a) => a.userId === rank.candidateId)
              const isSelected = selectedIds.has(rank.candidateId)
              const isExpanded = expandedId === rank.candidateId

              return (
                <Card key={rank.candidateId} className={`transition-all ${isSelected ? 'ring-2 ring-purple-400' : ''}`}>
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleSelect(rank.candidateId)}
                        className="mt-1"
                      />

                      {/* Rank number */}
                      <div className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm bg-purple-100 text-purple-700">
                        {idx + 1}
                      </div>

                      {/* Main info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-semibold text-gray-900">{rank.name}</h4>
                          <Badge variant={scoreBadgeVariant(rank.overallScore)} className="text-xs">
                            {rank.overallScore}% match
                          </Badge>
                          {app?.status === 'SHORTLISTED' && (
                            <Badge className="text-xs bg-emerald-100 text-emerald-700">Shortlisted</Badge>
                          )}
                          {app?.status === 'REJECTED' && (
                            <Badge variant="destructive" className="text-xs">Rejected</Badge>
                          )}
                        </div>

                        {/* Score bars */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                          {([
                            ['skillMatch', 'Skills', rank.skillMatch],
                            ['experienceMatch', 'Experience', rank.experienceMatch],
                            ['educationMatch', 'Education', rank.educationMatch],
                            ['cultureFit', 'Culture Fit', rank.cultureFit],
                          ] as [string, string, number][]).map(([key, label, score]) => (
                            <div key={key} className="space-y-1">
                              <div className="flex justify-between text-xs">
                                <span className="text-gray-500">{label}</span>
                                <span className={`font-medium ${scoreColor(score)}`}>{score}%</span>
                              </div>
                              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${scoreBarColor(score)}`}
                                  style={{ width: `${score}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {app && app.status !== 'SHORTLISTED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1 text-emerald-600 border-emerald-300 hover:bg-emerald-50 h-8"
                            onClick={() => updateApplicationStatus(app.id, 'SHORTLISTED')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Shortlist</span>
                          </Button>
                        )}
                        {app && app.status !== 'REJECTED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="gap-1 text-red-500 border-red-300 hover:bg-red-50 h-8"
                            onClick={() => updateApplicationStatus(app.id, 'REJECTED')}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Reject</span>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8"
                          onClick={() => setExpandedId(isExpanded ? null : rank.candidateId)}
                        >
                          <ChevronDown className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                        </Button>
                      </div>
                    </div>

                    {/* Expanded details */}
                    {isExpanded && (
                      <div className="mt-4 pt-3 border-t border-gray-100 space-y-3">
                        {rank.reasons.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-gray-500 mb-1.5">AI Analysis</p>
                            <ul className="space-y-1">
                              {rank.reasons.map((reason, i) => (
                                <li key={i} className="text-sm text-gray-700 flex items-start gap-2">
                                  <span className="text-purple-500 mt-0.5">•</span>
                                  {reason}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2">
                          {app?.resume?.id && (
                            <Button size="sm" variant="outline" className="gap-1 h-8">
                              <FileText className="h-3.5 w-3.5" /> View Resume
                            </Button>
                          )}
                          {app && (
                            <Button size="sm" variant="outline" className="gap-1 h-8">
                              <Calendar className="h-3.5 w-3.5" /> Schedule Interview
                            </Button>
                          )}
                          {app?.user?.email && (
                            <Button size="sm" variant="outline" className="gap-1 h-8">
                              <Mail className="h-3.5 w-3.5" /> Contact
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
