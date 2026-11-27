'use client'

import { apiFetch } from '@/lib/api-client'
import { useState, useEffect } from 'react'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { toast } from 'sonner'
import {
  Calendar, Clock, Video, Phone, MapPin, User, FileText,
  Plus, ChevronRight, X, CheckCircle2, AlertCircle,
  Building2, Link2, MessageSquare, Send, Users,
} from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────

interface Application {
  id: string
  status: string
  user: { id: string; name: string; email: string; avatar?: string }
  job: { id: string; title: string; corporate: { companyName: string } }
}

interface Interview {
  id: string
  applicationId: string
  userId: string
  interviewerId?: string | null
  type: string
  scheduledAt: string
  duration: number
  status: string
  meetingLink?: string | null
  meetingType?: string | null
  notes?: string | null
  feedback?: string | null
  rating?: number | null
  createdAt: string
  user?: { id: string; name: string; email: string; avatar?: string }
  application?: Application
  interviewer?: { id: string; name: string; email: string } | null
}

type InterviewTypeOption = 'TECHNICAL' | 'HR' | 'BEHAVIORAL' | 'CODING' | 'VIDEO' | 'PHONE'
type MeetingTypeOption = 'google-meet' | 'zoom' | 'teams' | 'in-person'
type DurationOption = 30 | 45 | 60 | 90

const interviewTypes: { value: InterviewTypeOption; label: string; icon: any; color: string }[] = [
  { value: 'TECHNICAL', label: 'Technical', icon: FileText, color: '#06B6D4' },
  { value: 'HR', label: 'HR Round', icon: Users, color: '#f26405' },
  { value: 'BEHAVIORAL', label: 'Behavioral', icon: MessageSquare, color: '#F59E0B' },
  { value: 'CODING', label: 'Coding', icon: FileText, color: '#04a331' },
  { value: 'VIDEO', label: 'Video', icon: Video, color: '#8B5CF6' },
  { value: 'PHONE', label: 'Phone', icon: Phone, color: '#EC4899' },
]

const meetingTypes: { value: MeetingTypeOption; label: string; description: string }[] = [
  { value: 'google-meet', label: 'Google Meet', description: 'Generate a Google Meet link' },
  { value: 'zoom', label: 'Zoom', description: 'Zoom meeting (API integration pending)' },
  { value: 'teams', label: 'Microsoft Teams', description: 'Teams meeting (API integration pending)' },
  { value: 'in-person', label: 'In-Person', description: 'On-site interview at office' },
]

const durationOptions: { value: DurationOption; label: string }[] = [
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '60 min' },
  { value: 90, label: '90 min' },
]

// ─── Helper: Generate Google Meet Link ──────────────────────────

function generateGoogleMeetLink(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz'
  const seg = (len: number) => Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
  return `https://meet.google.com/${seg(3)}-${seg(4)}-${seg(3)}`
}

// ─── Main Component ─────────────────────────────────────────────

