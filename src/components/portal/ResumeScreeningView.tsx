'use client'

import { useState, useRef } from 'react'
import { useAuthStore } from '@/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'
import {
  Upload, FileText, Brain, CheckCircle2, XCircle, Loader2,
  Search, Zap, Star, TrendingUp, GraduationCap, Heart,
  Users, AlertCircle, ChevronDown, ChevronUp, Briefcase,
  FileUp, X, Eye, ArrowUpDown,
} from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────────

interface Job {
  id: string
  title: string
  description?: string
  skills?: string
  corporateId: string
}

interface UploadedResume {
  id: string
  fileName: string
  fileSize: number
  rawText: string
  status: 'pending' | 'parsing' | 'parsed' | 'error'
  parsedData?: {
    name: string
    email: string
    phone: string
    skills: string[]
    education: any[]
    experience: any[]
    summary: string
  }
  rankScore?: {
    overallScore: number
    skillMatch: number
    experienceMatch: number
    educationMatch: number
    cultureFit: number
    reasons: string[]
  }
  action?: 'shortlist' | 'reject' | null
}

// ─── Helpers ────────────────────────────────────────────────────────

function scoreColor(score: number): string {
  if (score >= 80) return 'text-emerald-600'
  if (score >= 60) return 'text-amber-600'
  return 'text-red-500'
}

