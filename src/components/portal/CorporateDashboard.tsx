'use client'

import { apiFetch } from '@/lib/api-client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { EMPLOYER_VIEWS } from '@/lib/routes'
import { useRouteView, handleLinkClick } from '@/lib/use-route-view'
import { ThemeSwitcher } from '@/components/portal/ThemeSwitcher'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Navbar } from './Navbar'
import { MyJobsList } from './MyJobsList'
import { OfferManager } from './OfferManager'
import { InterviewScheduler } from './InterviewScheduler'
import { CandidateRankingView } from './CandidateRankingView'
import { ResumeScreeningView } from './ResumeScreeningView'
import { PricingPage } from './PricingPage'
import { NotificationsView } from './NotificationsView'
import { SupportCenterView } from './SupportCenterView'
import { SupportChatWidget } from './SupportChatWidget'
import { CandidateResumeViewer, type ResumeViewerTarget } from './CandidateResumeViewer'
import { CompanyVerificationGate, OtpVerificationCard, type CompanyVerificationState } from './CompanyVerificationGate'
import { CandidateDetailContent, type CandidateDetailData } from './CandidateDetailContent'
import { plainText } from '@/lib/text'
import { toast } from 'sonner'
import {
  LayoutDashboard, Briefcase, FileCheck, Building2, BarChart3, Plus,
  Users, TrendingUp, MapPin, Clock, DollarSign, Search, Target,
  ChevronRight, Eye, CheckCircle2, XCircle, Star,
  Calendar, FileText, Brain, GraduationCap, ArrowUpRight, ArrowDownRight,
  LogOut, Settings, User, Home, Menu, X, PieChart, BriefcaseMedical, Loader2,
  UserCheck, Award, MessageSquare, Globe, Zap, UserSearch, CreditCard, Bell,
  LifeBuoy,
} from 'lucide-react'

// Every section is a URL under /employer/<section>; the ids live in EMPLOYER_VIEWS (src/lib/routes.ts).
type View = (typeof EMPLOYER_VIEWS)[number]

/** Browser-tab title per section. */
const VIEW_TITLES: Record<View, string> = {
  dashboard: 'Dashboard',
  'post-job': 'Post a Job',
  'my-jobs': 'Company Jobs',
  applications: 'Applications',
  'find-candidates': 'Find Candidates',
  'candidate-ranking': 'AI Candidate Ranking',
  'resume-screening': 'Resume Screening',
  interviews: 'Interviews',
  offers: 'Offers',
  pricing: 'Pricing',
  profile: 'Company Profile',
  analytics: 'Analytics',
  notifications: 'Notifications',
  support: 'Support',
}

const navItems: { id: View; label: string; icon: any }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'post-job', label: 'Post Job', icon: Plus },
  { id: 'my-jobs', label: 'Company Jobs', icon: Briefcase },
  { id: 'applications', label: 'Applications', icon: FileCheck },
  { id: 'find-candidates', label: 'Find Candidates', icon: Search },
  { id: 'candidate-ranking', label: 'AI Ranking', icon: Brain },
  { id: 'resume-screening', label: 'Resume Screening', icon: FileText },
  { id: 'interviews', label: 'Interviews', icon: Calendar },
  { id: 'offers', label: 'Offers', icon: DollarSign },
  { id: 'pricing', label: 'Pricing', icon: CreditCard },
  { id: 'profile', label: 'Company Profile', icon: Building2 },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'support', label: 'Support', icon: LifeBuoy },
]

/** Mobile bottom bar: [section id, short label] */
const MOBILE_NAV: [View, string][] = [
  ['dashboard', 'Home'], ['post-job', 'Post Job'], ['applications', 'Applied'], ['notifications', 'Alerts'], ['profile', 'Profile'],
]