export function InterviewScheduler() {
  const { user } = useAuthStore()
  const { theme } = useTheme()

  const [interviews, setInterviews] = useState<Interview[]>([])
  const [applications, setApplications] = useState<Application[]>([])
  const [interviewers, setInterviewers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showScheduleDialog, setShowScheduleDialog] = useState(false)
  const [showFeedbackDialog, setShowFeedbackDialog] = useState(false)
  const [selectedInterview, setSelectedInterview] = useState<Interview | null>(null)
  const [statusFilter, setStatusFilter] = useState<string>('all')

  // Schedule form state
  const [selectedAppId, setSelectedAppId] = useState('')
  const [interviewType, setInterviewType] = useState<InterviewTypeOption>('TECHNICAL')
  const [meetingType, setMeetingType] = useState<MeetingTypeOption>('google-meet')
  const [scheduledDate, setScheduledDate] = useState('')
  const [scheduledTime, setScheduledTime] = useState('')
  const [duration, setDuration] = useState<DurationOption>(60)
  const [interviewerId, setInterviewerId] = useState('')
  const [meetingLink, setMeetingLink] = useState('')
  const [inPersonAddress, setInPersonAddress] = useState('')
  const [agendaNotes, setAgendaNotes] = useState('')
  const [scheduling, setScheduling] = useState(false)

  // Feedback form state
  const [feedback, setFeedback] = useState('')
  const [rating, setRating] = useState(0)

  // Load data
  useEffect(() => {
    loadData()
  }, [user])

  const loadData = async () => {
    if (!user) return
    setLoading(true)
    try {
      // Load interviews
      const intvRes = await apiFetch(`/api/interviews?candidateId=&status=`)
      if (intvRes.ok) {
        const data = await intvRes.json()
        setInterviews(data.interviews || [])
      }

      // Load applications (for scheduling new interviews)
      const appRes = await apiFetch(`/api/applications?userId=`)
      if (appRes.ok) {
        const data = await appRes.json()
        setApplications(data.applications || [])
      }

      // Load potential interviewers (corporate/recruiter users)
      try {
        const usersRes = await apiFetch(`/api/users?role=CORPORATE&limit=20`)
        if (usersRes.ok) {
          const data = await usersRes.json()
          setInterviewers(data.users || [])
        }
      } catch { /* non-critical */ }
    } catch (error) {
      console.error('Failed to load interview data:', error)
    } finally {
      setLoading(false)
    }
  }

  // Generate meeting link when meeting type changes
  useEffect(() => {
    if (meetingType === 'google-meet') {
      setMeetingLink(generateGoogleMeetLink())
    } else if (meetingType === 'zoom') {
      setMeetingLink('https://zoom.us/j/placeholder_needs_zoom_api')
    } else if (meetingType === 'teams') {
      setMeetingLink('https://teams.microsoft.com/l/meetup-join/placeholder')
    } else {
      setMeetingLink('')
    }
  }, [meetingType])

  const handleSchedule = async () => {
    if (!selectedAppId || !scheduledDate || !scheduledTime) {
      toast.error('Please fill in all required fields')
      return
    }

    const selectedApp = applications.find(a => a.id === selectedAppId)
    if (!selectedApp) {
      toast.error('Application not found')
      return
    }

    setScheduling(true)
    try {
      const scheduledAt = new Date(`${scheduledDate}T${scheduledTime}`).toISOString()
      const res = await apiFetch('/api/interviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: selectedAppId,
          interviewerId: interviewerId || undefined,
          type: interviewType,
          scheduledAt,
          duration,
          meetingLink: meetingType !== 'in-person' ? meetingLink : undefined,
          meetingType,
          notes: agendaNotes || undefined,
          userId: selectedApp.user.id,
        }),
      })

      if (res.ok) {
        const data = await res.json()
        toast.success('Interview scheduled successfully!')
        setShowScheduleDialog(false)
        resetForm()
        loadData()
      } else {
        const error = await res.json()
        toast.error(error.error || 'Failed to schedule interview')
      }
    } catch {
      toast.error('Failed to schedule interview')
    } finally {
      setScheduling(false)
    }
  }

  const handleAddFeedback = async () => {
    if (!selectedInterview) return

    try {
      const res = await apiFetch(`/api/interviews/${selectedInterview.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feedback,
          rating: rating > 0 ? rating : undefined,
          status: 'completed',
        }),
      })

      if (res.ok) {
        toast.success('Feedback submitted successfully')
        setShowFeedbackDialog(false)
        setSelectedInterview(null)
        setFeedback('')
        setRating(0)
        loadData()
      } else {
        toast.error('Failed to submit feedback')
      }
    } catch {
      toast.error('Failed to submit feedback')
    }
  }

  const handleCancelInterview = async (interviewId: string) => {
    try {
      const res = await apiFetch('/api/interviews', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: interviewId, status: 'cancelled' }),
      })

      if (res.ok) {
        toast.success('Interview cancelled')
        loadData()
      } else {
        toast.error('Failed to cancel interview')
      }
    } catch {
      toast.error('Failed to cancel interview')
    }
  }

  const resetForm = () => {
    setSelectedAppId('')
    setInterviewType('TECHNICAL')
    setMeetingType('google-meet')
    setScheduledDate('')
    setScheduledTime('')
    setDuration(60)
    setInterviewerId('')
    setMeetingLink('')
    setInPersonAddress('')
    setAgendaNotes('')
  }

  const filteredInterviews = interviews.filter(i =>
    statusFilter === 'all' ? true : i.status === statusFilter
  )

  const getStatusBadge = (status: string) => {
    const config: Record<string, { bg: string; text: string; label: string }> = {
      scheduled: { bg: '#ECFEFF', text: '#06B6D4', label: 'Scheduled' },
      rescheduled: { bg: '#FFFBEB', text: '#F59E0B', label: 'Rescheduled' },
      completed: { bg: '#F0FDF4', text: '#04a331', label: 'Completed' },
      cancelled: { bg: '#FEF2F2', text: '#EF4444', label: 'Cancelled' },
    }
    const c = config[status] || config.scheduled
    return (
      <Badge variant="outline" className="text-[10px] h-5 px-2 border-0 font-medium"
        style={{ backgroundColor: c.bg, color: c.text }}>
        {c.label}
      </Badge>
    )
  }

  const selectedApp = applications.find(a => a.id === selectedAppId)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#0f172a]">Interview Scheduling</h2>
          <p className="text-xs text-[#66789C] mt-1">Schedule and manage candidate interviews</p>
        </div>
        <Dialog open={showScheduleDialog} onOpenChange={setShowScheduleDialog}>
          <DialogTrigger asChild>
            <Button size="sm" className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs rounded-lg">
              <Plus className="h-3.5 w-3.5 mr-1" /> Schedule Interview
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-[#0f172a]">Schedule Interview</DialogTitle>
            </DialogHeader>

            <div className="space-y-5 mt-2">
              {/* Candidate Selection */}
              <div>
                <Label className="text-[#0f172a] font-medium text-sm">Select Application *</Label>
                <Select value={selectedAppId} onValueChange={setSelectedAppId}>
                  <SelectTrigger className="mt-1.5 border-[#E4E8EC]">
                    <SelectValue placeholder="Choose an application..." />
                  </SelectTrigger>
                  <SelectContent>
                    {applications.map(app => (
                      <SelectItem key={app.id} value={app.id}>
                        {app.user.name} — {app.job.title} at {app.job.corporate.companyName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Candidate Info Display */}
              {selectedApp && (
                <div className="bg-[#F9FAFB] rounded-xl p-4 border border-[#E4E8EC]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm"
                      style={{ background: `linear-gradient(to bottom right, ${theme.primary}, ${theme.primaryRing})` }}>
                      {selectedApp.user.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <div>
                      <h4 className="font-semibold text-[#0f172a] text-sm">{selectedApp.user.name}</h4>
                      <p className="text-[10px] text-[#66789C]">{selectedApp.user.email}</p>
                    </div>
                    <div className="ml-auto">
                      <Badge variant="outline" className="text-[10px] h-5 border-0 bg-[#ECFEFF] text-[#06B6D4]">
                        {selectedApp.status.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                  </div>
                </div>
              )}

              {/* Interview Type */}
              <div>
                <Label className="text-[#0f172a] font-medium text-sm">Interview Type *</Label>
                <div className="grid grid-cols-3 gap-2 mt-1.5">
                  {interviewTypes.map(t => (
                    <button key={t.value} type="button"
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-medium transition-all ${
                        interviewType === t.value
                          ? 'border-[var(--theme-primary)] bg-[var(--theme-primary-light)]'
                          : 'border-[#E4E8EC] hover:border-[#CBD5E1]'
                      }`}
                      style={interviewType === t.value ? { borderColor: theme.primary, backgroundColor: theme.primaryLight } : undefined}
                      onClick={() => setInterviewType(t.value)}>
                      <t.icon className="h-3.5 w-3.5" style={{ color: t.color }} />
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Date & Time */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-[#0f172a] font-medium text-sm">Date *</Label>
                  <Input type="date" value={scheduledDate} onChange={e => setScheduledDate(e.target.value)}
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                </div>
                <div>
                  <Label className="text-[#0f172a] font-medium text-sm">Time *</Label>
                  <Input type="time" value={scheduledTime} onChange={e => setScheduledTime(e.target.value)}
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                </div>
              </div>

              {/* Duration */}
              <div>
                <Label className="text-[#0f172a] font-medium text-sm">Duration</Label>
                <div className="flex gap-2 mt-1.5">
                  {durationOptions.map(d => (
                    <button key={d.value} type="button"
                      className={`px-4 py-2 rounded-xl border text-xs font-medium transition-all ${
                        duration === d.value
                          ? 'border-[var(--theme-primary)] bg-[var(--theme-primary-light)] text-[var(--theme-primary)]'
                          : 'border-[#E4E8EC] text-[#66789C] hover:border-[#CBD5E1]'
                      }`}
                      style={duration === d.value ? { borderColor: theme.primary, backgroundColor: theme.primaryLight, color: theme.primary } : undefined}
                      onClick={() => setDuration(d.value)}>
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Meeting Type */}
              <div>
                <Label className="text-[#0f172a] font-medium text-sm">Meeting Platform</Label>
                <div className="grid grid-cols-2 gap-2 mt-1.5">
                  {meetingTypes.map(m => (
                    <button key={m.value} type="button"
                      className={`p-3 rounded-xl border text-left transition-all ${
                        meetingType === m.value
                          ? 'border-[var(--theme-primary)] bg-[var(--theme-primary-light)]'
                          : 'border-[#E4E8EC] hover:border-[#CBD5E1]'
                      }`}
                      style={meetingType === m.value ? { borderColor: theme.primary, backgroundColor: theme.primaryLight } : undefined}
                      onClick={() => setMeetingType(m.value)}>
                      <p className="text-xs font-medium text-[#0f172a]">{m.label}</p>
                      <p className="text-[10px] text-[#66789C] mt-0.5">{m.description}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Meeting Link / Address */}
              {meetingType === 'in-person' ? (
                <div>
                  <Label className="text-[#0f172a] font-medium text-sm">Office Address</Label>
                  <Input value={inPersonAddress} onChange={e => setInPersonAddress(e.target.value)}
                    placeholder="123 Main St, City, State"
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                </div>
              ) : (
                <div>
                  <Label className="text-[#0f172a] font-medium text-sm">Meeting Link</Label>
                  <Input value={meetingLink} onChange={e => setMeetingLink(e.target.value)}
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                  <p className="text-[10px] text-[#66789C] mt-1">
                    {meetingType === 'google-meet' ? 'Auto-generated Google Meet link' : 'Link will need to be updated with actual meeting URL'}
                  </p>
                </div>
              )}

              {/* Interviewer Selection */}
              <div>
                <Label className="text-[#0f172a] font-medium text-sm">Interviewer (Optional)</Label>
                <Select value={interviewerId} onValueChange={setInterviewerId}>
                  <SelectTrigger className="mt-1.5 border-[#E4E8EC]">
                    <SelectValue placeholder="Select interviewer..." />
                  </SelectTrigger>
                  <SelectContent>
                    {interviewers.map((u: any) => (
                      <SelectItem key={u.id} value={u.id}>{u.name} ({u.email})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Notes/Agenda */}
              <div>
                <Label className="text-[#0f172a] font-medium text-sm">Agenda / Notes</Label>
                <Textarea value={agendaNotes} onChange={e => setAgendaNotes(e.target.value)}
                  placeholder="Topics to cover, preparation notes, etc."
                  className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)] min-h-[80px]" />
              </div>

              {/* Submit */}
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="outline" onClick={() => setShowScheduleDialog(false)}
                  className="border-[#E4E8EC] text-[#66789C]">
                  Cancel
                </Button>
                <Button onClick={handleSchedule} disabled={scheduling || !selectedAppId || !scheduledDate || !scheduledTime}
                  className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold rounded-lg">
                  {scheduling ? 'Scheduling...' : 'Schedule Interview'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Status Filters */}
      <div className="flex gap-2 flex-wrap">
        {['all', 'scheduled', 'rescheduled', 'completed', 'cancelled'].map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              statusFilter === s
                ? 'bg-[var(--theme-primary)] text-white'
                : 'bg-white border border-[#E4E8EC] text-[#66789C] hover:border-[#CBD5E1]'
            }`}
            style={statusFilter === s ? { backgroundColor: theme.primary } : undefined}>
            {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      {/* Interviews List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white rounded-xl p-4 border border-[#E4E8EC] animate-pulse">
              <div className="h-4 bg-[#F0F2F5] rounded w-1/3 mb-2" />
              <div className="h-3 bg-[#F0F2F5] rounded w-2/3" />
            </div>
          ))}
        </div>
      ) : filteredInterviews.length === 0 ? (
        <div className="bg-white rounded-xl p-8 text-center border border-[#E4E8EC]">
          <Calendar className="h-12 w-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm text-[#66789C]">No interviews found</p>
          <p className="text-xs text-[#66789C] mt-1">Schedule an interview to get started</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredInterviews.map((intv) => {
            const scheduledDate = new Date(intv.scheduledAt)
            const isUpcoming = intv.status === 'scheduled' && scheduledDate > new Date()
            return (
              <div key={intv.id} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E8EC]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl flex items-center justify-center border border-[#E4E8EC] flex-shrink-0"
                      style={{ background: `linear-gradient(to bottom right, ${theme.primary}1A, ${theme.primaryRing}1A)` }}>
                      <Calendar className="h-5 w-5" style={{ color: theme.primary }} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-[#0f172a] text-sm truncate">
                        {intv.user?.name || 'Candidate'}
                      </h3>
                      <p className="text-[10px] text-[#66789C] truncate">
                        {intv.application?.job?.title || 'Position'} &bull; {intv.application?.job?.corporate?.companyName || 'Company'}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <span className="text-[10px] text-[#66789C] flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5" />
                          {scheduledDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at {scheduledDate.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className="text-[10px] text-[#66789C]">• {intv.duration} min</span>
                        {intv.meetingLink && (
                          <a href={intv.meetingLink} target="_blank" rel="noopener noreferrer"
                            className="text-[10px] text-[var(--theme-primary)] flex items-center gap-1 hover:underline"
                            style={{ color: theme.primary }}>
                            <Link2 className="h-2.5 w-2.5" /> Join
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    {getStatusBadge(intv.status)}
                    <Badge variant="outline" className="text-[10px] h-5 px-2 border-0 bg-[#F9FAFB] text-[#66789C]">
                      {intv.type}
                    </Badge>
                  </div>
                </div>

                {/* Actions */}
                {intv.status !== 'cancelled' && intv.status !== 'completed' && (
                  <div className="flex justify-end gap-2 mt-3 pt-3 border-t border-[#F0F2F5]">
                    {isUpcoming && (
                      <>
                        <Button size="sm" variant="outline"
                          className="text-[10px] h-7 border-[#E4E8EC] text-[#66789C]"
                          onClick={() => {
                            setSelectedInterview(intv)
                            setShowFeedbackDialog(true)
                          }}>
                          Add Feedback
                        </Button>
                        <Button size="sm" variant="outline"
                          className="text-[10px] h-7 border-red-200 text-red-500 hover:bg-red-50"
                          onClick={() => handleCancelInterview(intv.id)}>
                          Cancel
                        </Button>
                      </>
                    )}
                  </div>
                )}

                {/* Completed interview feedback summary */}
                {intv.status === 'completed' && intv.feedback && (
                  <div className="mt-3 pt-3 border-t border-[#F0F2F5]">
                    <p className="text-[10px] text-[#66789C] font-medium mb-1">Feedback</p>
                    <p className="text-xs text-[#0f172a] line-clamp-2">{intv.feedback}</p>
                    {intv.rating && (
                      <div className="flex items-center gap-1 mt-1">
                        {[1,2,3,4,5].map(s => (
                          <span key={s} className={`text-xs ${s <= Math.round(intv.rating!) ? 'text-[#F59E0B]' : 'text-[#E4E8EC]'}`}>★</span>
                        ))}
                        <span className="text-[10px] text-[#66789C] ml-1">{intv.rating}/5</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Feedback Dialog */}
      <Dialog open={showFeedbackDialog} onOpenChange={setShowFeedbackDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#0f172a]">Add Interview Feedback</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 mt-2">
            {selectedInterview && (
              <p className="text-xs text-[#66789C]">
                Interview with <strong>{selectedInterview.user?.name}</strong> for {selectedInterview.application?.job?.title}
              </p>
            )}
            <div>
              <Label className="text-[#0f172a] font-medium text-sm">Rating</Label>
              <div className="flex gap-1 mt-1.5">
                {[1,2,3,4,5].map(s => (
                  <button key={s} type="button" onClick={() => setRating(s)}
                    className={`text-2xl transition-colors ${s <= rating ? 'text-[#F59E0B]' : 'text-[#E4E8EC]'}`}>
                    ★
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label className="text-[#0f172a] font-medium text-sm">Feedback</Label>
              <Textarea value={feedback} onChange={e => setFeedback(e.target.value)}
                placeholder="Share your assessment of the candidate..."
                className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)] min-h-[100px]" />
            </div>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setShowFeedbackDialog(false)}
                className="border-[#E4E8EC] text-[#66789C]">Cancel</Button>
              <Button onClick={handleAddFeedback}
                className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold rounded-lg">
                Submit Feedback
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