function scoreBarColor(score: number): string {
  if (score >= 80) return 'bg-emerald-500'
  if (score >= 60) return 'bg-amber-500'
  return 'bg-red-500'
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1048576).toFixed(1)} MB`
}

// ─── Component ──────────────────────────────────────────────────────

export function ResumeScreeningView() {
  const { user, token } = useAuthStore()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [selectedJobId, setSelectedJobId] = useState<string>('')
  const [resumes, setResumes] = useState<UploadedResume[]>([])
  const [loading, setLoading] = useState(false)
  const [parseLoading, setParseLoading] = useState(false)
  const [rankLoading, setRankLoading] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<'score' | 'name'>('score')

  // Load jobs on mount
  useState(() => {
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
      } catch {}
    }
    loadJobs()
  })

  // Handle file upload
  const handleFiles = async (files: FileList | null) => {
    if (!files || !files.length) return

    const newResumes: UploadedResume[] = []

    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      const text = await file.text()
      newResumes.push({
        id: `upload-${Date.now()}-${i}`,
        fileName: file.name,
        fileSize: file.size,
        rawText: text,
        status: 'pending',
      })
    }

    setResumes((prev) => [...prev, ...newResumes])
    toast.success(`${files.length} resume(s) uploaded`)
  }

  // Handle ZIP upload
  const handleZipUpload = async (file: File) => {
    try {
      const JSZip = (await import('jszip')).default
      const zip = await JSZip.loadAsync(file)
      const newResumes: UploadedResume[] = []
      let idx = 0

      for (const [filename, zipEntry] of Object.entries(zip.files)) {
        if (zipEntry.dir) continue
        if (!/\.(txt|pdf|docx?|md)$/i.test(filename)) continue

        const text = await zipEntry.async('string')
        newResumes.push({
          id: `zip-${Date.now()}-${idx++}`,
          fileName: filename,
          fileSize: text.length,
          rawText: text,
          status: 'pending',
        })
      }

      setResumes((prev) => [...prev, ...newResumes])
      toast.success(`Extracted ${newResumes.length} resumes from ZIP`)
    } catch {
      toast.error('Failed to extract ZIP file')
    }
  }

  // Parse all resumes
  const parseAllResumes = async () => {
    if (!token) {
      toast.error('Please log in to use AI features')
      return
    }

    const pendingResumes = resumes.filter((r) => r.status === 'pending' || r.status === 'error')
    if (!pendingResumes.length) {
      toast.info('All resumes are already parsed')
      return
    }

    setParseLoading(true)
    let parsed = 0

    for (const resume of pendingResumes) {
      setResumes((prev) =>
        prev.map((r) => (r.id === resume.id ? { ...r, status: 'parsing' as const } : r))
      )

      try {
        const res = await fetch('/api/ai/resume-parse', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ resumeText: resume.rawText }),
        })

        if (res.ok) {
          const data = await res.json()
          setResumes((prev) =>
            prev.map((r) =>
              r.id === resume.id
                ? { ...r, status: 'parsed' as const, parsedData: data.data }
                : r
            )
          )
          parsed++
        } else {
          setResumes((prev) =>
            prev.map((r) => (r.id === resume.id ? { ...r, status: 'error' as const } : r))
          )
        }
      } catch {
        setResumes((prev) =>
          prev.map((r) => (r.id === resume.id ? { ...r, status: 'error' as const } : r))
        )
      }
    }

    setParseLoading(false)
    toast.success(`Parsed ${parsed} of ${pendingResumes.length} resumes`)
  }

  // Rank all parsed resumes against selected job
  const rankAllResumes = async () => {
    if (!token || !selectedJobId) {
      toast.error('Please select a job first')
      return
    }

    const parsedResumes = resumes.filter((r) => r.status === 'parsed' && r.parsedData)
    if (!parsedResumes.length) {
      toast.error('No parsed resumes to rank. Parse resumes first.')
      return
    }

    const job = jobs.find((j) => j.id === selectedJobId)
    if (!job) return

    setRankLoading(true)

    try {
      const candidates = parsedResumes.map((r) => ({
        candidateId: r.id,
        name: r.parsedData?.name || r.fileName,
        skills: r.parsedData?.skills || [],
        experience: r.parsedData?.experience ? JSON.stringify(r.parsedData.experience) : '',
        education: r.parsedData?.education ? JSON.stringify(r.parsedData.education) : '',
        summary: r.parsedData?.summary || '',
        resumeText: r.rawText,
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
          },
          candidates,
        }),
      })

      if (res.ok) {
        const data = await res.json()
        const rankings = data.data || []

        setResumes((prev) =>
          prev.map((r) => {
            const rank = rankings.find((rr: any) => rr.candidateId === r.id)
            if (rank) {
              return {
                ...r,
                rankScore: {
                  overallScore: rank.overallScore,
                  skillMatch: rank.skillMatch,
                  experienceMatch: rank.experienceMatch,
                  educationMatch: rank.educationMatch,
                  cultureFit: rank.cultureFit,
                  reasons: rank.reasons,
                },
              }
            }
            return r
          })
        )
        toast.success(`Ranked ${rankings.length} resumes against "${job.title}"`)
      } else {
        toast.error('Ranking failed')
      }
    } catch {
      toast.error('Failed to rank resumes')
    } finally {
      setRankLoading(false)
    }
  }

  // Shortlist / reject a single resume
  const setAction = (id: string, action: 'shortlist' | 'reject') => {
    setResumes((prev) =>
      prev.map((r) => (r.id === id ? { ...r, action } : r))
    )
  }

  // Remove a resume
  const removeResume = (id: string) => {
    setResumes((prev) => prev.filter((r) => r.id !== id))
  }

  // Sorted resumes
  const sortedResumes = [...resumes].sort((a, b) => {
    if (sortBy === 'score') {
      return (b.rankScore?.overallScore || 0) - (a.rankScore?.overallScore || 0)
    }
    return (a.parsedData?.name || a.fileName).localeCompare(b.parsedData?.name || b.fileName)
  })

  const parsedCount = resumes.filter((r) => r.status === 'parsed').length
  const rankedCount = resumes.filter((r) => r.rankScore).length
  const shortlistedCount = resumes.filter((r) => r.action === 'shortlist').length
  const rejectedCount = resumes.filter((r) => r.action === 'reject').length

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <FileText className="h-6 w-6 text-purple-600" />
          Resume Screening
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Upload resumes, parse with AI, and rank against job requirements
        </p>
      </div>

      {/* Upload Section */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Upload className="h-4 w-4" /> Upload Resumes
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Individual files */}
            <div className="flex-1">
              <div
                className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:border-purple-400 hover:bg-purple-50/50 transition-colors cursor-pointer"
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }}
                onDrop={(e) => { e.preventDefault(); handleFiles(e.dataTransfer.files) }}
              >
                <FileUp className="h-8 w-8 text-gray-400 mx-auto mb-2" />
                <p className="text-sm text-gray-600 font-medium">
                  Drop files here or click to browse
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  Supports TXT, PDF, DOCX files
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".txt,.pdf,.docx,.doc,.md"
                  className="hidden"
                  onChange={(e) => handleFiles(e.target.files)}
                />
              </div>
            </div>

            {/* ZIP upload */}
            <div className="flex-1">
              <div
                className="border-2 border-dashed border-gray-200 rounded-lg p-6 text-center hover:border-purple-400 hover:bg-purple-50/50 transition-colors cursor-pointer"
                onClick={() => {
                  const input = document.createElement('input')
                  input.type = 'file'
                  input.accept = '.zip'
                  input.onchange = (e) => {
                    const file = (e.target as HTMLInputElement).files?.[0]
                    if (file) handleZipUpload(file)
                  }
                  input.click()
                }}
              >
                <Upload className="h-8 w-8 text-gray-400 mx-auto mb-2" />
                <p className="text-sm text-gray-600 font-medium">
                  Upload ZIP archive
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  Bulk upload resumes in a ZIP file
                </p>
              </div>
            </div>
          </div>

          {resumes.length > 0 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-sm text-gray-500">
                {resumes.length} resume(s) uploaded
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="text-red-500 hover:text-red-600"
                onClick={() => { setResumes([]); toast.success('All resumes cleared') }}
              >
                Clear All
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Job Selector & Actions */}
      {resumes.length > 0 && (
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-end">
              <div className="flex-1 w-full">
                <label className="text-sm font-medium text-gray-700 mb-1.5 block">
                  Compare Against Job
                </label>
                <Select value={selectedJobId} onValueChange={setSelectedJobId}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select a job position..." />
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
              <Button
                onClick={parseAllResumes}
                disabled={parseLoading}
                className="bg-purple-600 hover:bg-purple-700 text-white gap-2"
              >
                {parseLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4" />}
                Parse All
              </Button>
              <Button
                onClick={rankAllResumes}
                disabled={rankLoading || !selectedJobId || parsedCount === 0}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
              >
                {rankLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                Rank All
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary Stats */}
      {resumes.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Uploaded', value: resumes.length, icon: FileText, color: 'text-purple-600' },
            { label: 'Parsed', value: parsedCount, icon: Brain, color: 'text-blue-600' },
            { label: 'Ranked', value: rankedCount, icon: Star, color: 'text-amber-600' },
            { label: 'Shortlisted', value: shortlistedCount, icon: CheckCircle2, color: 'text-emerald-600' },
            { label: 'Rejected', value: rejectedCount, icon: XCircle, color: 'text-red-500' },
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
      )}

      {/* Resume List */}
      {sortedResumes.length > 0 && (
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-800">Resumes</h3>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setSortBy(sortBy === 'score' ? 'name' : 'score')}
            className="gap-1"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            Sort by {sortBy === 'score' ? 'Name' : 'Score'}
          </Button>
        </div>
      )}

      <div className="space-y-3">
        {sortedResumes.map((resume) => {
          const isExpanded = expandedId === resume.id

          return (
            <Card key={resume.id} className={`transition-all ${resume.action === 'shortlist' ? 'border-emerald-300' : resume.action === 'reject' ? 'border-red-300' : ''}`}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  {/* File icon */}
                  <div className={`flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center ${
                    resume.status === 'parsed' ? 'bg-purple-100 text-purple-600' :
                    resume.status === 'parsing' ? 'bg-blue-100 text-blue-600' :
                    resume.status === 'error' ? 'bg-red-100 text-red-600' :
                    'bg-gray-100 text-gray-500'
                  }`}>
                    {resume.status === 'parsing' ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <FileText className="h-5 w-5" />
                    )}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-semibold text-gray-900 truncate">
                        {resume.parsedData?.name || resume.fileName}
                      </h4>
                      <Badge variant="outline" className="text-xs">
                        {resume.status === 'pending' && 'Pending'}
                        {resume.status === 'parsing' && 'Parsing...'}
                        {resume.status === 'parsed' && 'Parsed'}
                        {resume.status === 'error' && 'Error'}
                      </Badge>
                      {resume.rankScore && (
                        <Badge className={`text-xs ${resume.rankScore.overallScore >= 80 ? 'bg-emerald-100 text-emerald-700' : resume.rankScore.overallScore >= 60 ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'}`}>
                          {resume.rankScore.overallScore}% match
                        </Badge>
                      )}
                      {resume.action === 'shortlist' && (
                        <Badge className="bg-emerald-100 text-emerald-700 text-xs">Shortlisted</Badge>
                      )}
                      {resume.action === 'reject' && (
                        <Badge variant="destructive" className="text-xs">Rejected</Badge>
                      )}
                    </div>

                    <p className="text-xs text-gray-500 mt-0.5">
                      {resume.fileName} • {formatFileSize(resume.fileSize)}
                    </p>

                    {/* Parsed data preview */}
                    {resume.parsedData && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {resume.parsedData.skills?.slice(0, 6).map((skill, i) => (
                          <Badge key={i} variant="secondary" className="text-[10px] px-1.5 py-0">
                            {skill}
                          </Badge>
                        ))}
                        {resume.parsedData.skills?.length > 6 && (
                          <span className="text-[10px] text-gray-400">+{resume.parsedData.skills.length - 6} more</span>
                        )}
                      </div>
                    )}

                    {/* Score bars */}
                    {resume.rankScore && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                        {([
                          ['skillMatch', 'Skills', resume.rankScore.skillMatch],
                          ['experienceMatch', 'Experience', resume.rankScore.experienceMatch],
                          ['educationMatch', 'Education', resume.rankScore.educationMatch],
                          ['cultureFit', 'Culture', resume.rankScore.cultureFit],
                        ] as [string, string, number][]).map(([key, label, score]) => (
                          <div key={key} className="space-y-1">
                            <div className="flex justify-between text-[10px]">
                              <span className="text-gray-500">{label}</span>
                              <span className={`font-medium ${scoreColor(score)}`}>{score}%</span>
                            </div>
                            <div className="h-1 bg-gray-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${scoreBarColor(score)}`}
                                style={{ width: `${score}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {resume.status === 'parsed' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-emerald-600 border-emerald-300 hover:bg-emerald-50 h-8"
                          onClick={() => setAction(resume.id, 'shortlist')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1 text-red-500 border-red-300 hover:bg-red-50 h-8"
                          onClick={() => setAction(resume.id, 'reject')}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8"
                      onClick={() => setExpandedId(isExpanded ? null : resume.id)}
                    >
                      {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 text-gray-400 hover:text-red-500"
                      onClick={() => removeResume(resume.id)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Expanded */}
                {isExpanded && (
                  <div className="mt-4 pt-3 border-t border-gray-100 space-y-3">
                    {resume.parsedData && (
                      <>
                        <div>
                          <p className="text-xs font-medium text-gray-500 mb-1">Contact</p>
                          <p className="text-sm text-gray-700">
                            {resume.parsedData.email && `${resume.parsedData.email} • `}
                            {resume.parsedData.phone || 'No phone'}
                          </p>
                        </div>
                        {resume.parsedData.summary && (
                          <div>
                            <p className="text-xs font-medium text-gray-500 mb-1">Summary</p>
                            <p className="text-sm text-gray-700">{resume.parsedData.summary}</p>
                          </div>
                        )}
                        {resume.parsedData.experience?.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-gray-500 mb-1">Experience</p>
                            {resume.parsedData.experience.map((exp: any, i: number) => (
                              <div key={i} className="text-sm text-gray-700 mb-1">
                                <span className="font-medium">{exp.role}</span> at {exp.company}
                                <span className="text-gray-400 ml-2">({exp.duration})</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {resume.parsedData.education?.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-gray-500 mb-1">Education</p>
                            {resume.parsedData.education.map((edu: any, i: number) => (
                              <div key={i} className="text-sm text-gray-700">
                                {edu.degree} in {edu.field} — {edu.institution} ({edu.year})
                              </div>
                            ))}
                          </div>
                        )}
                        {resume.parsedData.skills?.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-gray-500 mb-1">All Skills</p>
                            <div className="flex flex-wrap gap-1.5">
                              {resume.parsedData.skills.map((skill, i) => (
                                <Badge key={i} variant="outline" className="text-xs">{skill}</Badge>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                    {resume.rankScore?.reasons && resume.rankScore.reasons.length > 0 && (
                      <div>
                        <p className="text-xs font-medium text-gray-500 mb-1">AI Analysis</p>
                        <ul className="space-y-1">
                          {resume.rankScore!.reasons.map((reason, i) => (
                            <li key={i} className="text-sm text-gray-700 flex items-start gap-2">
                              <span className="text-purple-500 mt-0.5">•</span>
                              {reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