export function CorporateDashboard() {
  const { user } = useAuthStore()
  const { theme } = useTheme()
  const router = useRouter()
  // The active section is the URL: /employer shows the dashboard, /employer/<section> that section.
  const { view: activeView, navigate, hrefFor } = useRouteView('/employer', EMPLOYER_VIEWS, VIEW_TITLES)
  const handleLogout = () => {
    useAuthStore.getState().logout()
    router.push('/')
  }
  const [stats, setStats] = useState({ totalJobs: 0, activeJobs: 0, totalApplications: 0, shortlisted: 0 })
  const [jobs, setJobs] = useState<any[]>([])
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // ─── Company verification gate ───
  // A CORPORATE account that has not been approved (document review) sees the
  // verification screen instead of the portal, on every section.
  const [verification, setVerification] = useState<CompanyVerificationState | null>(null)
  const loadVerification = async () => {
    try {
      const res = await apiFetch('/api/corporate/verification')
      if (res.ok) setVerification(await res.json())
      else setVerification(null)
    } catch {
      setVerification(null)
    }
  }
  useEffect(() => {
    if (user?.role === 'CORPORATE') loadVerification()
    else setVerification(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])
  const verificationLocked = user?.role === 'CORPORATE' && !!verification && verification.status !== 'APPROVED'

  const loadJobs = async () => {
    try {
      // scope=mine: the API scopes to the signed-in company from the token —
      // every listing in every status (the public search only returns ACTIVE
      // jobs of all companies, capped at 50, which hid converted jobs).
      const res = await apiFetch('/api/jobs?scope=mine&limit=50')
      if (res.ok) {
        const data = await res.json()
        const myJobs = data.jobs || []
        setJobs(myJobs)
        setStats({
          totalJobs: myJobs.length,
          activeJobs: myJobs.filter((j: any) => j.status === 'ACTIVE').length,
          totalApplications: myJobs.reduce((acc: number, j: any) => acc + (j.applications?.length || j.applicationCount || 0), 0),
          shortlisted: 0,
        })
      }
    } catch {}
  }

  useEffect(() => {
    if (!user) return
    loadJobs()
  }, [user])

  const renderContent = () => {
    // Unapproved companies see only the verification screen — no candidate or
    // job data anywhere in the portal until the admin approves the documents.
    if (verificationLocked && verification) {
      return <CompanyVerificationGate state={verification} onUpdated={loadVerification} />
    }
    switch (activeView) {
      case 'dashboard': return <CorpDashboardHome stats={stats} jobs={jobs} onNavigate={navigate} />
      case 'post-job': return <PostJobForm onPosted={loadJobs} />
      case 'my-jobs': return <MyJobsList jobs={jobs} onRefresh={loadJobs} title="Company Jobs" emptyText="No jobs for your company yet" />
      case 'applications': return <CorpApplications />
      case 'find-candidates': return <FindCandidates />
      case 'candidate-ranking': return <CandidateRankingView />
      case 'resume-screening': return <ResumeScreeningView />
      case 'interviews': return <InterviewScheduler />
      case 'offers': return <OfferManager />
      case 'pricing': return <PricingPage />
      case 'profile': return <CompanyProfile />
      case 'analytics': return <CorpAnalytics stats={stats} jobs={jobs} />
      case 'notifications': return <NotificationsView />
      case 'support': return <SupportCenterView />
    }
  }

  const profileComplete = 60

  return (
    <div className="min-h-screen bg-[#EAEDF7]">
      <Navbar />
      {/* Floating live-chat launcher for the support team */}
      <SupportChatWidget />
      <div className="flex">
        {/* Sidebar - JobBox style */}
        <aside className={`${sidebarOpen ? 'w-[260px]' : 'w-[72px]'} hidden lg:flex flex-col bg-[var(--theme-sidebar)] min-h-[calc(100vh-4rem)] transition-all duration-300 relative border-r border-[#E4E7F0]`}>
          <button onClick={() => setSidebarOpen(!sidebarOpen)}
            className="absolute -right-3 top-6 z-10 w-6 h-6 bg-white border border-gray-200 rounded-full flex items-center justify-center shadow-sm hover:shadow-md transition-shadow">
            <ChevronRight className={`h-3 w-3 text-gray-600 transition-transform ${sidebarOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Nav items — each section is a real link (/employer/<section>) */}
          <nav className="flex-1 px-3 pt-6 space-y-1 overflow-y-auto">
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

          {sidebarOpen && (
            <div className="px-6 pb-4">
              <div className="border-t border-[var(--theme-sidebar-hover)] pt-5">
                <div className="text-center mb-3">
                  <div className="relative w-20 h-20 mx-auto mb-3">
                    <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                      <circle cx="40" cy="40" r="34" fill="none" strokeWidth="6" style={{ stroke: theme.sidebarHover }} />
                      <circle cx="40" cy="40" r="34" fill="none" strokeWidth="6"
                        strokeDasharray={`${profileComplete * 2.14} 214`} strokeLinecap="round" style={{ stroke: theme.sidebarActive }} />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[#0E0E23] text-sm font-bold">{profileComplete}%</span>
                  </div>
                  <p className="text-xs text-[#A1A4B5] font-medium">Profile Completed</p>
                  <p className="text-[10px] text-[#A1A4B5] mt-1 leading-tight">Complete your company profile to attract top talent</p>
                </div>
                <Button size="sm" className="w-full bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs rounded-lg h-8"
                  onClick={() => navigate('profile')}>
                  Complete Profile
                </Button>
              </div>
            </div>
          )}

          {sidebarOpen && (
            <div className="px-4 pb-4">
              <div className="bg-gradient-to-br from-[var(--theme-sidebar-hover)] to-[var(--theme-sidebar)] rounded-xl p-4 text-center">
                <span className="text-[#A1A4B5] text-[10px] uppercase tracking-wider font-semibold">Need</span>
                <span className="block text-xl font-bold text-white -mt-1">TALENT?</span>
                <p className="text-[9px] text-[#8BA6C4] mt-1 leading-tight">Post your job and reach thousands of candidates</p>
                <Button size="sm" variant="outline" className="w-full mt-3 text-xs h-7 border-white/40 text-white hover:bg-white/10"
                  onClick={() => navigate('post-job')}>
                  Post Job Now
                </Button>
              </div>
            </div>
          )}

          {/* Bottom: ThemeSwitcher, Website & Logout */}
          <div className="px-3 pb-4 space-y-1">
            {sidebarOpen ? (
              <>
                <ThemeSwitcher />
                <Link href="/"
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23] transition-colors">
                  <Globe className="h-[18px] w-[18px]" /><span>Back to Website</span>
                </Link>
                <Link href="/employer/profile"
                  onClick={(e) => handleLinkClick(e, () => navigate('profile'))}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23] transition-colors">
                  <Settings className="h-[18px] w-[18px]" /><span>Settings</span>
                </Link>
                <button className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#B42318] transition-colors"
                  onClick={handleLogout}>
                  <LogOut className="h-[18px] w-[18px]" /><span>Logout</span>
                </button>
              </>
            ) : (
              <Link href="/" title="Back to website (home page)" aria-label="Back to website"
                className="w-full flex items-center justify-center px-3 py-2 rounded-lg text-sm text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23] transition-colors">
                <Globe className="h-[18px] w-[18px]" />
              </Link>
            )}
          </div>
        </aside>

        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-50">
            <div className="absolute inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
            <div className="absolute left-0 top-0 bottom-0 w-[260px] bg-[var(--theme-sidebar)] flex flex-col overflow-y-auto">
              <div className="flex items-center justify-between px-4 h-16 border-b border-[var(--theme-sidebar-hover)]">
                <span className="text-white font-bold">3 Boxes Jobs</span>
                <button onClick={() => setMobileMenuOpen(false)} className="text-[#0E0E23]/60"><X className="h-5 w-5" /></button>
              </div>
              <nav className="flex-1 px-3 pt-4 space-y-1">
                {navItems.map((item) => (
                  <Link key={item.id} href={hrefFor(item.id)}
                    onClick={(e) => handleLinkClick(e, () => { navigate(item.id); setMobileMenuOpen(false) })}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
                      activeView === item.id ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary-hover)] font-semibold' : 'text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23]'
                    }`}>
                    <item.icon className="h-[18px] w-[18px]" /><span>{item.label}</span>
                  </Link>
                ))}
              </nav>
              <div className="px-3 pb-4 space-y-1">
                <Link href="/" className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#0E0E23]/75 hover:text-[#0E0E23]">
                  <Globe className="h-[18px] w-[18px]" /><span>Back to Website</span>
                </Link>
                <button className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#0E0E23]/75 hover:text-[#B42318]" onClick={handleLogout}>
                  <LogOut className="h-[18px] w-[18px]" /><span>Logout</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mobile bottom nav */}
        <div className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-40 px-2 py-1.5 shadow-lg">
          <div className="flex justify-around">
            {MOBILE_NAV.map(([id, shortLabel]) => {
              const item = navItems.find(n => n.id === id)
              if (!item) return null
              const Icon = item.icon
              return (
                <Link key={id} href={hrefFor(id)}
                  onClick={(e) => handleLinkClick(e, () => navigate(id))}
                  className={`flex flex-col items-center py-1 px-2 text-xs rounded-lg transition-colors ${
                    activeView === id ? 'text-[var(--theme-primary)] font-medium' : 'text-[#7F839A]'
                  }`}>
                  <Icon className="h-5 w-5 mb-0.5" />
                  <span className="truncate max-w-[64px] text-[10px]">{shortLabel}</span>
                </Link>
              )
            })}
            <button className="flex flex-col items-center py-1 px-2 text-xs text-[#7F839A]" onClick={() => setMobileMenuOpen(true)}>
              <Menu className="h-5 w-5 mb-0.5" /><span className="text-[10px]">More</span>
            </button>
          </div>
        </div>

        {/* Main Content */}
        <main className="flex-1 min-w-0">
          <div className="px-4 lg:px-8 pt-5 pb-0">
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-[#7F839A] flex-wrap">
              <Link href="/" className="flex items-center gap-1.5 hover:text-[var(--theme-primary)]">
                <Home className="h-3.5 w-3.5" />
                <span>Home</span>
              </Link>
              <ChevronRight className="h-3 w-3" />
              {activeView === 'dashboard' ? (
                <span className="text-[#0E0E23] font-medium">Employer Dashboard</span>
              ) : (
                <>
                  <Link href="/employer" className="hover:text-[var(--theme-primary)]">Employer Portal</Link>
                  <ChevronRight className="h-3 w-3" />
                  <span className="text-[#0E0E23] font-medium" aria-current="page">{VIEW_TITLES[activeView]}</span>
                </>
              )}
            </nav>
          </div>
          <div className="p-4 lg:p-8 pb-24 lg:pb-8">{renderContent()}</div>
        </main>
      </div>
    </div>
  )
}

