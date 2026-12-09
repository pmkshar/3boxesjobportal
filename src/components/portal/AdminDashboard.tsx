'use client'

import { apiFetch, apiJson, apiErrorMessage } from '@/lib/api-client'
import { toast } from 'sonner'
import { useState, useMemo, useEffect } from 'react'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { Navbar } from '@/components/portal/Navbar'
import { AdminProfileView } from '@/components/portal/AdminProfileView'
import { ThemeSwitcher } from '@/components/portal/ThemeSwitcher'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Separator } from '@/components/ui/separator'
import { Banknote,
  LayoutDashboard, Users, Shield, Brain, Settings, FileText, Bot,
  LogOut, ChevronRight, Home, Calendar, X, Menu, ChevronLeft,
  Plus, Search, Filter, Download, Edit, Trash2, Eye, CheckCircle2,
  XCircle, Activity, Server, Briefcase, ClipboardList, UserCheck,
  Lock, Mail, Clock, AlertTriangle, ArrowUpRight, ArrowDownRight,
  PieChart, BarChart3, Save, RotateCcw, Upload, Zap, Thermometer,
  Timer, BookOpen, Award, Layers, Globe, Bell, ShieldCheck, Key,
  Monitor, Database, GraduationCap, MapPin, RefreshCw, Loader2, CheckCircle, XCircle as XCircleIcon,
  Megaphone, ScrollText, Building2, ExternalLink, MailCheck, User, MessageSquareHeart, LifeBuoy,
  LineChart, Newspaper,
  Inbox,
} from 'lucide-react'
import type { UserRole } from '@/lib/store'
import { ADMIN_VIEWS, getRoleLabel } from '@/lib/routes'
import { useRouteView, handleLinkClick } from '@/lib/use-route-view'
import { AIAgentDashboard } from '@/components/portal/AIAgentDashboard'
import { CandidateDetailsPage } from './CandidateDetailsPage'
import { CompanyVerificationView } from '@/components/portal/CompanyVerificationView'
import { CmsView } from '@/components/portal/CmsView'
import { AdManagerView } from '@/components/portal/AdManagerView'
import { AdminReportsView } from '@/components/portal/AdminReportsView'
import { InviteView } from '@/components/portal/InviteView'
import { DataSourcingView } from '@/components/portal/DataSourcingView'
import { AdminJobsView } from '@/components/portal/AdminJobsView'
import { AdminVisitorAnalyticsView } from '@/components/portal/AdminVisitorAnalyticsView'
import { AdminContentView } from '@/components/portal/AdminContentView'
import { AdminAnalyticsView } from '@/components/portal/AdminAnalyticsView'
import { EmailSettingsView } from '@/components/portal/EmailSettingsView'
import { SoftwareFeedbackView } from '@/components/portal/SoftwareFeedbackView'
import { NotificationsView } from '@/components/portal/NotificationsView'
import { AdminSupportTicketsView } from '@/components/portal/AdminSupportTicketsView'
import { AdminChatWidget } from '@/components/portal/AdminChatWidget'
import { DashboardBanner, AdminDonut, AdminStackedBars, AdminAreaChart, AdminRingStat, TopJobsTable, lastMonths, monthLabel } from '@/components/portal/AdminDashboardWidgets'
import { CandidateResumeViewer, type ResumeViewerTarget } from '@/components/portal/CandidateResumeViewer'
import { plainText } from '@/lib/text'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AreaChart, Area, XAxis, YAxis, Tooltip as ReTooltip, ResponsiveContainer, CartesianGrid } from 'recharts'

// ─── Types ──────────────────────────────────────────────────────────────

// Every admin section is a URL under /admin/<section>; the ids live in ADMIN_VIEWS (src/lib/routes.ts).
type AdminView = (typeof ADMIN_VIEWS)[number]

/** Browser-tab / breadcrumb title per section. */
const ADMIN_VIEW_TITLES: Record<AdminView, string> = {
  dashboard: 'Dashboard',
  profile: 'My Profile',
  users: 'User Management',
  candidates: 'Candidates',
  'company-verification': 'Company Verification',
  roles: 'Role & Access Management',
  interview: 'AI Interview Config',
  cms: 'Content Management',
  ads: 'Ad Manager',
  reports: 'Reports & Analytics',
  invite: 'Invite & Onboard',
  sourcing: 'Data Sourcing',
  'job-posts': 'Jobs & Companies',
  analytics: 'Analytics',
  'google-analytics': 'Google Analytics',
  'agent-team': 'Agent Team',
  content: 'Pages & Blog',
  email: 'Email & SMTP',
  settings: 'System Settings',
  'ai-agents': 'AI Agents',
  audit: 'Audit Logs',
  notifications: 'Notification Center',
  support: 'Support Tickets',
  feedback: 'Software Feedback',
}

interface ManagedUser {
  id: string
  name: string
  email: string
  role: UserRole
  status: 'active' | 'inactive' | 'suspended'
  lastLogin: string
  createdAt: string
  department?: string
  phone?: string
  location?: string
  skills?: string
  headline?: string
  experienceYears?: number
  education?: string
  avatar?: string | null
  expectedSalary?: number | string | null
  currentRole?: string
  currentCompany?: string
  availability?: string
  profileComplete?: number
}


/** "Active 6 hours ago" style staleness label for candidate cards. */
function candidateActiveAgo(iso?: string): string {
  if (!iso) return 'New'
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const h = Math.round(mins / 60)
  if (h < 48) return `${h} hr ago`
  return `${Math.round(h / 24)}d ago`
}

/** Salary chip text — numbers get ₹ formatting, free-text entries stay as written. */
function candidateSalaryText(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'number') return `₹${value.toLocaleString('en-IN')}`
  const text = String(value).trim()
  if (/[a-zA-Z]/.test(text)) return text
  const n = Number(text.replace(/[^0-9.]/g, ''))
  return !Number.isNaN(n) && n > 0 ? `₹${n.toLocaleString('en-IN')}` : text
}

/** Green skill chips with a "+N more" expander, like the candidate-database cards. */
function CandidateSkillChips({ skills }: { skills: string }) {
  const [expanded, setExpanded] = useState(false)
  const list = (skills || '').split(',').map((s) => s.trim()).filter(Boolean)
  if (list.length === 0) return null
  const shown = expanded ? list : list.slice(0, 3)
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {shown.map((s, i) => (
        <Badge key={i} variant="outline" className="h-6 px-2.5 text-[11px] font-medium bg-[#E9F9EF] border-[#BFE8CE] text-[#0E8345]">
          {s}
        </Badge>
      ))}
      {list.length > 3 && (
        <button onClick={() => setExpanded(!expanded)} className="text-xs font-medium text-[#4d7cff] hover:underline">
          {expanded ? 'Show less' : `+${list.length - 3} more`}
        </button>
      )}
    </div>
  )
}

interface Permission {
  module: string
  actions: { key: string; label: string }[]
}

interface RoleConfig {
  id: string
  name: string
  label: string
  isDefault: boolean
  permissions: Record<string, string[]> // moduleId -> action keys
}

interface AuditEntry {
  id: string
  user: string
  action: string
  target: string
  timestamp: string
  type: 'create' | 'update' | 'delete' | 'login' | 'config'
}

// ─── Constants ──────────────────────────────────────────────────────────

const MODULES: Permission[] = [
  { module: 'dashboard', actions: [
    { key: 'view', label: 'View' },
  ]},
  { module: 'jobs', actions: [
    { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
    { key: 'approve', label: 'Approve' },
  ]},
  { module: 'applications', actions: [
    { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
    { key: 'approve', label: 'Approve' },
  ]},
  { module: 'interviews', actions: [
    { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
    { key: 'approve', label: 'Approve' },
  ]},
  { module: 'training', actions: [
    { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
  ]},
  { module: 'analytics', actions: [
    { key: 'view', label: 'View' },
  ]},
  { module: 'users', actions: [
    { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
  ]},
  { module: 'roles', actions: [
    { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
  ]},
  { module: 'settings', actions: [
    { key: 'view', label: 'View' }, { key: 'edit', label: 'Edit' },
  ]},
  { module: 'reports', actions: [
    { key: 'view', label: 'View' }, { key: 'create', label: 'Create' },
    { key: 'edit', label: 'Edit' }, { key: 'delete', label: 'Delete' },
  ]},
]

const DEFAULT_ROLES: RoleConfig[] = [
  {
    id: 'super_admin', name: 'SUPER_ADMIN', label: 'Super Admin', isDefault: true,
    permissions: Object.fromEntries(MODULES.map(m => [m.module, m.actions.map(a => a.key)])),
  },
  {
    id: 'admin', name: 'ADMIN', label: 'Admin', isDefault: true,
    permissions: Object.fromEntries(MODULES.map(m => [m.module, m.actions.map(a => a.key)])),
  },
  {
    id: 'corporate', name: 'CORPORATE', label: 'Corporate', isDefault: true,
    permissions: {
      dashboard: ['view'], jobs: ['view','create','edit','delete'], applications: ['view','edit','approve'],
      interviews: ['view','create'], training: ['view'], analytics: ['view'],
      users: [], roles: [], settings: [], reports: ['view','create'],
    },
  },
  {
    id: 'recruiter', name: 'RECRUITER', label: 'Recruiter', isDefault: true,
    permissions: {
      dashboard: ['view'], jobs: ['view','create','edit'], applications: ['view','edit','approve'],
      interviews: ['view','create'], training: ['view'], analytics: ['view'],
      users: ['view'], roles: [], settings: [], reports: ['view'],
    },
  },
  {
    id: 'job_seeker', name: 'JOB_SEEKER', label: 'Job Seeker', isDefault: true,
    permissions: {
      dashboard: ['view'], jobs: ['view'], applications: ['view','create'],
      interviews: ['view','create'], training: ['view','create'], analytics: ['view'],
      users: [], roles: [], settings: [], reports: [],
    },
  },
  {
    id: 'hr_manager', name: 'HR_MANAGER', label: 'HR Manager', isDefault: true,
    permissions: {
      dashboard: ['view'], jobs: ['view','create','edit'], applications: ['view','edit','approve'],
      interviews: ['view','create','edit','approve'], training: ['view','create','edit'],
      analytics: ['view'], users: ['view','edit'], roles: [], settings: ['view'], reports: ['view','create'],
    },
  },
  {
    id: 'interviewer', name: 'INTERVIEWER', label: 'Interviewer', isDefault: true,
    permissions: {
      dashboard: ['view'], jobs: ['view'], applications: ['view'],
      interviews: ['view','create','edit'], training: ['view'],
      analytics: ['view'], users: [], roles: [], settings: [], reports: ['view'],
    },
  },
]

// ─── Demo Data ──────────────────────────────────────────────────────────

const DEMO_USERS: ManagedUser[] = []

const DEMO_AUDIT: AuditEntry[] = []

// ─── Navigation Items ──────────────────────────────────────────────────

const navItems: { id: AdminView; label: string; icon: any }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'profile', label: 'My Profile', icon: User },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'candidates', label: 'Candidates', icon: GraduationCap },
  { id: 'company-verification', label: 'Company Verify', icon: CheckCircle2 },
  { id: 'roles', label: 'Role & Access', icon: Shield },
  { id: 'interview', label: 'AI Interview Config', icon: Brain },
  { id: 'cms', label: 'CMS', icon: FileText },
  { id: 'ads', label: 'Ad Manager', icon: Megaphone },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'analytics', label: 'Analytics', icon: Activity },
  { id: 'google-analytics', label: 'Google Analytics', icon: LineChart },
  { id: 'content', label: 'Pages & Blog', icon: Newspaper },
  { id: 'invite', label: 'Invite & Onboard', icon: Mail },
  { id: 'sourcing', label: 'Data Sourcing', icon: Download },
  { id: 'job-posts', label: 'Jobs & Companies', icon: Briefcase },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'support', label: 'Support Tickets', icon: LifeBuoy },
  { id: 'feedback', label: 'Software Feedback', icon: MessageSquareHeart },
  { id: 'email', label: 'Email & SMTP', icon: MailCheck },
  { id: 'settings', label: 'System Settings', icon: Settings },
  { id: 'ai-agents', label: 'AI Agents', icon: Bot },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText },
]

/** Sections always offered in the mobile bottom bar; the rest are behind "More". */
const MOBILE_NAV_ITEMS: AdminView[] = ['dashboard', 'users', 'notifications', 'analytics']

// ─── Helper Components ─────────────────────────────────────────────────

function RoleBadge({ role }: { role: UserRole }) {
  const { theme } = useTheme()
  const colors: Record<string, string> = {
    SUPER_ADMIN: '#DC2626',
    ADMIN: '#ea5703',
    CORPORATE: '#0E0E23',
    RECRUITER: '#0E0E23',
    JOB_SEEKER: '#4d7cff',
    HR_MANAGER: '#0D9488',
    INTERVIEWER: '#D97706',
  }
  const c = colors[role] || theme.primary
  return (
    <Badge className="text-[10px] font-semibold border-0 rounded-full px-2.5 py-0.5"
      style={{ backgroundColor: `${c}18`, color: c }}>
      {role.replace(/_/g, ' ')}
    </Badge>
  )
}

function StatusBadge({ status }: { status: string }) {
  const cfg: Record<string, { bg: string; text: string; icon: any }> = {
    active: { bg: '#eff2fb', text: '#0E0E23', icon: CheckCircle2 },
    inactive: { bg: '#F3F4F6', text: '#6B7280', icon: XCircle },
    suspended: { bg: '#FEF2F2', text: '#DC2626', icon: AlertTriangle },
  }
  const c = cfg[status] || cfg.inactive
  const Icon = c.icon
  return (
    <Badge className="text-[10px] font-semibold border-0 rounded-full px-2.5 py-0.5 flex items-center gap-1"
      style={{ backgroundColor: c.bg, color: c.text }}>
      <Icon className="h-3 w-3" />{status.charAt(0).toUpperCase() + status.slice(1)}
    </Badge>
  )
}

function StatCard({ title, value, icon: Icon, change, changeDir, color }: {
  title: string; value: string | number; icon: any; change?: string; changeDir?: 'up' | 'down'; color: string
}) {
  const { theme } = useTheme()
  return (
    <Card className="border-[#E4E7F0] hover:shadow-md transition-shadow">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-[#7F839A] uppercase tracking-wide">{title}</p>
            <p className="text-2xl font-bold text-[#0E0E23] mt-1">{value}</p>
            {change && (
              <div className="flex items-center gap-1 mt-1.5">
                {changeDir === 'up' ? <ArrowUpRight className="h-3 w-3 text-blue-500" /> : <ArrowDownRight className="h-3 w-3 text-red-500" />}
                <span className={`text-xs font-medium ${changeDir === 'up' ? 'text-blue-600' : 'text-red-600'}`}>{change}</span>
                <span className="text-[10px] text-[#7F839A]">vs last month</span>
              </div>
            )}
          </div>
          <div className="h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: `${color}12`, color }}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Mini Pie Chart (CSS only) ────────────────────────────────────────

function PieChartVisual({ data }: { data: { label: string; value: number; color: string }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0)
  const cumulativeValues: number[] = []
  data.forEach((d) => {
    const prev = cumulativeValues.length > 0 ? cumulativeValues[cumulativeValues.length - 1] : 0
    cumulativeValues.push(prev + d.value)
  })
  const gradientStops = data.map((d, i) => {
    const start = i === 0 ? 0 : (cumulativeValues[i - 1] / total) * 100
    const end = (cumulativeValues[i] / total) * 100
    return `${d.color} ${start}% ${end}%`
  })
  const conicGradient = `conic-gradient(${gradientStops.join(', ')})`

  return (
    <div className="flex items-center gap-6">
      <div className="relative w-32 h-32 rounded-full flex-shrink-0" style={{ background: conicGradient }}>
        <div className="absolute inset-4 bg-white rounded-full flex items-center justify-center">
          <div className="text-center">
            <p className="text-lg font-bold text-[#0E0E23]">{total}</p>
            <p className="text-[9px] text-[#7F839A]">Total</p>
          </div>
        </div>
      </div>
      <div className="space-y-2">
        {data.map((d) => (
          <div key={d.label} className="flex items-center gap-2 text-sm">
            <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: d.color }} />
            <span className="text-[#0E0E23] font-medium">{d.label}</span>
            <span className="text-[#7F839A] text-xs ml-auto">{d.value}</span>
            <span className="text-[10px] text-[#7F839A]">({Math.round((d.value / total) * 100)}%)</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════
//  MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════════════

export function AdminDashboard() {
  const { user } = useAuthStore()
  const { theme } = useTheme()
  const router = useRouter()
  // The active section is the URL: /admin shows the dashboard, /admin/<section> that section.
  const { view: activeView, navigate, hrefFor } = useRouteView('/admin', ADMIN_VIEWS, ADMIN_VIEW_TITLES, { rootSections: true })
  // Signing out always returns to the public home page.
  const handleLogout = () => {
    useAuthStore.getState().logout()
    router.push('/')
  }
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // ─── User Management State ────────────────────────────────────────
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [userSearch, setUserSearch] = useState('')
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all')
  const [userStatusFilter, setUserStatusFilter] = useState<string>('all')
  const [userDialogOpen, setUserDialogOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null)
  const [viewingUser, setViewingUser] = useState<ManagedUser | null>(null)
  const [candidateDetails, setCandidateDetails] = useState<{ id: string; mode: 'view' | 'edit' } | null>(null)
  const [candidateResumeTarget, setCandidateResumeTarget] = useState<ResumeViewerTarget | null>(null)

  // Open a candidate's resume in the popup viewer (PDF inline, Word via mammoth).
  // Prefer a resume that actually has a stored file; builder-only resumes fall
  // back to a structured parsed-content preview instead of an error.
  const openCandidateResume = async (userId: string, displayName: string) => {
    try {
      const res = await apiFetch(`/api/users/${userId}`)
      const data = await res.json().catch(() => null)
      const resumes: any[] = data?.user?.resumes || []
      const fileBacked = resumes.find((r) => r?.id && r.uploadSource === true)
      const latest = resumes[0]
      if (fileBacked) {
        setCandidateResumeTarget({
          resumeId: fileBacked.id,
          fileName: fileBacked.fileName,
          title: fileBacked.title || `${displayName} — resume`,
        })
        return
      }
      if (latest?.id && (latest.uploadSource === true || latest.fileName)) {
        setCandidateResumeTarget({ resumeId: latest.id, fileName: latest.fileName, title: latest.title || `${displayName} — resume` })
        return
      }
      if (latest && (latest.summary || latest.education || latest.experience || latest.certifications)) {
        setCandidateResumeTarget({
          title: latest.title || `${displayName} — resume`,
          parsed: {
            summary: latest.summary || null,
            education: latest.education || null,
            experience: latest.experience || null,
            certifications: latest.certifications || null,
          },
        })
        return
      }
      toast.info(`${displayName} has no resume content yet.`)
    } catch {
      toast.error('Could not open the resume. Please try again.')
    }
  }

  // Permanently remove a candidate account (with confirmation) and refresh the list.
  const deleteCandidateAccount = async (userId: string, displayName: string) => {
    if (!window.confirm(`Delete ${displayName}'s account permanently? Their profile, resumes and applications will be removed. This cannot be undone.`)) return
    try {
      const res = await apiFetch(`/api/users/${userId}`, { method: 'DELETE' })
      const data = await res.json().catch(() => null)
      if (res.ok) {
        toast.success(`${displayName}'s account was deleted.`)
        fetchRealUsers()
        setCandidateDetails(null)
      } else {
        toast.error(data?.error || 'The account could not be deleted.')
      }
    } catch {
      toast.error('The account could not be deleted. Please try again.')
    }
  }
  const [userForm, setUserForm] = useState({ name: '', email: '', role: 'JOB_SEEKER' as UserRole, department: '', status: 'active' as ManagedUser['status'] })
  /** While POST /api/users is in flight. */
  const [savingUser, setSavingUser] = useState(false)
  /** Success panel shown after a real creation: temporary password + welcome-email status. */
  const [createdResult, setCreatedResult] = useState<{ name: string; email: string; tempPassword: string; emailSent: boolean; emailError?: string } | null>(null)

  // ─── Real Stats from /api/data-refresh (Neon DB) ─────────────────
  const [realStats, setRealStats] = useState<{ users: number; companies: number; jobs: number; activeJobs: number; courses: number } | null>(null)
  const [systemHealthLabel, setSystemHealthLabel] = useState<string>('OK')

  useEffect(() => {
    fetchRealStats()
    fetchDashboardExtras()
  }, [])

  // Latest applications, newest active jobs and the support-ticket counters
  // for the dashboard widgets — all live, no mock data.
  const fetchDashboardExtras = async () => {
    try {
      const [appsRes, ticketsRes, jobsRes] = await Promise.all([
        apiFetch('/api/applications'),
        apiFetch('/api/support/tickets'),
        apiFetch('/api/jobs?limit=8'),
      ])
      if (appsRes.ok) {
        const data = await appsRes.json().catch(() => null)
        const all = (data?.applications || []).slice(0, 500)
        setDashAppsAll(all)
        setDashApplications(all.slice(0, 6))
      }
      if (ticketsRes.ok) {
        const data = await ticketsRes.json().catch(() => null)
        setDashTicketStats({
          open: data?.stats?.open || 0,
          progress: data?.stats?.progress || 0,
          total: data?.stats?.total || 0,
        })
      }
      if (jobsRes.ok) {
        const data = await jobsRes.json().catch(() => null)
        const list = (data?.jobs || data?.data || []).slice(0, 6)
        setDashJobs(list)
      }
    } catch { /* widgets render with what arrived */ }
  }

  const fetchRealStats = async () => {
    try {
      const res = await apiFetch('/api/data-refresh')
      if (res.ok) {
        const data = await res.json()
        if (data.stats) {
          setRealStats({
            users: data.stats.users || 0,
            companies: data.stats.companies || 0,
            jobs: data.stats.jobs || 0,
            activeJobs: data.stats.activeJobs || 0,
            courses: data.stats.trainingCourses || 0,
          })
          setSystemHealthLabel('OK')
        }
      }
    } catch { /* keep null */ }
  }

  // Fetch real users from the API
  const fetchRealUsers = async () => {
    try {
      const res = await apiFetch('/api/users')
      if (res.ok) {
        const data = await res.json()
        const apiUsers: ManagedUser[] = (data.users || []).map((u: any) => ({
          id: u.id,
          name: u.name || 'Unknown',
          email: u.email || '',
          role: u.role || 'JOB_SEEKER',
          status: u.isActive ? 'active' : 'inactive',
          lastLogin: u.updatedAt || u.createdAt || new Date().toISOString(),
          createdAt: u.createdAt || new Date().toISOString().split('T')[0],
          department: u.corporateProfile?.companyName || u.recruiterProfile?.agencyName || u.jobSeekerProfile?.currentCompany || '',
          phone: u.phone || '',
          location: u.location || '',
          skills: u.jobSeekerProfile?.skills || '',
          headline: u.jobSeekerProfile?.headline || '',
          experienceYears: u.jobSeekerProfile?.experienceYears || 0,
          education: u.jobSeekerProfile?.education || '',
          avatar: u.avatar || null,
          expectedSalary: u.jobSeekerProfile?.expectedSalary ?? null,
          currentRole: u.jobSeekerProfile?.currentRole || '',
          currentCompany: u.jobSeekerProfile?.currentCompany || '',
          availability: u.jobSeekerProfile?.availability || '',
          profileComplete: u.jobSeekerProfile?.profileComplete ?? null,
        }))
        setUsers(apiUsers)
      }
    } catch (err) {
      console.error('Failed to fetch users:', err)
      // Do NOT fall back to DEMO_USERS (it's empty now — no fake personas)
      setUsers([])
    }
  }

  // Load real users on mount
  useEffect(() => { fetchRealUsers() }, [])

  // ─── Real audit trail + dashboard extras ──────────────────────────
  const fetchAuditLog = async () => {
    try {
      setAuditLoading(true)
      const res = await apiFetch('/api/admin/audit?pageSize=200')
      if (res.ok) {
        const data = await res.json()
        const typeFor = (action: string): AuditEntry['type'] =>
          action.startsWith('LOGIN_FAILED') ? 'login' :
          action === 'LOGIN' ? 'login' :
          action === 'CREATE' ? 'create' :
          action === 'UPDATE' ? 'update' :
          action === 'DELETE' ? 'delete' : 'config'
        setAuditLog(((data as any).entries || []).map((r: any) => ({
          id: r.id,
          user: r.actorEmail || r.actorName || 'system',
          action: r.entityLabel || `${r.action} ${r.entityType}`,
          target: r.details ? `${r.action} — ${r.details}` : `${r.action} · ${r.entityType}`,
          timestamp: r.createdAt,
          type: typeFor(r.action || ''),
        })))
      } else {
        setAuditLog([])
      }
    } catch {
      setAuditLog([])
    } finally {
      setAuditLoading(false)
    }
  }

  const [chartData, setChartData] = useState<Array<{ month: string; count: number }>>([])
  const [dashApplications, setDashApplications] = useState<any[]>([])
  const [dashAppsAll, setDashAppsAll] = useState<any[]>([])
  const [dashJobs, setDashJobs] = useState<any[]>([])
  const [dashTicketStats, setDashTicketStats] = useState({ open: 0, progress: 0, total: 0 })
  const [analyticsSummary, setAnalyticsSummary] = useState<{ totalApplications?: number; interviewsCompleted?: number } | null>(null)
  const [companies, setCompanies] = useState<Array<{ companyName: string; companyLogo?: string; location?: string; industry?: string; isVerified?: boolean }>>([])

  useEffect(() => {
    fetchAuditLog()
    apiFetch('/api/admin/analytics').then((res) => {
      if (res.ok) res.json().then((d: any) => {
        setChartData((d?.applicationsPerMonth || []).map((m: any) => ({ month: String(m.month ?? ''), count: Number(m.count ?? 0) })))
        setAnalyticsSummary(d?.summary || null)
      })
    }).catch(() => { /* chart stays empty — no fake data */ })
    apiFetch('/api/admin/companies').then((res) => {
      if (res.ok) res.json().then((d: any) => setCompanies(d?.companies || []))
    }).catch(() => { /* panel shows empty state */ })
  }, [])

  // ─── Role Management State ────────────────────────────────────────
  const [roles, setRoles] = useState<RoleConfig[]>([...DEFAULT_ROLES])
  const [roleDialogOpen, setRoleDialogOpen] = useState(false)
  const [newRoleName, setNewRoleName] = useState('')
  const [newRoleLabel, setNewRoleLabel] = useState('')
  const [rolePreset, setRolePreset] = useState<'full' | 'readonly' | 'none'>('readonly')
  const [selectedRoleId, setSelectedRoleId] = useState<string>('super_admin')

  // ─── AI Interview Config State ────────────────────────────────────
  const [interviewConfig, setInterviewConfig] = useState({
    categories: [
      { id: '1', name: 'Technical Skills', weight: 35, questions: 8 },
      { id: '2', name: 'Communication', weight: 20, questions: 5 },
      { id: '3', name: 'Problem Solving', weight: 25, questions: 6 },
      { id: '4', name: 'Cultural Fit', weight: 10, questions: 3 },
      { id: '5', name: 'Leadership', weight: 10, questions: 3 },
    ],
    scoring: [
      { competency: 'Technical Depth', maxScore: 10, rubric: 'Assesses depth of technical knowledge and ability to apply concepts' },
      { competency: 'Code Quality', maxScore: 10, rubric: 'Evaluates code structure, naming, and best practices' },
      { competency: 'Communication', maxScore: 10, rubric: 'Measures clarity of expression and articulation' },
      { competency: 'Problem Decomposition', maxScore: 10, rubric: 'Ability to break complex problems into manageable parts' },
      { competency: 'Adaptability', maxScore: 10, rubric: 'Response to changing requirements and edge cases' },
    ],
    duration: { min: 15, max: 60, default: 30 },
    aiModel: { provider: 'openai', model: 'gpt-4o', temperature: 0.7 },
  })

  // ─── Audit Log State ─────────────────────────────────────────────
  // JobBox-style A–Z filter for the Candidates grid
  const [candidateLetter, setCandidateLetter] = useState('all')
  const [candidatePage, setCandidatePage] = useState(1)
  const CANDIDATE_PAGE_SIZE = 6

  // Real audit trail from /api/admin/audit — the table is written on every
  // login (success or failure) and every data mutation (see src/lib/audit.ts).
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([])
  const [auditLoading, setAuditLoading] = useState(true)
  const [auditUserFilter, setAuditUserFilter] = useState<string>('all')
  const [auditTypeFilter, setAuditTypeFilter] = useState<string>('all')
  const [auditDateFilter, setAuditDateFilter] = useState('')

  // ─── Data Refresh State (Super Admin only) ────────────────────
  const [refreshStatus, setRefreshStatus] = useState<'idle' | 'checking' | 'refreshing' | 'success' | 'error'>('idle')
  const [refreshData, setRefreshData] = useState<any>(null)
  const [lastRefreshResult, setLastRefreshResult] = useState<any>(null)
  const [lastRefreshTime, setLastRefreshTime] = useState<string | null>(null)

  // ─── Computed ────────────────────────────────────────────────────
  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const matchSearch = u.name.toLowerCase().includes(userSearch.toLowerCase()) ||
        u.email.toLowerCase().includes(userSearch.toLowerCase())
      const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter
      const matchStatus = userStatusFilter === 'all' || u.status === userStatusFilter
      return matchSearch && matchRole && matchStatus
    })
  }, [users, userSearch, userRoleFilter, userStatusFilter])

  const filteredAudit = useMemo(() => {
    return auditLog.filter(a => {
      const matchUser = auditUserFilter === 'all' || a.user === auditUserFilter
      const matchType = auditTypeFilter === 'all' || a.type === auditTypeFilter
      const matchDate = !auditDateFilter || a.timestamp.startsWith(auditDateFilter)
      return matchUser && matchType && matchDate
    })
  }, [auditLog, auditUserFilter, auditTypeFilter, auditDateFilter])

  const userDistribution = useMemo(() => {
    const counts: Record<string, number> = {}
    users.forEach(u => { counts[u.role] = (counts[u.role] || 0) + 1 })
    const colors: Record<string, string> = {
      SUPER_ADMIN: '#DC2626', ADMIN: '#ea5703', CORPORATE: '#0E0E23',
      RECRUITER: '#0E0E23', JOB_SEEKER: '#4d7cff', HR_MANAGER: '#0D9488', INTERVIEWER: '#D97706',
    }
    return Object.entries(counts).map(([role, count]) => ({
      label: role.replace(/_/g, ' '), value: count, color: colors[role] || theme.primary,
    }))
  }, [users, theme.primary])

  const selectedRole = roles.find(r => r.id === selectedRoleId)

  // ─── Handlers ────────────────────────────────────────────────────
  const openCreateUser = () => {
    setEditingUser(null)
    setUserForm({ name: '', email: '', role: 'JOB_SEEKER', department: '', status: 'active' })
    setCreatedResult(null)
    setUserDialogOpen(true)
  }

  const openEditUser = (u: ManagedUser) => {
    setEditingUser(u)
    setUserForm({ name: u.name, email: u.email, role: u.role, department: u.department || '', status: u.status })
    setUserDialogOpen(true)
  }

  const saveUser = async () => {
    if (!userForm.name || !userForm.email) return
    if (editingUser) {
      // Real update: send only the fields that actually changed, then refresh
      // so every view shows the saved values.
      const changes: Record<string, unknown> = {}
      if (userForm.name !== editingUser.name) changes.name = userForm.name
      if (userForm.email.toLowerCase() !== (editingUser.email || '').toLowerCase()) changes.email = userForm.email
      if (userForm.role !== editingUser.role) changes.role = userForm.role
      if (userForm.status !== editingUser.status) changes.status = userForm.status
      if ((userForm.department || '') !== (editingUser.department || '')) changes.department = userForm.department
      if (Object.keys(changes).length === 0) {
        toast.info('Nothing to change — the details are already saved.')
        setUserDialogOpen(false)
        return
      }
      setSavingUser(true)
      try {
        const result = await apiJson<{ user: { id: string; name: string; email: string; role: string } }>(
          `/api/users/${editingUser.id}`,
          { method: 'PATCH', body: JSON.stringify(changes) },
        )
        if (result.user?.id !== editingUser.id) {
          // The API answered with a different record — refuse to apply it.
          toast.error('The server updated a different account — nothing was changed.')
          return
        }
        toast.success(`${result.user.name}'s account was updated.`)
        setUserDialogOpen(false)
        await fetchRealUsers()
        if (candidateDetails) setCandidateDetails(null)
      } catch (error) {
        toast.error(apiErrorMessage(error, 'Could not update the user'))
      } finally {
        setSavingUser(false)
      }
      return
    }

    // Real creation: database record, generated temporary password, welcome email.
    setSavingUser(true)
    try {
      const result = await apiJson<{
        user: { id: string; name: string; email: string; role: string }
        tempPassword: string
        welcomeEmail: { sent: boolean; error?: string }
      }>('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: userForm.name,
          email: userForm.email,
          role: userForm.role,
          ...(userForm.role === 'CORPORATE' && userForm.department ? { companyName: userForm.department } : {}),
        }),
      })
      setCreatedResult({
        name: result.user.name,
        email: result.user.email,
        tempPassword: result.tempPassword,
        emailSent: result.welcomeEmail?.sent ?? false,
        emailError: result.welcomeEmail?.error,
      })
      await fetchRealUsers()
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Could not create the user'))
    } finally {
      setSavingUser(false)
    }
  }

  const closeUserDialog = () => {
    setUserDialogOpen(false)
    setCreatedResult(null)
  }

  // The Create/Edit + View dialogs are shared by the Users and Candidates views.
  const userDialogs = (
    <>
      {/* Create/Edit User Dialog */}
      <Dialog open={userDialogOpen} onOpenChange={(open) => { if (!open) closeUserDialog(); else setUserDialogOpen(true) }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-[#0E0E23]">{editingUser ? 'Edit User' : 'Create New User'}</DialogTitle>
            <DialogDescription className="text-[#7F839A]">
              {editingUser
                ? 'Update user details and role assignment.'
                : createdResult
                  ? 'The account is live and the welcome email is on its way.'
                  : 'Add a new user to the portal — they get a welcome email with a greeting card and their login details, so they can sign in right away.'}
            </DialogDescription>
          </DialogHeader>

          {createdResult ? (
            <div className="space-y-4 py-2">
              <div className="flex items-start gap-2 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                <div>
                  <p className="font-semibold">{createdResult.name} can now log in</p>
                  <p className="mt-0.5">
                    {createdResult.emailSent
                      ? 'A welcome email with the greeting card and their temporary password has been sent.'
                      : 'The welcome email could not be sent (see below) — share the temporary password manually.'}
                  </p>
                </div>
              </div>
              <div className="space-y-2 rounded-xl border border-[#E4E7F0] bg-[#F6F9FB] p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-[#7F839A]">Temporary password</p>
                <div className="flex items-center justify-between gap-3">
                  <code className="rounded-lg bg-white border border-[#E4E7F0] px-3 py-1.5 text-sm font-mono">{createdResult.tempPassword}</code>
                  <Button type="button" variant="outline" size="sm"
                    onClick={() => { void navigator.clipboard?.writeText(createdResult.tempPassword); toast.success('Password copied') }}>
                    Copy
                  </Button>
                </div>
                <p className="text-xs text-[#7F839A]">They will be asked to choose a new password on first login.</p>
                {!createdResult.emailSent && createdResult.emailError && (
                  <p className="text-xs text-rose-600">Email error: {createdResult.emailError}</p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#0E0E23]">Full Name</Label>
                <Input value={userForm.name} onChange={e => setUserForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="Enter full name" className="h-9 text-sm" />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#0E0E23]">Email</Label>
                <Input type="email" value={userForm.email} onChange={e => setUserForm(p => ({ ...p, email: e.target.value }))}
                  placeholder="Enter email address" className="h-9 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0E0E23]">Role</Label>
                  <Select value={userForm.role} onValueChange={v => setUserForm(p => ({ ...p, role: v as UserRole }))}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {roles.map(r => <SelectItem key={r.id} value={r.name}>{r.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0E0E23]">Status</Label>
                  <Select value={userForm.status} onValueChange={v => setUserForm(p => ({ ...p, status: v as ManagedUser['status'] }))}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="inactive">Inactive</SelectItem>
                      <SelectItem value="suspended">Suspended</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#0E0E23]">{userForm.role === 'CORPORATE' ? 'Company Name' : 'Department'}</Label>
                <Input value={userForm.department} onChange={e => setUserForm(p => ({ ...p, department: e.target.value }))}
                  placeholder={userForm.role === 'CORPORATE' ? 'Company name (optional)' : 'Enter department (optional)'} className="h-9 text-sm" />
              </div>
            </div>
          )}
          <DialogFooter>
            {createdResult ? (
              <Button className="text-white text-sm" onClick={closeUserDialog}
                style={{ backgroundColor: theme.primary }}
                onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
                onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primary }}>
                Done
              </Button>
            ) : (
              <>
                <Button variant="outline" onClick={closeUserDialog} className="text-sm" disabled={savingUser}>Cancel</Button>
                <Button className="text-white text-sm" onClick={() => void saveUser()} disabled={savingUser}
                  style={{ backgroundColor: theme.primary }}
                  onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
                  onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primary }}>
                  {savingUser ? (<><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Creating…</>) : (editingUser ? 'Save Changes' : 'Create User')}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View User Dialog */}
      <Dialog open={!!viewingUser} onOpenChange={() => setViewingUser(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-[#0E0E23]">User Details</DialogTitle>
          </DialogHeader>
          {viewingUser && (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-4">
                <Avatar className="h-16 w-16">
                  <AvatarFallback className="text-lg font-semibold"
                    style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                    {viewingUser.name.split(' ').map(n => n[0]).join('')}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-lg font-semibold text-[#0E0E23]">{viewingUser.name}</p>
                  <p className="text-sm text-[#7F839A]">{viewingUser.email}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <RoleBadge role={viewingUser.role} />
                    <StatusBadge status={viewingUser.status} />
                  </div>
                </div>
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-4">
                <div><p className="text-xs text-[#7F839A]">Department</p><p className="text-sm font-medium text-[#0E0E23]">{viewingUser.department || 'N/A'}</p></div>
                <div><p className="text-xs text-[#7F839A]">Created</p><p className="text-sm font-medium text-[#0E0E23]">{new Date(viewingUser.createdAt).toLocaleDateString()}</p></div>
                <div><p className="text-xs text-[#7F839A]">Last Login</p><p className="text-sm font-medium text-[#0E0E23]">{viewingUser.lastLogin === '-' ? 'Never' : new Date(viewingUser.lastLogin).toLocaleString()}</p></div>
                <div><p className="text-xs text-[#7F839A]">User ID</p><p className="text-sm font-medium text-[#0E0E23] font-mono">#{viewingUser.id}</p></div>
                {(viewingUser as any).phone && <div><p className="text-xs text-[#7F839A]">Phone</p><p className="text-sm font-medium text-[#0E0E23]">{(viewingUser as any).phone}</p></div>}
                {(viewingUser as any).location && <div><p className="text-xs text-[#7F839A]">Location</p><p className="text-sm font-medium text-[#0E0E23]">{(viewingUser as any).location}</p></div>}
                {(viewingUser as any).headline && <div className="col-span-2"><p className="text-xs text-[#7F839A]">Headline</p><p className="text-sm font-medium text-[#0E0E23]">{(viewingUser as any).headline}</p></div>}
                {(viewingUser as any).experienceYears > 0 && <div><p className="text-xs text-[#7F839A]">Experience</p><p className="text-sm font-medium text-[#0E0E23]">{(viewingUser as any).experienceYears} years</p></div>}
                {(viewingUser as any).education && <div><p className="text-xs text-[#7F839A]">Education</p><p className="text-sm font-medium text-[#0E0E23]">{(viewingUser as any).education}</p></div>}
              </div>
              {(viewingUser as any).skills && (
                <div>
                  <p className="text-xs text-[#7F839A] mb-1">Skills</p>
                  <div className="flex flex-wrap gap-1">
                    {(viewingUser as any).skills.split(',').map((s: string, i: number) => (
                      <Badge key={i} variant="outline" className="text-[10px] h-5 bg-[#EAEDF7] border-0 text-[#7F839A]">{s.trim()}</Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewingUser(null)} className="text-sm">Close</Button>
            <Button className="text-white text-sm" onClick={() => { openEditUser(viewingUser!); setViewingUser(null) }}
              style={{ backgroundColor: theme.primary }}>
              <Edit className="h-4 w-4 mr-1" /> Edit User
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )

  const toggleUserStatus = (id: string) => {
    setUsers(prev => prev.map(u => u.id === id ? {
      ...u, status: u.status === 'active' ? 'inactive' : 'active',
    } : u))
  }

  const deleteUser = (id: string) => {
    setUsers(prev => prev.filter(u => u.id !== id))
  }

  const applyPreset = (preset: 'full' | 'readonly' | 'none', roleId: string) => {
    setRoles(prev => prev.map(r => {
      if (r.id !== roleId) return r
      const newPerms: Record<string, string[]> = {}
      MODULES.forEach(m => {
        if (preset === 'full') newPerms[m.module] = m.actions.map(a => a.key)
        else if (preset === 'readonly') newPerms[m.module] = m.actions.filter(a => a.key === 'view').map(a => a.key)
        else newPerms[m.module] = []
      })
      return { ...r, permissions: newPerms }
    }))
  }

  const togglePermission = (roleId: string, module: string, action: string) => {
    setRoles(prev => prev.map(r => {
      if (r.id !== roleId) return r
      const current = r.permissions[module] || []
      const updated = current.includes(action) ? current.filter(a => a !== action) : [...current, action]
      return { ...r, permissions: { ...r.permissions, [module]: updated } }
    }))
  }

  const createCustomRole = () => {
    if (!newRoleName || !newRoleLabel) return
    const newRole: RoleConfig = {
      id: newRoleName.toLowerCase().replace(/\s+/g, '_'),
      name: newRoleName.toUpperCase().replace(/\s+/g, '_'),
      label: newRoleLabel,
      isDefault: false,
      permissions: Object.fromEntries(MODULES.map(m => [m.module, m.actions.filter(a => a.key === 'view').map(a => a.key)])),
    }
    setRoles(prev => [...prev, newRole])
    setNewRoleName('')
    setNewRoleLabel('')
    setRoleDialogOpen(false)
  }

  const deleteRole = (roleId: string) => {
    const role = roles.find(r => r.id === roleId)
    if (role?.isDefault) return
    setRoles(prev => prev.filter(r => r.id !== roleId))
    if (selectedRoleId === roleId) setSelectedRoleId('super_admin')
  }

  const exportAudit = () => {
    const csv = ['Timestamp,User,Action,Target,Type']
    filteredAudit.forEach(a => {
      csv.push(`${a.timestamp},${a.user},${a.action},${a.target},${a.type}`)
    })
    const blob = new Blob([csv.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'audit-log.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  // ─── View Label Map ──────────────────────────────────────────────
  const viewLabels = ADMIN_VIEW_TITLES

  // ─── RENDER SECTIONS ─────────────────────────────────────────────

  const renderDashboard = () => {
    // ── Live series computed from the real application feed ──
    const months = lastMonths(12)
    const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`
    const buckets = new Map(months.map((m) => [monthKey(m), { month: monthLabel(m), applied: 0, shortlisted: 0, hired: 0 }]))
    const ADVANCED = new Set(['SHORTLISTED', 'REVIEWED', 'INTERVIEW_SCHEDULED', 'INTERVIEWED', 'OFFERED', 'HIRED'])
    const statusOf = (a: any) => String(a?.status || '').toUpperCase()
    for (const a of dashAppsAll) {
      const b = buckets.get(monthKey(new Date(a?.appliedDate || Date.now())))
      if (!b) continue
      b.applied++
      if (ADVANCED.has(statusOf(a))) b.shortlisted++
      if (statusOf(a) === 'HIRED') b.hired++
    }
    const series = [...buckets.values()]
    const areaSeries = series.slice(-6).map((s) => ({ month: s.month, a: s.applied, b: s.shortlisted }))
    const totalApps = dashAppsAll.length || analyticsSummary?.totalApplications || 0
    const shortlistedCount = dashAppsAll.filter((a) => ADVANCED.has(statusOf(a))).length
    const hiredCount = dashAppsAll.filter((a) => statusOf(a) === 'HIRED').length
    const interviewCount = dashAppsAll.filter((a) => ['INTERVIEW_SCHEDULED', 'INTERVIEWED'].includes(statusOf(a))).length
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000
    const newApps7d = dashAppsAll.filter((a) => new Date(a?.appliedDate || 0).getTime() >= weekAgo).length
    const newUsers7d = users.filter((u) => new Date(u.createdAt || 0).getTime() >= weekAgo).length
    const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

    // Top jobs by live application counts
    const jobCounts = new Map<string, { title: string; company: string; count: number }>()
    for (const a of dashAppsAll) {
      const id = a?.job?.id || a?.jobId
      if (!id) continue
      const cur = jobCounts.get(id) || {
        title: plainText(a?.job?.title) || 'Untitled job',
        company: plainText(a?.job?.corporate?.companyName) || '',
        count: 0,
      }
      cur.count++
      jobCounts.set(id, cur)
    }
    const topJobs = [...jobCounts.entries()].map(([id, v]) => ({ id, ...v })).sort((x, y) => y.count - x.count).slice(0, 5)

    const candidatesCount = users.filter((u) => u.role === 'JOB_SEEKER').length
    const teamCount = users.length - candidatesCount

    // Honest profile completeness from the signed-in admin's own fields
    const profileFields = [user?.name, user?.email, user?.phone, user?.avatar]
    const profilePct = Math.round((profileFields.filter(Boolean).length / profileFields.length) * 100)
    const nextHint = !user?.phone ? 'Add your phone number' : !user?.avatar ? 'Add a profile photo' : 'Review your account details'

    return (
      <div className="space-y-6">
        {/* Row 1 — engagement banners + profile card */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <DashboardBanner title="New Applications" cta={`${newApps7d} new applications this week`} onClick={() => navigate('candidates' as AdminView)} variant="apps" />
          <DashboardBanner title="Company Verification" cta={`${realStats?.companies ?? 0} companies onboarded`} onClick={() => navigate('company-verification' as AdminView)} variant="verify" />
          <DashboardBanner title="Live Support" cta={`${dashTicketStats.open} open tickets · ${dashTicketStats.progress} in progress`} onClick={() => navigate('support' as AdminView)} variant="users" />
          <Card className="border-[#E4E7F0]">
            <CardContent className="p-4 h-full flex flex-col">
              <div className="flex items-center gap-3">
                <Avatar className="h-11 w-11">
                  {user?.avatar ? <AvatarImage src={user.avatar} alt={user?.name || 'Admin'} />
                    : <AvatarFallback className="text-sm font-semibold" style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                        {(user?.name || 'A').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
                      </AvatarFallback>}
                </Avatar>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0E0E23] truncate">{user?.name || 'Admin'}</p>
                  <button onClick={() => navigate('profile' as AdminView)} className="text-[10px] text-[#4d7cff] font-medium hover:underline">View Profile</button>
                </div>
              </div>
              <p className="text-xs text-[#7F839A] mt-3">Your Profile is complete for {profilePct}%</p>
              <div className="h-2 rounded-full bg-[#EEF2FF] mt-1.5 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${profilePct}%`, background: 'var(--theme-gradient, linear-gradient(135deg,#4d7cff,#7C5CFC))' }} />
              </div>
              <div className="flex items-center justify-between gap-2 mt-3">
                <p className="text-[10px] text-[#7F839A] truncate">Next: {nextHint}</p>
                <button onClick={() => navigate('profile' as AdminView)}
                  className="text-[10px] font-semibold text-white px-3 py-1.5 rounded-lg flex-shrink-0 hover:opacity-90"
                  style={{ backgroundColor: theme.primary }}>
                  Finish Your Profile
                </button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Row 2 — users donut, monthly applications, top active jobs (tall) */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <Card className="lg:col-span-1 border-[#E4E7F0]">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-4">
                <p className="text-base font-bold text-[#0E0E23]">Total Users</p>
                <p className="text-2xl font-bold text-[#0E0E23]">{users.length}</p>
              </div>
              <div className="flex justify-center py-2">
                <AdminDonut
                  segments={[
                    { label: 'Candidates', value: candidatesCount, color: '#4d7cff' },
                    { label: 'Companies & Staff', value: teamCount, color: '#22C55E' },
                  ]}
                  centerLabel={candidatesCount >= teamCount ? 'Candidates' : 'Team'}
                  centerValue={Math.max(candidatesCount, teamCount)}
                />
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2 border-[#E4E7F0]">
            <CardContent className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="flex items-baseline gap-2">
                  <p className="text-base font-bold text-[#0E0E23]">Total Applications</p>
                  <p className="text-2xl font-bold text-[#0E0E23]">{totalApps.toLocaleString()}</p>
                </div>
                <div className="flex items-center gap-2">
                  <p className="text-xs text-[#4d7cff] font-medium">Ongoing {interviewCount} Interviews</p>
                  <span className="text-[10px] text-[#7F839A] bg-[#EEF2FF] rounded-md px-2 py-1">
                    {new Date().toLocaleDateString('en-GB')}
                  </span>
                </div>
              </div>
              <AdminStackedBars data={series} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-1 lg:row-span-2 border-[#E4E7F0]">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-3">
                <p className="text-base font-bold text-[#0E0E23]">Top Active Jobs</p>
                <button onClick={() => navigate('job-posts' as AdminView)} className="text-[10px] text-[#4d7cff] font-medium hover:underline">Last month</button>
              </div>
              <AdminAreaChart data={areaSeries} height={150} />
              <div className="mt-4">
                <TopJobsTable rows={topJobs} onEdit={() => navigate('job-posts' as AdminView)} />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Row 3 — ring stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          <AdminRingStat label="Applications" value={totalApps.toLocaleString()} percent={pct(shortlistedCount, totalApps)} color="#4d7cff" />
          <AdminRingStat label="Shortlisted" value={shortlistedCount.toLocaleString()} percent={pct(interviewCount, shortlistedCount)} color="#22C55E" />
          <AdminRingStat label="Interviews" value={interviewCount.toLocaleString()} percent={pct(hiredCount, interviewCount)} color="#7C5CFC" />
        </div>

        {/* New Applications mailbox feed — newest six, live */}
        <Card className="border-[#E4E7F0]">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center justify-between">
              <span className="flex items-center gap-2"><Inbox className="h-4 w-4" style={{ color: theme.primary }} /> New Applications</span>
              <span className="text-xs font-normal text-[#7F839A]">{newUsers7d} new users joined this week</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {dashApplications.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#7F839A]">No applications yet — new candidates appear here as they apply.</p>
            ) : dashApplications.map((a) => {
              const who = a?.user?.name || 'Candidate'
              const initials = who.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()
              const label = statusOf(a) || 'APPLIED'
              const statusStyles: Record<string, string> = {
                APPLIED: 'bg-[#EEF2FF] text-[#4d7cff]', PENDING: 'bg-[#EEF2FF] text-[#4d7cff]',
                SHORTLISTED: 'bg-[#FFFBEB] text-[#B45309]', REVIEWED: 'bg-[#FFFBEB] text-[#B45309]',
                'INTERVIEW_SCHEDULED': 'bg-[#F5F3FF] text-[#7C5CFC]', INTERVIEWED: 'bg-[#F5F3FF] text-[#7C5CFC]',
                HIRED: 'bg-[#E6F7F4] text-[#0D9488]', OFFERED: 'bg-[#E6F7F4] text-[#0D9488]',
                REJECTED: 'bg-[#FDECEF] text-[#B42318]',
              }
              return (
                <div key={a.id} className="flex items-center gap-3 p-3 rounded-lg bg-[#F6F9FB] hover:bg-[#F0F3F6] transition-colors">
                  <div className="w-9 h-9 rounded-full flex items-center justify-center text-white text-[10px] font-semibold flex-shrink-0" style={{ background: theme.gradient }}>
                    {initials}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-[#0E0E23]">
                      <span className="font-semibold">{who}</span>
                      <span className="text-[#7F839A]"> applied for </span>
                      <span className="font-medium">{a?.job?.title || 'a position'}</span>
                    </p>
                    <p className="text-[11px] text-[#7F839A] truncate">
                      {a?.job?.corporate?.companyName || '—'} · {new Date(a?.appliedDate || Date.now()).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge className={`text-[9px] h-5 px-2 border-0 font-medium flex-shrink-0 ${statusStyles[label] || 'bg-[#EAEDF7] text-[#7F839A]'}`}>
                    {label.replaceAll('_', ' ')}
                  </Badge>
                </div>
              )
            })}
          </CardContent>
        </Card>

        {/* Recent Activity — the real audit trail */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-[#E4E7F0]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
                <Activity className="h-4 w-4" style={{ color: theme.primary }} /> Recent Activity
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 max-h-96 overflow-y-auto pr-2">
              {auditLoading ? (
                <div className="flex items-center justify-center py-8 text-sm text-[#7F839A]">Loading audit trail…</div>
              ) : auditLog.length === 0 ? (
                <div className="flex items-center justify-center py-8 text-sm text-[#7F839A]">
                  No activity recorded yet — logins and changes will appear here.
                </div>
              ) : auditLog.slice(0, 8).map((entry) => {
                const typeColors: Record<string, string> = {
                  create: '#0E0E23', update: '#0E0E23', delete: '#DC2626', login: '#4d7cff', config: '#ea5703',
                }
                return (
                  <div key={entry.id} className="flex items-start gap-3 p-3 rounded-lg bg-[#F6F9FB] hover:bg-[#F3F4F6] transition-colors">
                    <div className="h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
                      style={{ backgroundColor: `${typeColors[entry.type] || theme.primary}15`, color: typeColors[entry.type] || theme.primary }}>
                      {entry.type === 'create' ? <Plus className="h-4 w-4" /> :
                       entry.type === 'update' ? <Edit className="h-4 w-4" /> :
                       entry.type === 'delete' ? <Trash2 className="h-4 w-4" /> :
                       entry.type === 'login' ? <LogOut className="h-4 w-4" /> :
                       <Settings className="h-4 w-4" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-[#0E0E23]">
                        <span className="font-semibold">{entry.user}</span> — {entry.action}
                      </p>
                      <p className="text-xs text-[#7F839A] truncate">{entry.target}</p>
                    </div>
                    <span className="text-[10px] text-[#7F839A] flex-shrink-0 mt-0.5">
                      {new Date(entry.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          {/* System Health Quick View */}
          <Card className="border-[#E4E7F0]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
                <Server className="h-4 w-4" style={{ color: theme.primary }} /> System Health
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                { label: 'DB Status', value: realStats ? 'Connected' : 'Checking…', icon: Database, color: realStats ? '#0D9488' : '#F59E0B' },
                { label: 'Email Service', value: 'Configured', icon: Mail, color: '#4d7cff' },
                { label: 'Database', value: 'Neon PostgreSQL', icon: Globe, color: '#0E0E23' },
                { label: 'Portal Status', value: 'Live', icon: Monitor, color: '#0D9488' },
              ].map((item) => (
                <div key={item.label} className="flex items-center gap-3 p-3 rounded-lg bg-[#F6F9FB]">
                  <div className="h-9 w-9 rounded-lg flex items-center justify-center"
                    style={{ backgroundColor: `${item.color}12`, color: item.color }}>
                    <item.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs text-[#7F839A]">{item.label}</p>
                    <p className="text-sm font-bold text-[#0E0E23]">{item.value}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // ─── User Management ─────────────────────────────────────────────
  const renderUserManagement = () => (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">User Management</h2>
          <p className="text-sm text-[#7F839A]">{users.length} total users · {users.filter(u => u.status === 'active').length} active</p>
        </div>
        <Button className="text-white text-sm rounded-lg"
          style={{ backgroundColor: theme.primary }}
          onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
          onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primary }}
          onClick={openCreateUser}>
          <Plus className="h-4 w-4 mr-1" /> Add User
        </Button>
      </div>

      {/* Filters */}
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F839A]" />
              <Input placeholder="Search by name or email..." value={userSearch} onChange={e => setUserSearch(e.target.value)}
                className="pl-10 h-9 bg-[#F6F9FB] border-[#E4E7F0] text-sm rounded-lg" />
            </div>
            <Select value={userRoleFilter} onValueChange={setUserRoleFilter}>
              <SelectTrigger className="w-full sm:w-[160px] h-9 text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg">
                <Filter className="h-3.5 w-3.5 mr-1 text-[#7F839A]" /><SelectValue placeholder="Filter Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Roles</SelectItem>
                {roles.map(r => <SelectItem key={r.id} value={r.name}>{r.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={userStatusFilter} onValueChange={setUserStatusFilter}>
              <SelectTrigger className="w-full sm:w-[140px] h-9 text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
                <SelectItem value="suspended">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Users Table */}
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F6F9FB] hover:bg-[#F6F9FB]">
                  <TableHead className="text-xs font-semibold text-[#7F839A]">User</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A]">Role</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A] hidden md:table-cell">Department</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A]">Status</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A] hidden lg:table-cell">Last Login</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.map(u => (
                  <TableRow key={u.id} className="hover:bg-[#F6F9FB]">
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="h-8 w-8">
                          {u.avatar ? <AvatarImage src={u.avatar} alt={u.name} /> : null}
                          <AvatarFallback className="text-[10px] font-semibold"
                            style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                            {u.name.split(' ').map(n => n[0]).join('')}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#0E0E23] truncate">{u.name}</p>
                          <p className="text-[11px] text-[#7F839A] truncate">{u.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell><RoleBadge role={u.role} /></TableCell>
                    <TableCell className="hidden md:table-cell text-sm text-[#7F839A]">{u.department || '—'}</TableCell>
                    <TableCell><StatusBadge status={u.status} /></TableCell>
                    <TableCell className="hidden lg:table-cell text-xs text-[#7F839A]">
                      {u.lastLogin === '-' ? 'Never' : new Date(u.lastLogin).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-[#7F839A] hover:text-[#0E0E23]"
                          onClick={() => setViewingUser(u)} title="View">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-[#7F839A] hover:text-[#0E0E23]"
                          onClick={() => openEditUser(u)} title="Edit">
                          <Edit className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-[#7F839A]"
                          onClick={() => toggleUserStatus(u.id)} title={u.status === 'active' ? 'Deactivate' : 'Activate'}>
                          {u.status === 'active' ? <XCircle className="h-3.5 w-3.5 text-amber-500" /> : <CheckCircle2 className="h-3.5 w-3.5 text-blue-500" />}
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-[#7F839A] hover:text-red-500"
                          onClick={() => deleteUser(u.id)} title="Delete">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredUsers.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-sm text-[#7F839A]">
                      No users found matching your filters
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {userDialogs}
    </div>
  )

  // ─── Candidates View (JOB_SEEKER users) ───────────────────────────
  const candidateUsers = users.filter(u => u.role === 'JOB_SEEKER')

  const renderCandidatesView = () => {
    // Full-width candidate page (view + edit in one form) — no popups.
    if (candidateDetails) {
      const selected = users.find((u) => u.id === candidateDetails.id)
      return (
        <CandidateDetailsPage
          userId={candidateDetails.id}
          initialMode={candidateDetails.mode}
          onBack={() => setCandidateDetails(null)}
          onSaved={() => { fetchRealUsers() }}
          onViewResume={() => openCandidateResume(candidateDetails.id, selected?.name || 'Candidate')}
        />
      )
    }
    const candidateUsers = users.filter(u => u.role === 'JOB_SEEKER')
    const filteredCandidates = candidateUsers.filter(c => candidateLetter === 'all' || (c.name || '').toUpperCase().startsWith(candidateLetter))
    const totalPages = Math.max(1, Math.ceil(filteredCandidates.length / CANDIDATE_PAGE_SIZE))
    const safePage = Math.min(candidatePage, totalPages)
    const pageRows = filteredCandidates.slice((safePage - 1) * CANDIDATE_PAGE_SIZE, safePage * CANDIDATE_PAGE_SIZE)
    const letters = ['all', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')]

    const grayChip = 'h-7 px-3 text-xs font-medium bg-[#EAEDF7] border-0 text-[#374151] inline-flex items-center rounded-full'
    const sectionLabel = 'w-24 sm:w-32 flex-shrink-0 pt-1 text-[11px] font-semibold uppercase tracking-wide text-[#7F839A]'

    return (
      <div className="space-y-4">
        {/* Header — total, A–Z filter, results count + pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#0E0E23]">Candidates</h2>
            <p className="text-sm text-[#7F839A] mt-0.5">Every candidate in the portal — review profiles, open resumes and manage accounts.</p>
          </div>
          <div className="flex flex-wrap gap-1">
            {letters.map((letter) => {
              const count = candidateUsers.filter(c => (c.name || '').toUpperCase().startsWith(letter)).length
              return (
                <button key={letter} onClick={() => { setCandidateLetter(letter); setCandidatePage(1) }}
                  className={`h-7 min-w-7 px-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                    candidateLetter === letter ? 'bg-[#0E0E23] text-white' : count > 0 ? 'bg-white text-[#0E0E23] border border-[#E4E7F0] hover:bg-[#EEF2FF]' : 'bg-white text-[#C7CBD9] border border-[#E4E7F0]'
                  }`}>
                  {letter === 'all' ? 'All' : letter}
                </button>
              )
            })}
          </div>
        </div>

        {/* Results header + pagination, like the candidate-database product */}
        <div className="flex items-center justify-between bg-white rounded-xl border border-[#E4E7F0] px-4 py-3">
          <p className="text-sm font-semibold text-[#0E0E23]">
            Showing {pageRows.length} of {filteredCandidates.length} results
          </p>
          <div className="flex items-center gap-3">
            <p className="text-xs text-[#7F839A] hidden sm:block">Showing {safePage} of {totalPages} pages</p>
            <div className="flex gap-1.5">
              <button onClick={() => setCandidatePage(Math.max(1, safePage - 1))} disabled={safePage <= 1}
                className="h-8 w-8 rounded-lg border border-[#E4E7F0] bg-white flex items-center justify-center disabled:opacity-40 hover:bg-[#F6F9FB]">
                <ChevronLeft className="h-4 w-4 text-[#0E0E23]" />
              </button>
              <button onClick={() => setCandidatePage(Math.min(totalPages, safePage + 1))} disabled={safePage >= totalPages}
                className="h-8 w-8 rounded-lg border border-[#E4E7F0] bg-white flex items-center justify-center disabled:opacity-40 hover:bg-[#F6F9FB]">
                <ChevronRight className="h-4 w-4 text-[#0E0E23]" />
              </button>
            </div>
          </div>
        </div>

        {filteredCandidates.length === 0 ? (
          <div className="text-center py-12">
            <GraduationCap className="h-12 w-12 mx-auto text-[#D0D5DD] mb-3" />
            <p className="text-[#7F839A]">No candidates found. Upload resumes via the AI Agents Data Entry tab.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {pageRows.map((c) => {
              const salary = candidateSalaryText(c.expectedSalary)
              const expText = (c.experienceYears || 0) > 0
                ? `${c.experienceYears} year${c.experienceYears === 1 ? '' : 's'} experience${c.currentRole ? ` in ${c.currentRole}` : ''}`
                : c.currentRole || ''
              return (
                <div key={c.id} className="bg-white rounded-xl border border-[#E4E7F0] shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] p-5 hover:shadow-md transition-shadow">
                  {/* Identity + meta row */}
                  <div className="flex items-start gap-4">
                    <Avatar className="h-14 w-14">
                      {c.avatar ? <AvatarImage src={c.avatar} alt={c.name} /> : null}
                      <AvatarFallback className="text-sm font-semibold" style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                        {c.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="text-xl font-bold text-[#0E0E23] truncate">{c.name}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-sm text-[#7F839A]">
                        {c.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{c.location}</span>}
                        {c.education && <span className="inline-flex items-center gap-1"><GraduationCap className="h-3.5 w-3.5" />{plainText(c.education)}</span>}
                        {salary && <span className="inline-flex items-center gap-1"><Banknote className="h-3.5 w-3.5" />{salary}</span>}
                        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />Active {candidateActiveAgo(c.lastLogin)}</span>
                      </div>
                    </div>
                    <StatusBadge status={c.status} />
                  </div>

                  <Separator className="my-4" />

                  {/* Labeled chip sections */}
                  <div className="space-y-3">
                    {c.skills && (
                      <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-3">
                        <span className={sectionLabel}>Key Skills</span>
                        <CandidateSkillChips skills={c.skills} />
                      </div>
                    )}
                    {expText && (
                      <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-3">
                        <span className={sectionLabel}>Experience</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge className={`${grayChip}`}>{expText}</Badge>
                          {c.currentCompany && <Badge className={grayChip}>{c.currentCompany}</Badge>}
                        </div>
                      </div>
                    )}
                    {c.headline && (
                      <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-3">
                        <span className={sectionLabel}>Headline</span>
                        <p className="text-sm text-[#374151] pt-1">{plainText(c.headline)}</p>
                      </div>
                    )}
                    {c.availability && (
                      <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-3">
                        <span className={sectionLabel}>Availability</span>
                        <Badge className={grayChip}>{c.availability}</Badge>
                      </div>
                    )}
                    {(c.phone || c.email) && (
                      <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-3">
                        <span className={sectionLabel}>Contact</span>
                        <p className="text-sm text-[#374151] pt-1">
                          {c.phone && <span className="mr-4">{c.phone}</span>}
                          <span className="text-[#7F839A]">{c.email}</span>
                        </p>
                      </div>
                    )}
                  </div>

                  <Separator className="my-4" />

                  {/* Actions — right aligned, primary profile button */}
                  <div className="flex items-center justify-end gap-2">
                    <button onClick={() => setCandidateDetails({ id: c.id, mode: 'view' })}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg text-white text-sm font-medium hover:opacity-90"
                      style={{ backgroundColor: theme.primary }}>
                      <Eye className="h-3.5 w-3.5" /> View Profile
                    </button>
                    <button onClick={() => openCandidateResume(c.id, c.name)}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E4E7F0] bg-white text-sm text-[#0E0E23] hover:bg-[#F6F9FB]">
                      <FileText className="h-3.5 w-3.5 text-[#7F839A]" /> Resume
                    </button>
                    <button onClick={() => setCandidateDetails({ id: c.id, mode: 'edit' })}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E4E7F0] bg-white text-sm text-[#0E0E23] hover:bg-[#F6F9FB]">
                      <Edit className="h-3.5 w-3.5 text-[#7F839A]" /> Edit
                    </button>
                    <button onClick={(e) => { e.stopPropagation(); deleteCandidateAccount(c.id, c.name) }}
                      title="Delete candidate account"
                      className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-[#FDECEF] bg-white text-[#DC2626] hover:bg-[#FDECEF]">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {userDialogs}

        {/* The candidate card opens a full, freshly-loaded profile — applications, resumes, links. */}
        {/* Resume popup — PDF inline, Word converted in the browser */}
        <CandidateResumeViewer target={candidateResumeTarget} onClose={() => setCandidateResumeTarget(null)} />
      </div>
    )
  }

  // ─── Role & Access Management ────────────────────────────────────
  const renderRoleAccess = () => (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">Role & Access Management</h2>
          <p className="text-sm text-[#7F839A]">{roles.length} roles configured · {roles.filter(r => r.isDefault).length} default · {roles.filter(r => !r.isDefault).length} custom</p>
        </div>
        <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
          <DialogTrigger asChild>
            <Button className="text-white text-sm rounded-lg"
              style={{ backgroundColor: theme.primary }}
              onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
              onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primary }}>
              <Plus className="h-4 w-4 mr-1" /> Create Custom Role
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-[#0E0E23]">Create Custom Role</DialogTitle>
              <DialogDescription className="text-[#7F839A]">Define a new role with custom permissions.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#0E0E23]">Role Name (internal)</Label>
                <Input value={newRoleName} onChange={e => setNewRoleName(e.target.value)}
                  placeholder="e.g., SENIOR_RECRUITER" className="h-9 text-sm" />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#0E0E23]">Display Label</Label>
                <Input value={newRoleLabel} onChange={e => setNewRoleLabel(e.target.value)}
                  placeholder="e.g., Senior Recruiter" className="h-9 text-sm" />
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#0E0E23]">Access Level Preset</Label>
                <Select value={rolePreset} onValueChange={v => setRolePreset(v as 'full' | 'readonly' | 'none')}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="full">Full Access</SelectItem>
                    <SelectItem value="readonly">Read Only</SelectItem>
                    <SelectItem value="none">No Access</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRoleDialogOpen(false)} className="text-sm">Cancel</Button>
              <Button className="text-white text-sm" onClick={createCustomRole}
                style={{ backgroundColor: theme.primary }}
                onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
                onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primary }}>
                Create Role
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {/* Role Selector & Info */}
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <Label className="text-xs font-semibold text-[#7F839A] uppercase tracking-wide mb-2 block">Select Role to Edit</Label>
              <div className="flex flex-wrap gap-2">
                {roles.map(r => (
                  <button key={r.id}
                    onClick={() => setSelectedRoleId(r.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 ${
                      selectedRoleId === r.id
                        ? 'text-white shadow-sm'
                        : 'bg-[#F3F4F6] text-[#7F839A] hover:bg-[#E4E7F0]'
                    }`}
                    style={selectedRoleId === r.id ? { backgroundColor: theme.primary } : {}}>
                    <Shield className="h-3 w-3" />
                    {r.label}
                    {r.isDefault && <span className="opacity-70 text-[9px]">●</span>}
                  </button>
                ))}
              </div>
            </div>
            {selectedRole && (
              <div className="flex items-center gap-2 flex-shrink-0">
                <Label className="text-xs font-semibold text-[#7F839A] uppercase tracking-wide">Presets:</Label>
                <Button size="sm" variant="outline" className="text-xs h-7"
                  onClick={() => applyPreset('full', selectedRoleId)}>Full Access</Button>
                <Button size="sm" variant="outline" className="text-xs h-7"
                  onClick={() => applyPreset('readonly', selectedRoleId)}>Read Only</Button>
                <Button size="sm" variant="outline" className="text-xs h-7"
                  onClick={() => applyPreset('none', selectedRoleId)}>No Access</Button>
                {!selectedRole.isDefault && (
                  <Button size="sm" variant="outline" className="text-xs h-7 text-red-500 hover:text-red-700 hover:bg-red-50"
                    onClick={() => deleteRole(selectedRoleId)}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Permission Matrix */}
      {selectedRole && (
        <Card className="border-[#E4E7F0]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold text-[#0E0E23]">
                  Permission Matrix — {selectedRole.label}
                </CardTitle>
                <CardDescription className="text-xs text-[#7F839A] mt-0.5">
                  {selectedRole.isDefault ? 'Default role — permissions are editable' : 'Custom role — can be deleted'}
                </CardDescription>
              </div>
              <Badge className="text-[10px] border-0 rounded-full"
                style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                {selectedRole.name}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F6F9FB] hover:bg-[#F6F9FB]">
                    <TableHead className="text-xs font-semibold text-[#7F839A] min-w-[140px] sticky left-0 bg-[#F6F9FB] z-10">Module</TableHead>
                    {['View', 'Create', 'Edit', 'Delete', 'Approve'].map(a => (
                      <TableHead key={a} className="text-xs font-semibold text-[#7F839A] text-center min-w-[70px]">{a}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {MODULES.map(mod => {
                    const moduleActions = mod.actions.map(a => a.key)
                    const rolePerms = selectedRole.permissions[mod.module] || []
                    return (
                      <TableRow key={mod.module} className="hover:bg-[#F6F9FB]">
                        <TableCell className="text-sm font-medium text-[#0E0E23] capitalize sticky left-0 bg-white z-10">
                          <div className="flex items-center gap-2">
                            {mod.module === 'dashboard' && <LayoutDashboard className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'jobs' && <Briefcase className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'applications' && <ClipboardList className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'interviews' && <UserCheck className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'training' && <GraduationCap className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'analytics' && <BarChart3 className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'users' && <Users className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'roles' && <Shield className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'settings' && <Settings className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module === 'reports' && <FileText className="h-3.5 w-3.5 text-[#7F839A]" />}
                            {mod.module}
                          </div>
                        </TableCell>
                        {['view', 'create', 'edit', 'delete', 'approve'].map(actionKey => {
                          const isAvailable = moduleActions.includes(actionKey)
                          const isChecked = rolePerms.includes(actionKey)
                          return (
                            <TableCell key={actionKey} className="text-center">
                              {isAvailable ? (
                                <div className="flex justify-center">
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={() => togglePermission(selectedRoleId, mod.module, actionKey)}
                                    className="data-[state=checked]:bg-[var(--theme-primary)] data-[state=checked]:border-[var(--theme-primary)]"
                                  />
                                </div>
                              ) : (
                                <span className="text-[10px] text-[#D1D5DB]">—</span>
                              )}
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Assign Roles to Users Quick View */}
      <Card className="border-[#E4E7F0]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
            <Key className="h-4 w-4" style={{ color: theme.primary }} /> Role Assignments
          </CardTitle>
          <CardDescription className="text-xs text-[#7F839A]">Quick overview of users per role</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {roles.map(r => {
              const usersInRole = users.filter(u => u.role === r.name)
              return (
                <div key={r.id} className="p-3 rounded-lg border border-[#E4E7F0] hover:border-[var(--theme-primary)] transition-colors">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4" style={{ color: theme.primary }} />
                      <span className="text-sm font-medium text-[#0E0E23]">{r.label}</span>
                    </div>
                    <Badge className="text-[10px] border-0 bg-[#F3F4F6] text-[#7F839A]">{usersInRole.length}</Badge>
                  </div>
                  <div className="space-y-1 max-h-20 overflow-y-auto">
                    {usersInRole.slice(0, 3).map(u => (
                      <div key={u.id} className="flex items-center gap-1.5 text-xs text-[#7F839A]">
                        <Avatar className="h-4 w-4">
                          <AvatarFallback className="text-[7px]"
                            style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                            {u.name[0]}
                          </AvatarFallback>
                        </Avatar>
                        {u.name}
                      </div>
                    ))}
                    {usersInRole.length > 3 && (
                      <p className="text-[10px] text-[#7F839A] pl-5.5">+{usersInRole.length - 3} more</p>
                    )}
                    {usersInRole.length === 0 && (
                      <p className="text-[10px] text-[#D1D5DB]">No users assigned</p>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )

  // ─── AI Interview Config ─────────────────────────────────────────
  const renderInterviewConfig = () => (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0E0E23]">AI Interview Configuration</h2>
        <p className="text-sm text-[#7F839A]">Configure AI interview parameters, scoring, and model settings.</p>
      </div>

      <Tabs defaultValue="categories" className="space-y-4">
        <TabsList className="bg-[#F3F4F6] h-9">
          <TabsTrigger value="categories" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <Layers className="h-3.5 w-3.5 mr-1" /> Categories
          </TabsTrigger>
          <TabsTrigger value="scoring" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <Award className="h-3.5 w-3.5 mr-1" /> Scoring
          </TabsTrigger>
          <TabsTrigger value="duration" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <Timer className="h-3.5 w-3.5 mr-1" /> Duration
          </TabsTrigger>
          <TabsTrigger value="model" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <Zap className="h-3.5 w-3.5 mr-1" /> AI Model
          </TabsTrigger>
        </TabsList>

        {/* Categories Tab */}
        <TabsContent value="categories">
          <Card className="border-[#E4E7F0]">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-semibold text-[#0E0E23]">Question Categories & Weights</CardTitle>
                  <CardDescription className="text-xs text-[#7F839A] mt-0.5">
                    Total weight: {interviewConfig.categories.reduce((s, c) => s + c.weight, 0)}%
                    {interviewConfig.categories.reduce((s, c) => s + c.weight, 0) !== 100 && (
                      <span className="text-red-500 ml-1">(must equal 100%)</span>
                    )}
                  </CardDescription>
                </div>
                <Button size="sm" variant="outline" className="text-xs"
                  onClick={() => setInterviewConfig(prev => ({
                    ...prev,
                    categories: [...prev.categories, { id: String(Date.now()), name: 'New Category', weight: 0, questions: 3 }],
                  }))}>
                  <Plus className="h-3 w-3 mr-1" /> Add Category
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {interviewConfig.categories.map((cat, idx) => (
                <div key={cat.id} className="flex items-center gap-3 p-3 rounded-lg border border-[#E4E7F0] bg-[#F6F9FB]">
                  <div className="h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: `${theme.primary}12`, color: theme.primary }}>
                    <BookOpen className="h-4 w-4" />
                  </div>
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input value={cat.name} onChange={e => {
                      const cats = [...interviewConfig.categories]
                      cats[idx] = { ...cats[idx], name: e.target.value }
                      setInterviewConfig(prev => ({ ...prev, categories: cats }))
                    }} className="h-8 text-sm" placeholder="Category name" />
                    <div className="flex items-center gap-1">
                      <Input type="number" value={cat.weight} onChange={e => {
                        const cats = [...interviewConfig.categories]
                        cats[idx] = { ...cats[idx], weight: Number(e.target.value) }
                        setInterviewConfig(prev => ({ ...prev, categories: cats }))
                      }} className="h-8 text-sm w-20" min={0} max={100} />
                      <span className="text-xs text-[#7F839A]">%</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Input type="number" value={cat.questions} onChange={e => {
                        const cats = [...interviewConfig.categories]
                        cats[idx] = { ...cats[idx], questions: Number(e.target.value) }
                        setInterviewConfig(prev => ({ ...prev, categories: cats }))
                      }} className="h-8 text-sm w-20" min={1} max={20} />
                      <span className="text-xs text-[#7F839A]">questions</span>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-[#7F839A] hover:text-red-500 flex-shrink-0"
                    onClick={() => setInterviewConfig(prev => ({
                      ...prev,
                      categories: prev.categories.filter(c => c.id !== cat.id),
                    }))}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Scoring Tab */}
        <TabsContent value="scoring">
          <Card className="border-[#E4E7F0]">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-semibold text-[#0E0E23]">Scoring Rubrics</CardTitle>
                  <CardDescription className="text-xs text-[#7F839A] mt-0.5">
                    Define scoring criteria for each competency (1-{interviewConfig.scoring[0]?.maxScore || 10})
                  </CardDescription>
                </div>
                <Button size="sm" variant="outline" className="text-xs"
                  onClick={() => setInterviewConfig(prev => ({
                    ...prev,
                    scoring: [...prev.scoring, { competency: 'New Competency', maxScore: 10, rubric: 'Describe the rubric...' }],
                  }))}>
                  <Plus className="h-3 w-3 mr-1" /> Add Competency
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {interviewConfig.scoring.map((s, idx) => (
                <div key={idx} className="p-4 rounded-lg border border-[#E4E7F0] space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 flex-1">
                      <Award className="h-4 w-4 flex-shrink-0" style={{ color: theme.primary }} />
                      <Input value={s.competency} onChange={e => {
                        const scoring = [...interviewConfig.scoring]
                        scoring[idx] = { ...scoring[idx], competency: e.target.value }
                        setInterviewConfig(prev => ({ ...prev, scoring }))
                      }} className="h-8 text-sm font-medium" />
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                      <span className="text-xs text-[#7F839A]">Max Score:</span>
                      <Input type="number" value={s.maxScore} onChange={e => {
                        const scoring = [...interviewConfig.scoring]
                        scoring[idx] = { ...scoring[idx], maxScore: Number(e.target.value) }
                        setInterviewConfig(prev => ({ ...prev, scoring }))
                      }} className="h-8 text-sm w-16" min={1} max={100} />
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-[#7F839A] hover:text-red-500"
                        onClick={() => setInterviewConfig(prev => ({
                          ...prev, scoring: prev.scoring.filter((_, i) => i !== idx),
                        }))}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <Textarea value={s.rubric} onChange={e => {
                    const scoring = [...interviewConfig.scoring]
                    scoring[idx] = { ...scoring[idx], rubric: e.target.value }
                    setInterviewConfig(prev => ({ ...prev, scoring }))
                  }} className="text-sm min-h-[60px]" placeholder="Describe scoring rubric..." />
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Duration Tab */}
        <TabsContent value="duration">
          <Card className="border-[#E4E7F0]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0E0E23]">Interview Duration Limits</CardTitle>
              <CardDescription className="text-xs text-[#7F839A] mt-0.5">Set time boundaries for AI interview sessions.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0E0E23] flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-[#7F839A]" /> Minimum (min)
                  </Label>
                  <Input type="number" value={interviewConfig.duration.min}
                    onChange={e => setInterviewConfig(prev => ({
                      ...prev, duration: { ...prev.duration, min: Number(e.target.value) },
                    }))}
                    className="h-9 text-sm" min={5} max={120} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0E0E23] flex items-center gap-1.5">
                    <Timer className="h-4 w-4 text-[#7F839A]" /> Default (min)
                  </Label>
                  <Input type="number" value={interviewConfig.duration.default}
                    onChange={e => setInterviewConfig(prev => ({
                      ...prev, duration: { ...prev.duration, default: Number(e.target.value) },
                    }))}
                    className="h-9 text-sm" min={5} max={120} />
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0E0E23] flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-[#7F839A]" /> Maximum (min)
                  </Label>
                  <Input type="number" value={interviewConfig.duration.max}
                    onChange={e => setInterviewConfig(prev => ({
                      ...prev, duration: { ...prev.duration, max: Number(e.target.value) },
                    }))}
                    className="h-9 text-sm" min={5} max={180} />
                </div>
              </div>
              <div className="p-4 rounded-lg bg-[#F6F9FB] border border-[#E4E7F0]">
                <p className="text-sm text-[#0E0E23] font-medium">Current Configuration</p>
                <p className="text-xs text-[#7F839A] mt-1">
                  Interviews will last between <span className="font-semibold">{interviewConfig.duration.min}</span> and{' '}
                  <span className="font-semibold">{interviewConfig.duration.max}</span> minutes,
                  with a default of <span className="font-semibold">{interviewConfig.duration.default}</span> minutes.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* AI Model Tab */}
        <TabsContent value="model">
          <Card className="border-[#E4E7F0]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0E0E23]">AI Model Settings</CardTitle>
              <CardDescription className="text-xs text-[#7F839A] mt-0.5">Configure the AI provider and model parameters.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0E0E23]">AI Provider</Label>
                  <Select value={interviewConfig.aiModel.provider}
                    onValueChange={v => setInterviewConfig(prev => ({
                      ...prev, aiModel: { ...prev.aiModel, provider: v },
                    }))}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="openai">OpenAI</SelectItem>
                      <SelectItem value="anthropic">Anthropic</SelectItem>
                      <SelectItem value="google">Google AI</SelectItem>
                      <SelectItem value="local">Local Model</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-medium text-[#0E0E23]">Model</Label>
                  <Select value={interviewConfig.aiModel.model}
                    onValueChange={v => setInterviewConfig(prev => ({
                      ...prev, aiModel: { ...prev.aiModel, model: v },
                    }))}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {interviewConfig.aiModel.provider === 'openai' && (
                        <>
                          <SelectItem value="gpt-4o">GPT-4o</SelectItem>
                          <SelectItem value="gpt-4o-mini">GPT-4o Mini</SelectItem>
                          <SelectItem value="gpt-4-turbo">GPT-4 Turbo</SelectItem>
                        </>
                      )}
                      {interviewConfig.aiModel.provider === 'anthropic' && (
                        <>
                          <SelectItem value="claude-3.5-sonnet">Claude 3.5 Sonnet</SelectItem>
                          <SelectItem value="claude-3-opus">Claude 3 Opus</SelectItem>
                        </>
                      )}
                      {interviewConfig.aiModel.provider === 'google' && (
                        <>
                          <SelectItem value="gemini-pro">Gemini Pro</SelectItem>
                          <SelectItem value="gemini-ultra">Gemini Ultra</SelectItem>
                        </>
                      )}
                      {interviewConfig.aiModel.provider === 'local' && (
                        <SelectItem value="llama-3">Llama 3 (Local)</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-sm font-medium text-[#0E0E23] flex items-center gap-1.5">
                  <Thermometer className="h-4 w-4 text-[#7F839A]" />
                  Temperature: {interviewConfig.aiModel.temperature}
                </Label>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#7F839A]">0 (Precise)</span>
                  <input type="range" min={0} max={2} step={0.1}
                    value={interviewConfig.aiModel.temperature}
                    onChange={e => setInterviewConfig(prev => ({
                      ...prev, aiModel: { ...prev.aiModel, temperature: Number(e.target.value) },
                    }))}
                    className="flex-1 accent-[var(--theme-primary)]"
                  />
                  <span className="text-xs text-[#7F839A]">2 (Creative)</span>
                </div>
                <p className="text-[10px] text-[#7F839A]">
                  Lower values produce more consistent, factual responses. Higher values increase creativity and variation.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )

  // ─── System Settings ─────────────────────────────────────────────
  const renderSettings = () => (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-[#0E0E23]">System Settings</h2>
        <p className="text-sm text-[#7F839A]">Email delivery, Google Analytics and production data.</p>
      </div>

      <Tabs defaultValue="email" className="space-y-4">
        <TabsList className="bg-[#F3F4F6] h-9">
          <TabsTrigger value="email" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
            <MailCheck className="h-3.5 w-3.5 mr-1" /> Email &amp; Google
          </TabsTrigger>
          {user?.role === 'SUPER_ADMIN' && (
            <TabsTrigger value="data-refresh" className="text-xs data-[state=active]:bg-white data-[state=active]:shadow-sm">
              <RefreshCw className="h-3.5 w-3.5 mr-1" /> Data Refresh
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="email">
          <EmailSettingsView />
        </TabsContent>

        {/* Data Refresh — Super Admin Only */}
        {user?.role === 'SUPER_ADMIN' && (
          <TabsContent value="data-refresh">
            <div className="space-y-4">
              {/* Header */}
              <Card className="border-[#E4E7F0]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
                    <Database className="h-4 w-4" style={{ color: theme.primary }} /> Production Data Refresh
                  </CardTitle>
                  <CardDescription className="text-xs text-[#7F839A]">
                    Refresh the production database with live job data. This re-activates expired jobs, adds new companies and listings from the live dataset, and ensures all data is up to date.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Current Status */}
                  {refreshData && (
                    <div className="p-4 rounded-lg border border-[#E4E7F0] bg-[#F6F9FB] space-y-3">
                      <h4 className="text-sm font-semibold text-[#0E0E23] flex items-center gap-2">
                        <Server className="h-4 w-4" style={{ color: theme.primary }} />
                        Current Database Status
                        {refreshData.canRefresh && (
                          <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-blue-50 text-blue-700">Production</Badge>
                        )}
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        {[
                          { label: 'Users', value: refreshData.stats?.users || 0, icon: Users, color: '#0E0E23' },
                          { label: 'Companies', value: refreshData.stats?.companies || 0, icon: Briefcase, color: '#ea5703' },
                          { label: 'Total Jobs', value: refreshData.stats?.jobs || 0, icon: ClipboardList, color: '#4d7cff' },
                          { label: 'Active Jobs', value: refreshData.stats?.activeJobs || 0, icon: CheckCircle2, color: '#0E0E23' },
                          { label: 'Courses', value: refreshData.stats?.trainingCourses || 0, icon: BookOpen, color: '#0D9488' },
                          { label: 'Stale Jobs', value: refreshData.health?.staleJobs || 0, icon: AlertTriangle, color: refreshData.health?.staleJobs > 0 ? '#DC2626' : '#0E0E23' },
                        ].map(stat => (
                          <div key={stat.label} className="text-center p-2 rounded-lg bg-white border border-[#E4E7F0]">
                            <stat.icon className="h-4 w-4 mx-auto mb-1" style={{ color: stat.color }} />
                            <p className="text-lg font-bold text-[#0E0E23]">{stat.value}</p>
                            <p className="text-[10px] text-[#7F839A]">{stat.label}</p>
                          </div>
                        ))}
                      </div>
                      {refreshData.health?.needsRefresh && (
                        <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-50 border border-amber-200">
                          <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
                          <p className="text-xs text-amber-800 font-medium">
                            {refreshData.health.staleJobs} job(s) have expired closing dates but are still marked ACTIVE. A refresh will extend their closing dates.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Last Refresh Result */}
                  {lastRefreshResult && (
                    <div className={`p-4 rounded-lg border ${lastRefreshResult.success ? 'border-blue-200 bg-blue-50' : 'border-red-200 bg-red-50'}`}>
                      <h4 className="text-sm font-semibold flex items-center gap-2 mb-2"
                        style={{ color: lastRefreshResult.success ? '#0E0E23' : '#DC2626' }}>
                        {lastRefreshResult.success
                          ? <><CheckCircle className="h-4 w-4" /> Refresh Successful</>
                          : <><XCircleIcon className="h-4 w-4" /> Refresh Failed</>
                        }
                      </h4>
                      {lastRefreshResult.success ? (
                        <div className="space-y-2">
                          <p className="text-xs text-[#0E0E23]">
                            {lastRefreshResult.message} • Completed at {new Date(lastRefreshResult.completedAt).toLocaleString()}
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                            <div className="text-xs p-2 rounded bg-white border border-blue-200">
                              <span className="font-medium text-blue-700">{lastRefreshResult.changes?.newJobs || 0}</span> new jobs added
                            </div>
                            <div className="text-xs p-2 rounded bg-white border border-blue-200">
                              <span className="font-medium text-blue-700">{lastRefreshResult.changes?.newCompanies || 0}</span> new companies
                            </div>
                            <div className="text-xs p-2 rounded bg-white border border-blue-200">
                              <span className="font-medium text-blue-700">{lastRefreshResult.changes?.jobsReactivated || 0}</span> jobs re-activated
                            </div>
                            <div className="text-xs p-2 rounded bg-white border border-blue-200">
                              <span className="font-medium text-blue-700">{lastRefreshResult.changes?.newCourses || 0}</span> new courses
                            </div>
                          </div>
                          {lastRefreshResult.after && (
                            <div className="flex gap-4 mt-2 text-xs text-[#7F839A]">
                              <span>After: {lastRefreshResult.after.activeJobs} active jobs, {lastRefreshResult.after.companies} companies, {lastRefreshResult.after.trainingCourses} courses</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-red-700">{lastRefreshResult.error || 'Unknown error occurred'}</p>
                      )}
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    <Button
                      className="text-white text-sm flex-1"
                      style={{ backgroundColor: theme.primary }}
                      disabled={refreshStatus === 'checking' || refreshStatus === 'refreshing'}
                      onClick={async () => {
                        setRefreshStatus('checking')
                        setRefreshData(null)
                        try {
                          const res = await apiFetch('/api/data-refresh')
                          const data = await res.json()
                          setRefreshData(data)
                          setRefreshStatus('idle')
                        } catch (err) {
                          setRefreshData({ error: 'Failed to check status', canRefresh: false })
                          setRefreshStatus('error')
                        }
                      }}
                      onMouseEnter={(e) => { if (refreshStatus === 'idle') (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
                      onMouseLeave={(e) => { if (refreshStatus === 'idle') (e.target as HTMLElement).style.backgroundColor = theme.primary }}
                    >
                      {refreshStatus === 'checking'
                        ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Checking...</>
                        : <><Server className="h-4 w-4 mr-1" /> Check Status</>
                      }
                    </Button>
                    <Button
                      className="text-white text-sm flex-1"
                      style={{ backgroundColor: '#ea5703' }}
                      disabled={refreshStatus === 'refreshing' || refreshStatus === 'checking'}
                      onClick={async () => {
                        setRefreshStatus('refreshing')
                        setLastRefreshResult(null)
                        try {
                          const token = useAuthStore.getState().token
                          const res = await apiFetch('/api/data-refresh', {
                            method: 'POST',
                            headers: {
                              'Content-Type': 'application/json',
                              'Authorization': `Bearer ${token}`,
                            },
                          })
                          const data = await res.json()
                          setLastRefreshResult(data)
                          setLastRefreshTime(new Date().toLocaleString())
                          setRefreshStatus(data.success ? 'success' : 'error')
                          // Re-check stats after refresh
                          if (data.success) {
                            const statsRes = await apiFetch('/api/data-refresh')
                            const statsData = await statsRes.json()
                            setRefreshData(statsData)
                          }
                        } catch (err: any) {
                          setLastRefreshResult({ success: false, error: err.message || 'Network error' })
                          setRefreshStatus('error')
                        }
                      }}
                      onMouseEnter={(e) => { if (refreshStatus !== 'refreshing') (e.target as HTMLElement).style.backgroundColor = '#c2410c' }}
                      onMouseLeave={(e) => { if (refreshStatus !== 'refreshing') (e.target as HTMLElement).style.backgroundColor = '#ea5703' }}
                    >
                      {refreshStatus === 'refreshing'
                        ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Refreshing Data...</>
                        : <><RefreshCw className="h-4 w-4 mr-1" /> Refresh Job Data</>
                      }
                    </Button>
                  </div>

                  {/* Full Seed Option */}
                  <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/50">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <h4 className="text-sm font-semibold text-amber-900">Full Database Reseed</h4>
                        <p className="text-xs text-amber-700 mt-1">
                          For a complete database reset, use the seed-production endpoint directly with the Vercel token. This will add all missing core users, companies, jobs, and training courses from the live dataset.
                        </p>
                        <Button
                          variant="outline"
                          className="text-xs mt-2 border-amber-300 text-amber-800 hover:bg-amber-100"
                          disabled={refreshStatus === 'refreshing'}
                          onClick={async () => {
                            if (!confirm('This will run a full seed of the production database. Continue?')) return
                            setRefreshStatus('refreshing')
                            setLastRefreshResult(null)
                            try {
                              const token = useAuthStore.getState().token
                              const res = await apiFetch('/api/seed-production', {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  'Authorization': `Bearer ${token}`,
                                },
                                body: JSON.stringify({ mode: 'full' }),
                              })
                              const data = await res.json()
                              setLastRefreshResult({
                                success: data.success !== false,
                                message: data.message || data.error || 'Seed completed',
                                completedAt: data.completedAt || new Date().toISOString(),
                                changes: {
                                  newJobs: data.stats?.jobs || 0,
                                  newCompanies: data.stats?.companies || 0,
                                  newCourses: data.stats?.trainingCourses || 0,
                                  jobsReactivated: 0,
                                },
                                after: data.stats,
                                error: data.error,
                              })
                              setLastRefreshTime(new Date().toLocaleString())
                              setRefreshStatus(data.success !== false ? 'success' : 'error')
                              // Re-check stats
                              const statsRes = await apiFetch('/api/data-refresh')
                              const statsData = await statsRes.json()
                              setRefreshData(statsData)
                            } catch (err: any) {
                              setLastRefreshResult({ success: false, error: err.message || 'Network error' })
                              setRefreshStatus('error')
                            }
                          }}
                        >
                          <Database className="h-3.5 w-3.5 mr-1" /> Full Reseed
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Last Refresh Time */}
                  {lastRefreshTime && (
                    <div className="flex items-center gap-2 text-xs text-[#7F839A]">
                      <Clock className="h-3.5 w-3.5" />
                      <span>Last refresh: {lastRefreshTime}</span>
                    </div>
                  )}

                  {/* Vercel Token Status */}
                  <div className="p-4 rounded-lg border border-[#E4E7F0] bg-[#F6F9FB] space-y-3">
                    <h4 className="text-sm font-semibold text-[#0E0E23] flex items-center gap-2">
                      <Key className="h-4 w-4" style={{ color: theme.primary }} /> Authentication & Vercel Token
                    </h4>
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        {refreshData?.vercelTokenConfigured ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-blue-500" />
                            <span className="text-xs font-medium text-blue-700">VERCEL_TOKEN is configured</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="h-4 w-4 text-amber-500" />
                            <span className="text-xs font-medium text-amber-700">VERCEL_TOKEN not yet configured</span>
                          </>
                        )}
                      </div>
                      <p className="text-[11px] text-[#7F839A]">
                        <strong>For UI access:</strong> Your Super Admin login session is used for authentication — no extra setup needed.
                      </p>
                      <p className="text-[11px] text-[#7F839A]">
                        <strong>For cron/external access:</strong> Set <code className="bg-white px-1 py-0.5 rounded text-[10px] font-mono border border-[#E4E7F0]">VERCEL_TOKEN</code> in Vercel Dashboard → Settings → Environment Variables. Then call:{' '}
                        <code className="bg-white px-1 py-0.5 rounded text-[10px] font-mono border border-[#E4E7F0]">
                          curl -X POST https://3boxesjobs.com/api/data-refresh -H "Authorization: Bearer $VERCEL_TOKEN"
                        </code>
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        )}
      </Tabs>
    </div>
  )

  // ─── Audit Logs ──────────────────────────────────────────────────
  const renderAuditLogs = () => (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">Audit Logs</h2>
          <p className="text-sm text-[#7F839A]">{filteredAudit.length} log entries</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="text-sm rounded-lg" onClick={fetchAuditLog} disabled={auditLoading}>
            <RefreshCw className={'h-4 w-4 mr-1' + (auditLoading ? ' animate-spin' : '')} /> Refresh
          </Button>
          <Button variant="outline" className="text-sm rounded-lg" onClick={exportAudit}>
            <Download className="h-4 w-4 mr-1" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <Select value={auditUserFilter} onValueChange={setAuditUserFilter}>
              <SelectTrigger className="w-full sm:w-[180px] h-9 text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg">
                <SelectValue placeholder="Filter User" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Users</SelectItem>
                {[...new Set(auditLog.map(a => a.user))].map(u => (
                  <SelectItem key={u} value={u}>{u}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={auditTypeFilter} onValueChange={setAuditTypeFilter}>
              <SelectTrigger className="w-full sm:w-[160px] h-9 text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg">
                <SelectValue placeholder="Action Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="create">Create</SelectItem>
                <SelectItem value="update">Update</SelectItem>
                <SelectItem value="delete">Delete</SelectItem>
                <SelectItem value="login">Login</SelectItem>
                <SelectItem value="config">Config</SelectItem>
              </SelectContent>
            </Select>
            <Input type="date" value={auditDateFilter} onChange={e => setAuditDateFilter(e.target.value)}
              className="w-full sm:w-[160px] h-9 text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg" />
          </div>
        </CardContent>
      </Card>

      {/* Audit Table */}
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F6F9FB] hover:bg-[#F6F9FB]">
                  <TableHead className="text-xs font-semibold text-[#7F839A]">Timestamp</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A]">User</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A]">Action</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A] hidden md:table-cell">Target</TableHead>
                  <TableHead className="text-xs font-semibold text-[#7F839A]">Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAudit.map(entry => {
                  const typeColors: Record<string, { bg: string; text: string }> = {
                    create: { bg: '#eff2fb', text: '#0E0E23' },
                    update: { bg: '#EFF6FF', text: '#0E0E23' },
                    delete: { bg: '#FEF2F2', text: '#DC2626' },
                    login: { bg: '#F5F3FF', text: '#4d7cff' },
                    config: { bg: '#FFF7ED', text: '#ea5703' },
                  }
                  const tc = typeColors[entry.type] || typeColors.update
                  return (
                    <TableRow key={entry.id} className="hover:bg-[#F6F9FB]">
                      <TableCell className="text-xs text-[#7F839A] whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </TableCell>
                      <TableCell className="text-sm font-medium text-[#0E0E23]">{entry.user}</TableCell>
                      <TableCell className="text-sm text-[#0E0E23]">{entry.action}</TableCell>
                      <TableCell className="text-sm text-[#7F839A] hidden md:table-cell truncate max-w-[200px]">{entry.target}</TableCell>
                      <TableCell>
                        <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 capitalize"
                          style={{ backgroundColor: tc.bg, color: tc.text }}>
                          {entry.type}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {filteredAudit.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-sm text-[#7F839A]">
                      No audit entries found matching your filters
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )

  // ─── Main Content Router ─────────────────────────────────────────
  const renderContent = () => {
    switch (activeView) {
      case 'dashboard': return renderDashboard()
      case 'profile': return <AdminProfileView />
      case 'users': return renderUserManagement()
      case 'candidates': return renderCandidatesView()
      case 'company-verification': return <CompanyVerificationView />
      case 'roles': return renderRoleAccess()
      case 'interview': return renderInterviewConfig()
      case 'cms': return <CmsView />
      case 'ads': return <AdManagerView />
      case 'reports': return <AdminReportsView />
      case 'invite': return <InviteView />
      case 'sourcing': return <DataSourcingView />
      case 'job-posts': return <AdminJobsView />
      case 'google-analytics': return <AdminVisitorAnalyticsView />
      case 'agent-team': return <AIAgentDashboard defaultTab="agent-team" />
      case 'content': return <AdminContentView />
      case 'analytics': return <AdminAnalyticsView />
      case 'notifications': return <NotificationsView allowAnnounce />
      case 'support': return <AdminSupportTicketsView />
      case 'settings': return renderSettings()
      case 'email': return <EmailSettingsView />
      case 'ai-agents': return <AIAgentDashboard />
      case 'audit': return renderAuditLogs()
      case 'feedback': return <SoftwareFeedbackView />
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  //  LAYOUT
  // ═══════════════════════════════════════════════════════════════════

  return (
    <div className="min-h-screen bg-[#EAEDF7]">
      <Navbar />
      {/* Floating support-conversations launcher (the team side of live chat) */}
      <AdminChatWidget />
      <div className="flex">
        {/* ─── Desktop Sidebar ──────────────────────────────────── */}
        <aside className={`${sidebarOpen ? 'w-[260px]' : 'w-[72px]'} hidden lg:flex flex-col bg-[var(--theme-sidebar)] min-h-[calc(100vh-4rem)] transition-all duration-300 relative border-r border-[#E4E7F0] border-r border-[#E4E7F0]`}>
          {/* Collapse toggle */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="absolute -right-3 top-6 z-10 w-6 h-6 bg-white border border-gray-200 rounded-full flex items-center justify-center shadow-sm hover:shadow-md transition-shadow"
          >
            <ChevronRight className={`h-3 w-3 text-gray-600 transition-transform ${sidebarOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Admin label */}
          {sidebarOpen && (
            <div className="px-5 pt-5 pb-2">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5" style={{ color: 'var(--theme-sidebar-active)' }} />
                <span className="text-[#0E0E23] font-bold text-sm">{getRoleLabel(user?.role)} Panel</span>
              </div>
              <p className="text-[10px] text-[#A1A4B5] mt-0.5 ml-7 truncate">{user?.email}</p>
            </div>
          )}

          {/* Nav items — each section is a real link at the site root (/users, /analytics, …) */}
          <nav className="flex-1 px-3 pt-4 space-y-1 overflow-y-auto">
            {navItems.map((item) => (
              <Link key={item.id} href={hrefFor(item.id)}
                onClick={(e) => handleLinkClick(e, () => navigate(item.id))}
                aria-current={activeView === item.id ? 'page' : undefined}
                title={sidebarOpen ? undefined : item.label}
                className={`sidebar-nav-item w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-200 ${
                  activeView === item.id
                    ? 'active bg-[var(--theme-primary-light)] text-[var(--theme-primary-hover)] font-semibold'
                    : 'text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23]'
                }`}>
                <item.icon className="h-[18px] w-[18px] flex-shrink-0" />
                {sidebarOpen && <span className="truncate">{item.label}</span>}
              </Link>
            ))}
          </nav>

          {/* Bottom: signed-in user, ThemeSwitcher, Website, Settings & Logout */}
          <div className="px-3 pb-4 space-y-1">
            {sidebarOpen ? (
              <>
                <button onClick={() => navigate('profile' as AdminView)}
                  className="w-full flex items-center gap-3 px-3 py-2 mb-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] border-b border-[var(--theme-sidebar-hover)] pb-3">
                  <Avatar className="h-8 w-8 flex-shrink-0">
                    {user?.avatar ? <AvatarImage src={user.avatar} alt={user?.name || 'Admin'} />
                      : <AvatarFallback className="text-[10px] font-semibold" style={{ backgroundColor: `${theme.primary}20`, color: theme.primary }}>
                          {(user?.name || 'A').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
                        </AvatarFallback>}
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#0E0E23] truncate">{user?.name || 'Admin'}</span>
                    <span className="block text-[10px] text-[#7F839A] truncate">{getRoleLabel(user?.role)}</span>
                  </span>
                </button>
                <ThemeSwitcher />
                <Link href="/"
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23] transition-colors">
                  <ExternalLink className="h-[18px] w-[18px]" />
                  <span>Back to Website</span>
                </Link>
                <Link href={hrefFor('settings')}
                  onClick={(e) => handleLinkClick(e, () => navigate('settings'))}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23] transition-colors">
                  <Settings className="h-[18px] w-[18px]" />
                  <span>Settings</span>
                </Link>
                <button className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#B42318] transition-colors"
                  onClick={handleLogout}>
                  <LogOut className="h-[18px] w-[18px]" />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <>
                <button onClick={() => navigate('profile' as AdminView)}
                  title={`${user?.name || 'Admin'} — profile`} aria-label="Open profile"
                  className="w-full flex items-center justify-center px-3 py-2 rounded-lg hover:bg-[var(--theme-sidebar-hover)]">
                  <Avatar className="h-8 w-8">
                    {user?.avatar ? <AvatarImage src={user.avatar} alt={user?.name || 'Admin'} />
                      : <AvatarFallback className="text-[10px] font-semibold" style={{ backgroundColor: `${theme.primary}20`, color: theme.primary }}>
                          {(user?.name || 'A').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
                        </AvatarFallback>}
                  </Avatar>
                </button>
                <Link href="/" title="Back to website (home page)" aria-label="Back to website"
                className="w-full flex items-center justify-center px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23] transition-colors">
                <ExternalLink className="h-[18px] w-[18px]" />
                </Link>
              </>
            )}
          </div>
        </aside>

        {/* ─── Mobile Nav Overlay ───────────────────────────────── */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50">
            <div className="absolute inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
            <div className="absolute left-0 top-0 bottom-0 w-[260px] bg-[var(--theme-sidebar)] flex flex-col overflow-y-auto">
              <div className="flex items-center justify-between px-4 h-16 border-b border-[var(--theme-sidebar-hover)]">
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5" style={{ color: 'var(--theme-sidebar-active)' }} />
                  <span className="text-[#0E0E23] font-bold">{getRoleLabel(user?.role)} Panel</span>
                </div>
                <button onClick={() => setMobileMenuOpen(false)} className="text-[#0E0E23]/60"><X className="h-5 w-5" /></button>
              </div>
              <nav className="flex-1 px-3 pt-4 space-y-1">
                {navItems.map((item) => (
                  <Link key={item.id} href={hrefFor(item.id)}
                    onClick={(e) => handleLinkClick(e, () => { navigate(item.id); setMobileMenuOpen(false) })}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
                      activeView === item.id ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary-hover)] font-semibold' : 'text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23]'
                    }`}>
                    <item.icon className="h-[18px] w-[18px]" />
                    <span>{item.label}</span>
                  </Link>
                ))}
              </nav>
              <div className="px-3 pb-4 space-y-1">
                <button onClick={() => { navigate('profile' as AdminView); setMobileMenuOpen(false) }}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] border-b border-[var(--theme-sidebar-hover)] mb-2 pb-3">
                  <Avatar className="h-8 w-8 flex-shrink-0">
                    {user?.avatar ? <AvatarImage src={user.avatar} alt={user?.name || 'Admin'} />
                      : <AvatarFallback className="text-[10px] font-semibold" style={{ backgroundColor: `${theme.primary}20`, color: theme.primary }}>
                          {(user?.name || 'A').split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)}
                        </AvatarFallback>}
                  </Avatar>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#0E0E23] truncate">{user?.name || 'Admin'}</span>
                    <span className="block text-[10px] text-[#7F839A] truncate">{getRoleLabel(user?.role)}</span>
                  </span>
                </button>
                <ThemeSwitcher />
                <Link href="/" className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#0E0E23]/75 hover:text-[#0E0E23]">
                  <ExternalLink className="h-[18px] w-[18px]" /><span>Back to Website</span>
                </Link>
                <button className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#0E0E23]/75 hover:text-[#B42318]"
                  onClick={handleLogout}>
                  <LogOut className="h-[18px] w-[18px]" /><span>Logout</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ─── Mobile Bottom Nav ────────────────────────────────── */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-40 px-2 py-1.5 shadow-lg">
          <div className="flex justify-around">
            {MOBILE_NAV_ITEMS.map((id) => {
              const item = navItems.find(n => n.id === id)
              if (!item) return null
              return (
                <Link key={item.id} href={hrefFor(item.id)}
                  onClick={(e) => handleLinkClick(e, () => navigate(item.id))}
                  className={`flex flex-col items-center py-1 px-2 text-xs rounded-lg transition-colors ${
                    activeView === item.id ? 'text-[var(--theme-primary)] font-medium' : 'text-[#7F839A]'
                  }`}>
                  <item.icon className="h-5 w-5 mb-0.5" />
                  <span className="truncate max-w-[64px] text-[10px]">{item.label.split(' ')[0]}</span>
                </Link>
              )
            })}
            <Link href="/" className="flex flex-col items-center py-1 px-2 text-xs text-[#7F839A]">
              <Home className="h-5 w-5 mb-0.5" />
              <span className="text-[10px]">Home</span>
            </Link>
            <button className="flex flex-col items-center py-1 px-2 text-xs text-[#7F839A]" onClick={() => setMobileMenuOpen(true)}>
              <Menu className="h-5 w-5 mb-0.5" />
              <span className="text-[10px]">More</span>
            </button>
          </div>
        </div>

        {/* ─── Main Content ─────────────────────────────────────── */}
        <main className="flex-1 min-w-0">
          {/* Breadcrumb */}
          <div className="px-4 lg:px-8 pt-5 pb-0">
            <div className="flex items-center justify-between">
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#7F839A] flex-wrap">
                <Link href="/" className="flex items-center gap-1.5 hover:text-[var(--theme-primary)]">
                  <Home className="h-3.5 w-3.5" />
                  <span>Home</span>
                </Link>
                <ChevronRight className="h-3 w-3" />
                {activeView === 'dashboard' ? (
                  <span className="text-[#0E0E23] font-medium">Admin Dashboard</span>
                ) : (
                  <>
                    <Link href="/admin" className="hover:text-[var(--theme-primary)]">Admin</Link>
                    <ChevronRight className="h-3 w-3" />
                    <span className="text-[#0E0E23] font-medium" aria-current="page">{viewLabels[activeView]}</span>
                  </>
                )}
              </nav>
              <div className="hidden sm:flex items-center gap-2 text-xs text-[#7F839A]">
                <Calendar className="h-3.5 w-3.5" />
                {new Date().toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
              </div>
            </div>
          </div>
          <div className="p-4 lg:p-8 pb-24 lg:pb-8">
            {renderContent()}
          </div>
        </main>
      </div>
    </div>
  )
}