function CorpDashboardHome({ stats, jobs, onNavigate }: { stats: any; jobs: any[]; onNavigate: (v: View) => void }) {
  const { user } = useAuthStore()
  const { theme } = useTheme()

  // Real application feed + monthly chart — live from the company's applications.
  const [recentApplications, setRecentApplications] = useState<any[]>([])
  useEffect(() => {
    let cancelled = false
    apiFetch('/api/applications')
      .then((r) => (r.ok ? r.json() : { applications: [] }))
      .then((d) => { if (!cancelled) setRecentApplications(d.applications || []) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  const statusLabel = (s: string) =>
    s === 'APPLIED' ? 'New' : s === 'SHORTLISTED' ? 'Shortlisted' : s.startsWith('INTERVIEW') ? 'Interview' : 'Reviewed'

  const statCards = [
    { label: 'Total Jobs', value: stats.totalJobs, icon: Briefcase, color: '#4d7cff', bg: '#EEF2FF' },
    { label: 'Active Jobs', value: stats.activeJobs, icon: Target, color: '#0D9488', bg: '#E6F7F4' },
    { label: 'Applications', value: stats.totalApplications, icon: FileCheck, color: '#F59E0B', bg: '#FFFBEB' },
    { label: 'Shortlisted', value: stats.shortlisted, icon: Users, color: '#7C5CFC', bg: '#F5F3FF' },
  ]

  // Applications per month over the last six months — real counts.
  const chartBars = (() => {
    const now = new Date()
    const buckets: { label: string; count: number }[] = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      buckets.push({ label: d.toLocaleDateString('en', { month: 'short' }), count: 0 })
    }
    for (const a of recentApplications) {
      if (!a?.appliedDate) continue
      const t = new Date(a.appliedDate)
      const idx = (now.getFullYear() - t.getFullYear()) * 12 + now.getMonth() - t.getMonth()
      if (idx >= 0 && idx < 6) buckets[5 - idx].count++
    }
    return buckets
  })()
  const chartTotal = chartBars.reduce((s, b) => s + b.count, 0)
  const maxVal = Math.max(1, ...chartBars.map((b) => b.count))

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="rounded-xl p-6 lg:p-8 text-white relative overflow-hidden" style={{ background: 'var(--theme-gradient)' }}>
        <div className="relative z-10">
          <h1 className="text-2xl lg:text-3xl font-bold">Welcome, {user?.name}!</h1>
          <p className="text-white/75 mt-2 text-sm lg:text-base">Manage your job postings and find top talent for your team.</p>
          <div className="flex flex-wrap gap-3 mt-4">
            <Button size="sm" className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold text-xs rounded-lg px-4 h-9"
              onClick={() => onNavigate('post-job')}>
              <Plus className="h-3.5 w-3.5 mr-1.5" /> Post New Job
            </Button>
            <Button size="sm" variant="outline" className="border-[var(--theme-primary)] text-[var(--theme-primary)] hover:bg-[var(--theme-primary-light)] font-semibold text-xs rounded-lg px-4 h-9"
              onClick={() => onNavigate('applications')}>
              <FileCheck className="h-3.5 w-3.5 mr-1.5" /> Review Applications
            </Button>
          </div>
        </div>
        <div className="absolute right-0 top-0 w-64 h-64 rounded-full -mr-20 -mt-20" style={{ backgroundColor: theme.primary + '1A' }} />
        <div className="absolute right-20 bottom-0 w-32 h-32 rounded-full -mb-10" style={{ backgroundColor: theme.primary + '0D' }} />
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((s) => (
          <div key={s.label} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E7F0] cursor-pointer"
            onClick={() => {
              if (s.label === 'Applications' || s.label === 'Shortlisted') onNavigate('applications')
              else if (s.label === 'Active Jobs' || s.label === 'Total Jobs') onNavigate('my-jobs')
            }}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#7F839A] font-medium">{s.label}</p>
                <p className="text-2xl font-bold text-[#0E0E23] mt-1">{s.value.toLocaleString()}</p>
              </div>
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: s.bg }}>
                <s.icon className="h-5 w-5" style={{ color: s.color }} />
              </div>
            </div>
            <div className="flex items-center gap-1 mt-2">
              <span className="text-xs text-[#7F839A]">live count from your company account</span>
            </div>
          </div>
        ))}
      </div>

      {/* Two column layout */}
      <div className="grid xl:grid-cols-3 gap-6">
        {/* Left: Application Stats chart + Recent Jobs */}
        <div className="xl:col-span-2 space-y-6">
          {/* Application Stats Chart */}
          <div className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#0E0E23]">Application Stats</h3>
              <Badge variant="outline" className="text-[10px] text-[#7F839A] border-[#E4E7F0]">Monthly</Badge>
            </div>
            <div className="relative h-56">
              {chartTotal === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-[#7F839A]">
                  No applications in the last six months yet — the chart fills in as candidates apply.
                </div>
              ) : (
                <>
                  <div className="absolute left-0 top-0 bottom-6 w-8 flex flex-col justify-between text-[9px] text-[#7F839A]">
                    <span>{maxVal}</span><span>{Math.round(maxVal * 0.75)}</span><span>{Math.round(maxVal * 0.5)}</span><span>{Math.round(maxVal * 0.25)}</span><span>0</span>
                  </div>
                  <div className="absolute left-8 right-0 top-0 bottom-6 flex flex-col justify-between">
                    {[0,1,2,3,4].map(i => <div key={i} className="border-t border-[#EAEDF7]" />)}
                  </div>
                  <div className="absolute left-10 right-0 top-0 bottom-6 flex items-end justify-around gap-2 px-2">
                    {chartBars.map((b, i) => (
                      <div key={i} className="flex flex-col items-center flex-1 h-full justify-end group">
                        <div className="relative w-full max-w-[32px]">
                          <div className="w-full rounded-t-md transition-all duration-500 hover:opacity-80 cursor-pointer"
                            style={{ height: `${(b.count / maxVal) * 100}%`, background: `linear-gradient(180deg, ${theme.primaryHover} 0%, ${theme.primaryRing} 100%)` }} />
                          <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-[#0E0E23] text-white text-[9px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                            {b.count} apps
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="absolute left-10 right-0 bottom-0 flex justify-around px-2">
                    {chartBars.map((b) => <span key={b.label} className="text-[9px] text-[#7F839A] flex-1 text-center">{b.label}</span>)}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Recent Jobs */}
          <div className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#0E0E23]">Company Jobs</h3>
              <Button variant="ghost" size="sm" className="text-[var(--theme-primary)] text-xs font-medium hover:bg-[var(--theme-primary-light)]"
                onClick={() => onNavigate('my-jobs')}>
                View All <ChevronRight className="h-3 w-3 ml-1" />
              </Button>
            </div>
            {jobs.length === 0 ? (
              <div className="text-center py-8 text-[#7F839A]">
                <Briefcase className="h-8 w-8 mx-auto mb-2 text-gray-300" />
                <p className="text-sm">No jobs posted yet. Post your first job!</p>
                <Button size="sm" className="mt-3 bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs rounded-lg"
                  onClick={() => onNavigate('post-job')}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Post Job
                </Button>
              </div>
            ) : (
              <div className="space-y-0">
                {jobs.slice(0, 5).map((job: any, idx: number) => (
                  <div key={job.id} className={`flex items-center justify-between py-3.5 ${idx < Math.min(jobs.length, 5) - 1 ? 'border-b border-[#EAEDF7]' : ''} group hover:bg-[#F6F9FB] -mx-2 px-2 rounded-lg transition-colors cursor-pointer`}>
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 border border-[#E4E7F0]" style={{ background: `linear-gradient(135deg, ${theme.primary}1A 0%, ${theme.primaryRing}1A 100%)` }}>
                        <Briefcase className="h-5 w-5 text-[var(--theme-primary)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-semibold text-[#0E0E23] truncate">{job.title}</h4>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          <span className="text-[10px] text-[#7F839A] flex items-center gap-0.5"><MapPin className="h-2.5 w-2.5" />{job.location || 'Remote'}</span>
                          <span className="text-[10px] text-[#7F839A] flex items-center gap-0.5"><Clock className="h-2.5 w-2.5" />{new Date(job.postedDate).toLocaleDateString()}</span>
                          <span className="text-[10px] text-[#7F839A] flex items-center gap-0.5"><Users className="h-2.5 w-2.5" />{job.applications?.length || 0} apps</span>
                        </div>
                      </div>
                    </div>
                    <Badge variant="outline" className={`text-[10px] h-5 px-2 border-0 font-medium ${
                      job.status === 'ACTIVE' ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary)]' : 'bg-[#EAEDF7] text-[#7F839A]'
                    }`}>{job.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Recent Applicants + Quick Actions */}
        <div className="space-y-6">
          {/* Recent Applicants */}
          <div className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#0E0E23]">Recent Applicants</h3>
              <Button variant="ghost" size="sm" className="text-[var(--theme-primary)] text-xs"
                onClick={() => onNavigate('applications')}>View All</Button>
            </div>
            <div className="space-y-0">
              {recentApplications.length === 0 ? (
                <p className="py-8 text-center text-sm text-[#7F839A]">No applications yet — new applicants appear here as candidates apply.</p>
              ) : recentApplications.slice(0, 5).map((a, idx) => {
                const name = plainText(a?.user?.name) || 'Candidate'
                const initials = name.split(' ').map((n: string) => n[0]).slice(0, 2).join('').toUpperCase()
                const label = statusLabel(String(a?.status || 'APPLIED'))
                const match = a?.aiMatchScore != null ? Math.round(a.aiMatchScore) : null
                return (
                  <div key={a.id || idx} className={`flex items-center gap-3 py-3 ${idx < Math.min(recentApplications.length, 5) - 1 ? 'border-b border-[#EAEDF7]' : ''}`}>
                    <Avatar className="h-9 w-9">
                      {a?.user?.avatar ? <AvatarImage src={String(a.user.avatar)} alt={name} /> : null}
                      <AvatarFallback className="text-white text-[10px] font-semibold" style={{ background: 'linear-gradient(135deg,#4d7cff,#7c9bff)' }}>
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-semibold text-[#0E0E23] truncate">{name}</h4>
                      <p className="text-[10px] text-[#7F839A] truncate">applied for {plainText(a?.job?.title) || 'a position'}</p>
                    </div>
                    <div className="flex flex-col items-end gap-0.5">
                      <Badge variant="outline" className={`text-[9px] h-4 px-1.5 border-0 font-medium ${
                        label === 'New' ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary-hover)]' :
                        label === 'Shortlisted' ? 'bg-[#EEF2FF] text-[#4d7cff]' :
                        label === 'Interview' ? 'bg-[#FFFBEB] text-[#F59E0B]' :
                        'bg-[#EAEDF7] text-[#7F839A]'
                      }`}>{label}</Badge>
                      {match != null && <span className="text-[9px] text-[#7F839A]">{match}% match</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="panel p-5">
            <h3 className="text-base font-semibold text-[#0E0E23] mb-4">Quick Actions</h3>
            <div className="space-y-2">
              <Button className="w-full justify-start bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs h-9 rounded-lg"
                onClick={() => onNavigate('post-job')}>
                <Plus className="h-3.5 w-3.5 mr-2" /> Post New Job
              </Button>
              <Button variant="outline" className="w-full justify-start text-xs h-9 rounded-lg border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                onClick={() => onNavigate('applications')}>
                <FileCheck className="h-3.5 w-3.5 mr-2" /> Review Applications
              </Button>
              <Button variant="outline" className="w-full justify-start text-xs h-9 rounded-lg border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                onClick={() => onNavigate('analytics')}>
                <BarChart3 className="h-3.5 w-3.5 mr-2" /> View Analytics
              </Button>
              <Button variant="outline" className="w-full justify-start text-xs h-9 rounded-lg border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                onClick={() => onNavigate('profile')}>
                <Building2 className="h-3.5 w-3.5 mr-2" /> Company Profile
              </Button>
            </div>
          </div>

          {/* Hiring banner */}
          <div className="banner-gradient rounded-xl p-5 text-white relative overflow-hidden">
            <div className="absolute right-0 bottom-0 w-24 h-24 rounded-full -mr-8 -mb-8" style={{ backgroundColor: theme.primary + '1A' }} />
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-3">
                <Zap className="h-5 w-5 text-[var(--theme-sidebar-active)]" />
                <h3 className="text-sm font-semibold">AI-Powered Hiring</h3>
              </div>
              <ul className="space-y-2 text-xs text-white/75 leading-relaxed">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--theme-sidebar-active)] mt-0.5 flex-shrink-0" />
                  <span>AI matches candidates to your job requirements automatically</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--theme-sidebar-active)] mt-0.5 flex-shrink-0" />
                  <span>Smart screening reduces hiring time by <strong className="text-white">60%</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--theme-sidebar-active)] mt-0.5 flex-shrink-0" />
                  <span>Get real-time analytics on applicant quality</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function PostJobForm({ onPosted }: { onPosted: () => void }) {
  const { user } = useAuthStore()
  const [form, setForm] = useState({
    title: '', description: '', requirements: '', responsibilities: '',
    salaryMin: '', salaryMax: '', jobType: 'full-time',
    experienceMin: '', experienceMax: '', location: '', isRemote: false,
    skills: '', benefits: '', openings: '1', closingDate: '',
  })
  const [loading, setLoading] = useState(false)
  // Which contact channels still need OTP verification before posting is allowed.
  const [contactMissing, setContactMissing] = useState<string[] | null>(null)

  const handleSubmit = async () => {
    if (!user || !form.title || !form.description) { toast.error('Title and description are required'); return }
    setLoading(true)
    try {
      const meRes = await fetch(`/api/auth/me?userId=${user.id}`)
      const meData = await meRes.json()
      if (!meData.corporateProfile) { toast.error('Corporate profile not found'); return }

      const res = await apiFetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form, corporateId: meData.corporateProfile.id,
          salaryMin: form.salaryMin ? parseInt(form.salaryMin) * 100000 : null,
          salaryMax: form.salaryMax ? parseInt(form.salaryMax) * 100000 : null,
          experienceMin: form.experienceMin ? parseInt(form.experienceMin) : null,
          experienceMax: form.experienceMax ? parseInt(form.experienceMax) : null,
          openings: parseInt(form.openings) || 1,
        }),
      })
      if (res.ok) {
        toast.success('Job posted successfully!')
        setForm({ title: '', description: '', requirements: '', responsibilities: '', salaryMin: '', salaryMax: '', jobType: 'full-time', experienceMin: '', experienceMax: '', location: '', isRemote: false, skills: '', benefits: '', openings: '1', closingDate: '' })
        onPosted()
      } else {
        const data = await res.json().catch(() => null)
        if (data?.code === 'CONTACT_NOT_VERIFIED') setContactMissing(data.missing || ['email', 'phone'])
        toast.error(data?.error || 'Failed to post job')
      }
    } catch { toast.error('Network error') }
    finally { setLoading(false) }
  }

  const missingChannel = (channel: 'email' | 'phone') => (contactMissing || []).includes(channel)

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-[#0E0E23]">Post New Job</h2>
        <Badge variant="outline" className="text-[10px] border-[#E4E7F0] text-[#7F839A]">Fill all required fields</Badge>
      </div>
      {contactMissing && (
        <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-700">Verify your contact details to post jobs</p>
          <p className="text-xs text-amber-600">Both the e-mail address and the phone number of the account must be confirmed with a one-time code before a job can be published.</p>
          <div className="space-y-2.5">
            <OtpVerificationCard channel="email" address={user?.email || ''} verified={!missingChannel('email')} onVerified={() => setContactMissing((prev) => (prev || []).filter((c) => c !== 'email'))} />
            <OtpVerificationCard channel="phone" address={user?.phone || ''} verified={!missingChannel('phone')} onVerified={() => setContactMissing((prev) => (prev || []).filter((c) => c !== 'phone'))} />
          </div>
          {(contactMissing.length === 0) && (
            <p className="text-xs font-semibold text-emerald-600">Contact details verified — you can post the job now.</p>
          )}
        </div>
      )}
      <Card className="border-[#E4E7F0]"><CardContent className="p-5 space-y-4">
        <div><Label className="text-[#0E0E23] font-medium">Title *</Label><Input placeholder="e.g., Senior React Developer" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)] focus:ring-[var(--theme-primary-ring)]" /></div>
        <div><Label className="text-[#0E0E23] font-medium">Description *</Label><Textarea placeholder="Describe the role..." value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={5} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)] focus:ring-[var(--theme-primary-ring)]" /></div>
        <div><Label className="text-[#0E0E23] font-medium">Requirements</Label><Textarea placeholder="Required skills and qualifications..." value={form.requirements} onChange={(e) => setForm({ ...form, requirements: e.target.value })} rows={3} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)] focus:ring-[var(--theme-primary-ring)]" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="text-[#0E0E23] font-medium">Min Salary (LPA)</Label><Input placeholder="12" value={form.salaryMin} onChange={(e) => setForm({ ...form, salaryMin: e.target.value })} className="mt-1 border-[#E4E7F0]" /></div>
          <div><Label className="text-[#0E0E23] font-medium">Max Salary (LPA)</Label><Input placeholder="20" value={form.salaryMax} onChange={(e) => setForm({ ...form, salaryMax: e.target.value })} className="mt-1 border-[#E4E7F0]" /></div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div><Label className="text-[#0E0E23] font-medium">Job Type</Label>
            <select value={form.jobType} onChange={(e) => setForm({ ...form, jobType: e.target.value })} className="mt-1 w-full border border-[#E4E7F0] rounded-md px-2 py-1.5 text-sm focus:border-[var(--theme-primary)] focus:ring-1 focus:ring-[var(--theme-primary-ring)]">
              <option value="full-time">Full Time</option><option value="part-time">Part Time</option><option value="contract">Contract</option><option value="remote">Remote</option>
            </select>
          </div>
          <div><Label className="text-[#0E0E23] font-medium">Min Exp (yrs)</Label><Input placeholder="3" value={form.experienceMin} onChange={(e) => setForm({ ...form, experienceMin: e.target.value })} className="mt-1 border-[#E4E7F0]" /></div>
          <div><Label className="text-[#0E0E23] font-medium">Max Exp (yrs)</Label><Input placeholder="7" value={form.experienceMax} onChange={(e) => setForm({ ...form, experienceMax: e.target.value })} className="mt-1 border-[#E4E7F0]" /></div>
        </div>
        <div><Label className="text-[#0E0E23] font-medium">Location</Label><Input placeholder="Bangalore, India" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="mt-1 border-[#E4E7F0]" /></div>
        <div><Label className="text-[#0E0E23] font-medium">Required Skills (comma-separated)</Label><Input placeholder="React, TypeScript, Node.js" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className="mt-1 border-[#E4E7F0]" /></div>
        <div><Label className="text-[#0E0E23] font-medium">Benefits</Label><Input placeholder="Health insurance, Stock options, Remote work" value={form.benefits} onChange={(e) => setForm({ ...form, benefits: e.target.value })} className="mt-1 border-[#E4E7F0]" /></div>
        <div className="flex items-center gap-2">
          <input type="checkbox" checked={form.isRemote} onChange={(e) => setForm({ ...form, isRemote: e.target.checked })} className="rounded border-[#E4E7F0] accent-[var(--theme-primary)]" />
          <Label className="text-[#0E0E23]">Remote Friendly</Label>
        </div>
        <Button className="w-full bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold rounded-lg h-10" onClick={handleSubmit} disabled={loading}>
          {loading ? 'Posting...' : 'Post Job'} <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </CardContent></Card>
    </div>
  )
}

function CorpApplications() {
  const { theme } = useTheme()
  const [applications, setApplications] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => { loadApplications() }, [])

  const loadApplications = async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/jobs?limit=50')
      if (res.ok) {
        const data = await res.json()
        const allApps = (data.jobs || []).flatMap((j: any) => j.applications || [])
        setApplications(allApps.slice(0, 20))
      }
    } catch {} finally { setLoading(false) }
  }

  const updateStatus = async (id: string, status: string) => {
    try {
      const res = await apiFetch('/api/applications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      })
      if (res.ok) {
        toast.success(`Status updated to ${String(status).replace(/_/g, ' ').toLowerCase()}`)
        loadApplications()
      } else {
        const data = await res.json().catch(() => null)
        toast.error(data?.error || 'Could not update the application status')
      }
    } catch { toast.error('Failed to update') }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-bold text-[#0E0E23]">Applications</h2>
      {loading ? (
        <div className="animate-pulse space-y-3">{Array.from({length:3}).map((_,i) => (
          <div key={i} className="bg-white rounded-xl p-4 border border-[#E4E7F0]"><div className="h-16 bg-[#EAEDF7] rounded"/></div>
        ))}</div>
      ) : applications.length === 0 ? (
        <div className="text-center py-16 text-[#7F839A]"><Users className="h-12 w-12 mx-auto mb-3 text-gray-300" /><p>No applications yet</p></div>
      ) : (
        <div className="space-y-3">
          {applications.map((app: any) => (
            <div key={app.id} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E7F0]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-semibold" style={{ background: theme.gradient }}>
                    {(app.user?.name || 'C').split(' ').map((n: string) => n[0]).join('')}
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-[#0E0E23]">{app.user?.name || 'Candidate'}</p>
                    <p className="text-[10px] text-[#7F839A]">AI Match: {app.aiMatchScore || 'N/A'}%</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px] h-5 border-[#E4E7F0] text-[#7F839A]">{app.status?.replace(/_/g, ' ')}</Badge>
                  <Button size="sm" variant="ghost" className="h-7 text-[var(--theme-primary)] hover:bg-[var(--theme-primary-light)]" onClick={() => updateStatus(app.id, 'SHORTLISTED')}>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-red-500 hover:bg-[#FEF2F2]" onClick={() => updateStatus(app.id, 'REJECTED')}>
                    <XCircle className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function CompanyProfile() {
  const { user } = useAuthStore()
  const { theme } = useTheme()
  const [profile, setProfile] = useState<any>({})

  useEffect(() => {
    if (user) {
      fetch(`/api/auth/me?userId=${user.id}`).then(r => r.json()).then(d => setProfile(d.corporateProfile || {}))
    }
  }, [user])

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h2 className="text-xl font-bold text-[#0E0E23]">Company Profile</h2>
      <Card className="border-[#E4E7F0]"><CardContent className="p-5 space-y-4">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-16 h-16 rounded-xl flex items-center justify-center text-white text-2xl font-bold" style={{ background: theme.gradient }}>
            {(profile.companyName || 'C')[0]}
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#0E0E23]">{profile.companyName || 'Company Name'}</h3>
            <p className="text-sm text-[#7F839A]">{profile.industry || 'Industry'} • {profile.companySize || 'Size'}</p>
          </div>
        </div>
        <Separator className="bg-[#EAEDF7]" />
        <div><Label className="text-[#0E0E23] font-medium">Company Name</Label><Input value={profile.companyName || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" onChange={(e) => setProfile({...profile, companyName: e.target.value})} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="text-[#0E0E23] font-medium">Industry</Label><Input value={profile.industry || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" onChange={(e) => setProfile({...profile, industry: e.target.value})} /></div>
          <div><Label className="text-[#0E0E23] font-medium">Company Size</Label><Input value={profile.companySize || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" onChange={(e) => setProfile({...profile, companySize: e.target.value})} /></div>
        </div>
        <div><Label className="text-[#0E0E23] font-medium">Website</Label><Input value={profile.website || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" /></div>
        <div><Label className="text-[#0E0E23] font-medium">Description</Label><Textarea value={profile.description || ''} rows={4} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" onChange={(e) => setProfile({...profile, description: e.target.value})} /></div>
        <div><Label className="text-[#0E0E23] font-medium">Location</Label><Input value={profile.location || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" /></div>
        <Button className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold rounded-lg h-10">Save Profile</Button>
      </CardContent></Card>
    </div>
  )
}

function FindCandidates() {
  const [candidates, setCandidates] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [skillFilter, setSkillFilter] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [expMin, setExpMin] = useState('')
  const [expMax, setExpMax] = useState('')
  const [selectedCandidate, setSelectedCandidate] = useState<string | null>(null)
  const [detailData, setDetailData] = useState<CandidateDetailData | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [resumeTarget, setResumeTarget] = useState<ResumeViewerTarget | null>(null)

  // Open the candidate's resume in the popup viewer (PDF inline, Word via mammoth).
  // Prefer a resume that actually has a stored file; builder-only resumes fall
  // back to a structured parsed-content preview.
  const openResume = async (c: any) => {
    const pickFileBacked = (list: any[] | undefined) =>
      (list || []).find((r) => r?.id && r.uploadSource === true) || null
    const asTarget = (r: any) => ({
      resumeId: r.id, fileName: r.fileName, fileType: r.fileType,
      title: r.title || `${c.name || 'Candidate'} — resume`,
    })
    try {
      const res = await apiFetch(`/api/candidates?id=${encodeURIComponent(c.id)}`)
      const data = await res.json().catch(() => null)
      const cand = data?.candidate
      if (!res.ok || !cand) {
        alert(data?.error || 'Could not open the resume. Please try again.')
        return
      }
      const fileBacked = pickFileBacked(cand.resumes)
      if (fileBacked) {
        setResumeTarget(asTarget(fileBacked))
        return
      }
      const latest = cand.resume
      if (latest?.id && (latest.uploadSource === true || latest.fileName)) {
        setResumeTarget(asTarget(latest))
        return
      }
      // No stored file anywhere — show the parsed content instead of an error.
      setResumeTarget({
        title: latest?.title || `${c.name || 'Candidate'} — resume`,
        parsed: {
          summary: latest?.summary || null,
          skills: latest?.skills || null,
          education: latest?.education || null,
          experience: latest?.experience || null,
          certifications: latest?.certifications || null,
        },
      })
    } catch {
      alert('Could not open the resume. Please try again.')
    }
  }

  const openCandidateDetail = async (id: string) => {
    setSelectedCandidate(id)
    setDetailData(null)
    setDetailError(null)
    setDetailLoading(true)
    try {
      const res = await apiFetch(`/api/candidates?id=${encodeURIComponent(id)}`)
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.candidate) throw new Error(data?.error || 'Could not load the candidate')
      const c = data.candidate
      setDetailData({
        ...c,
        resume: c.resume ? {
          ...c.resume,
          certifications: (c.resume.certifications as string[]) || [],
        } : null,
      })
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : 'Could not load the candidate')
    } finally {
      setDetailLoading(false)
    }
  }

  const fetchCandidates = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (searchTerm) params.set('search', searchTerm)
      if (skillFilter) params.set('skills', skillFilter)
      if (locationFilter) params.set('location', locationFilter)
      if (expMin) params.set('experienceMin', expMin)
      if (expMax) params.set('experienceMax', expMax)

      const res = await fetch(`/api/candidates?${params.toString()}`)
      if (res.ok) {
        const data = await res.json()
        setCandidates(data.candidates || [])
      }
    } catch (err) {
      console.error('Error fetching candidates:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchCandidates() }, [])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    fetchCandidates()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-[#0E0E23]">Find Candidates</h2>
        <Badge variant="outline" className="text-xs border-[var(--theme-primary)] text-[var(--theme-primary)]">{candidates.length} candidates</Badge>
      </div>

      {/* Search & Filters */}
      <form onSubmit={handleSearch} className="panel p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2">
            <Input placeholder="Search by name, role, company..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="h-9 text-sm" />
          </div>
          <Input placeholder="Skills (e.g. React, Python)" value={skillFilter} onChange={e => setSkillFilter(e.target.value)} className="h-9 text-sm" />
          <Input placeholder="Location (e.g. Bangalore)" value={locationFilter} onChange={e => setLocationFilter(e.target.value)} className="h-9 text-sm" />
          <div className="flex gap-2">
            <Input placeholder="Min Yrs" type="number" min="0" value={expMin} onChange={e => setExpMin(e.target.value)} className="h-9 text-sm w-1/2" />
            <Input placeholder="Max Yrs" type="number" min="0" value={expMax} onChange={e => setExpMax(e.target.value)} className="h-9 text-sm w-1/2" />
          </div>
        </div>
        <div className="flex justify-end mt-3">
          <Button type="submit" size="sm" className="text-white bg-[var(--theme-primary)] hover:opacity-90" disabled={loading}>
            <Search className="h-4 w-4 mr-1" /> {loading ? 'Searching...' : 'Search'}
          </Button>
        </div>
      </form>

      {/* Results */}
      {loading ? (
        <div className="text-center py-12 text-[#7F839A]">Loading candidates...</div>
      ) : candidates.length === 0 ? (
        <div className="text-center py-12">
          <Users className="h-12 w-12 mx-auto text-[#D0D5DD] mb-3" />
          <p className="text-[#7F839A]">No candidates found. Try adjusting your filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {candidates.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-[#E4E7F0] p-4 hover:shadow-md transition-shadow cursor-pointer" onClick={() => openCandidateDetail(c.id)}>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[var(--theme-primary-light)] flex items-center justify-center text-[var(--theme-primary)] font-semibold text-sm">
                    {c.name?.charAt(0)?.toUpperCase() || '?'}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#0E0E23]">{c.name}</p>
                    <p className="text-xs text-[#7F839A]">{c.headline || c.currentRole || 'Job Seeker'}</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-[10px] border-[#4d7cff] text-[#4d7cff] h-5">{c.experienceYears || 0} yrs</Badge>
              </div>
              {c.currentCompany && <p className="text-xs text-[#7F839A] mt-2"><Building2 className="h-3 w-3 inline mr-1" />{c.currentCompany}</p>}
              {c.skills && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {c.skills.split(',').slice(0, 6).map((s: string, i: number) => (
                    <Badge key={i} variant="outline" className="text-[10px] h-5 bg-[#EAEDF7] border-0 text-[#7F839A]">{s.trim()}</Badge>
                  ))}
                  {c.skills.split(',').length > 6 && <Badge variant="outline" className="text-[10px] h-5 bg-[#EAEDF7] border-0 text-[#7F839A]">+{c.skills.split(',').length - 6}</Badge>}
                </div>
              )}
              <div className="flex items-center gap-3 mt-2 text-xs text-[#7F839A]">
                {c.location && <span><MapPin className="h-3 w-3 inline mr-0.5" />{c.location}</span>}
                {c.education && <span><GraduationCap className="h-3 w-3 inline mr-0.5" />{c.education.split('-')[0].trim()}</span>}
              </div>
              <div className="flex items-center gap-2 mt-3 pt-3 border-t border-[#EAEDF7]">
                <button
                  onClick={(e) => { e.stopPropagation(); openCandidateDetail(c.id) }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 h-8 rounded-lg bg-[#EEF2FF] text-[#4d7cff] text-xs font-semibold hover:bg-[#DFE6FA] transition-colors">
                  <Eye className="h-3.5 w-3.5" /> View Profile
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); openResume(c) }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 h-8 rounded-lg border border-[#E4E7F0] text-[#0E0E23] text-xs font-semibold hover:bg-[#F6F9FB] transition-colors">
                  <FileText className="h-3.5 w-3.5" /> Resume
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Candidate Detail Dialog — shared profile layout (identity card, basic
          information, Experience / Education / Certification tabs). */}
      <Dialog open={!!selectedCandidate} onOpenChange={() => setSelectedCandidate(null)}>
        <DialogContent className="max-w-3xl p-0">
          <DialogHeader className="border-b px-6 pb-3 pt-4" style={{ borderColor: '#E4E7F0' }}>
            <div className="flex items-center justify-between pr-6">
              <DialogTitle className="truncate text-base font-semibold" style={{ color: '#0E0E23' }}>Candidate Profile</DialogTitle>
              <button onClick={() => setSelectedCandidate(null)} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 hover:bg-[#EAEDF7]" style={{ color: '#7F839A' }}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-y-auto px-6 py-4">
            {detailLoading && (
              <div className="flex items-center justify-center gap-2 py-14 text-sm" style={{ color: '#7F839A' }}>
                <Loader2 className="h-5 w-5 animate-spin" /> Loading the candidate…
              </div>
            )}
            {!detailLoading && detailError && (
              <p className="py-10 text-center text-sm text-[#B42318]">{detailError}</p>
            )}
            {!detailLoading && !detailError && detailData && <CandidateDetailContent candidate={detailData} />}
          </div>
        </DialogContent>
      </Dialog>

      {/* Resume popup — PDF inline, Word converted in the browser */}
      <CandidateResumeViewer target={resumeTarget} onClose={() => setResumeTarget(null)} />
    </div>
  )
}

function CorpAnalytics({ stats, jobs }: { stats: any; jobs: any[] }) {
  const statCards = [
    { label: 'Total Jobs', value: stats.totalJobs, icon: Briefcase, color: '#4d7cff', bg: '#EFF6FF' },
    { label: 'Active Jobs', value: stats.activeJobs, icon: Target, color: '#4d7cff', bg: '#eff2fb' },
    { label: 'Applications', value: stats.totalApplications, icon: FileCheck, color: '#F59E0B', bg: '#FFFBEB' },
    { label: 'Shortlisted', value: stats.shortlisted, icon: Users, color: '#fdba64', bg: '#F5F3FF' },
  ]

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-[#0E0E23]">Analytics</h2>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map(s => (
          <div key={s.label} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E7F0]">
            <div className="flex items-center justify-between">
              <div><p className="text-[10px] uppercase tracking-wider text-[#7F839A] font-medium">{s.label}</p><p className="text-2xl font-bold text-[#0E0E23] mt-1">{s.value}</p></div>
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: s.bg }}>
                <s.icon className="h-5 w-5" style={{ color: s.color }} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="panel p-5">
        <h3 className="text-base font-semibold text-[#0E0E23] mb-4">Job Performance</h3>
        {jobs.length === 0 ? <p className="text-sm text-[#7F839A]">No data available</p> : (
          <div className="space-y-3">
            {jobs.map((job, idx) => (
              <div key={job.id} className={`flex items-center justify-between py-3 ${idx < jobs.length - 1 ? 'border-b border-[#EAEDF7]' : ''}`}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-[var(--theme-primary-light)] flex items-center justify-center"><Briefcase className="h-4 w-4 text-[var(--theme-primary)]" /></div>
                  <span className="text-sm font-medium text-[#0E0E23]">{job.title}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#7F839A]">{job.applications?.length || 0} applications</span>
                  <Badge variant="outline" className={`text-[10px] h-5 px-2 border-0 ${job.status === 'ACTIVE' ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary)]' : 'bg-[#EAEDF7] text-[#7F839A]'}`}>{job.status}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
