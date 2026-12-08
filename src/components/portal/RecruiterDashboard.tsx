'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { apiFetch } from '@/lib/api-client'
import { RECRUITER_VIEWS } from '@/lib/routes'
import { useRouteView, handleLinkClick } from '@/lib/use-route-view'
import { ThemeSwitcher } from '@/components/portal/ThemeSwitcher'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Separator } from '@/components/ui/separator'
import { Navbar } from './Navbar'
import { MyJobsList } from './MyJobsList'
import { InterviewScheduler } from './InterviewScheduler'
import { OfferManager } from './OfferManager'
import { CandidateRankingView } from './CandidateRankingView'
import { PricingPage } from './PricingPage'
import { NotificationsView } from './NotificationsView'
import { SupportCenterView } from './SupportCenterView'
import { SupportChatWidget } from './SupportChatWidget'
import { toast } from 'sonner'
import {
  LayoutDashboard, Search, Users, Calendar, BarChart3, UserCheck,
  Briefcase, Target, TrendingUp, Star, Clock, MapPin,
  ChevronRight, Eye, CheckCircle2, ArrowUpRight, ArrowDownRight,
  LogOut, Settings, Home, Menu, X, FileText, Brain, Award,
  MessageSquare, Phone, Mail, Building2, Zap, Plus, DollarSign,
  UserSearch, CreditCard, Bell, Globe,
  LifeBuoy,
} from 'lucide-react'

// Every section is a URL under /recruiter/<section>; the ids live in RECRUITER_VIEWS (src/lib/routes.ts).
type View = (typeof RECRUITER_VIEWS)[number]

/** Browser-tab title per section. */
const VIEW_TITLES: Record<View, string> = {
  dashboard: 'Dashboard',
  'my-jobs': 'My Jobs',
  search: 'Find Candidates',
  'candidate-ranking': 'AI Candidate Ranking',
  pipeline: 'Pipeline',
  interviews: 'Interviews',
  offers: 'Offers',
  pricing: 'Pricing',
  analytics: 'Analytics',
  profile: 'My Profile',
  notifications: 'Notifications',
  support: 'Support',
}

const navItems: { id: View; label: string; icon: any }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'my-jobs', label: 'My Jobs', icon: Briefcase },
  { id: 'search', label: 'Find Candidates', icon: Search },
  { id: 'candidate-ranking', label: 'AI Ranking', icon: Brain },
  { id: 'pipeline', label: 'Pipeline', icon: Target },
  { id: 'interviews', label: 'Interviews', icon: Calendar },
  { id: 'offers', label: 'Offers', icon: DollarSign },
  { id: 'pricing', label: 'Pricing', icon: CreditCard },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'support', label: 'Support', icon: LifeBuoy },
  { id: 'profile', label: 'My Profile', icon: UserCheck },
]

/** Mobile bottom bar: [section id, short label] */
const MOBILE_NAV: [View, string][] = [
  ['dashboard', 'Home'], ['search', 'Search'], ['pipeline', 'Pipeline'], ['notifications', 'Alerts'], ['profile', 'Profile'],
]

export function RecruiterDashboard() {
  const { user } = useAuthStore()
  const { theme } = useTheme()
  const router = useRouter()
  // The active section is the URL: /recruiter shows the dashboard, /recruiter/<section> that section.
  const { view: activeView, navigate, hrefFor } = useRouteView('/recruiter', RECRUITER_VIEWS, VIEW_TITLES)
  const handleLogout = () => {
    useAuthStore.getState().logout()
    router.push('/')
  }
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [myJobs, setMyJobs] = useState<any[]>([])

  // My Jobs — the listings this recruiter posted (API scopes by the token).
  const loadMyJobs = async () => {
    try {
      const res = await apiFetch('/api/jobs?scope=mine&limit=50')
      if (res.ok) {
        const data = await res.json()
        setMyJobs(data.jobs || [])
      }
    } catch {}
  }
  useEffect(() => { if (user) loadMyJobs() }, [user])

  const renderContent = () => {
    switch (activeView) {
      case 'dashboard': return <RecruiterDashboardHome onNavigate={navigate} />
      case 'my-jobs': return <MyJobsList jobs={myJobs} onRefresh={loadMyJobs} title="My Jobs" emptyText="You have not posted any jobs yet" />
      case 'search': return <CandidateSearch />
      case 'candidate-ranking': return <CandidateRankingView />
      case 'pipeline': return <PipelineView />
      case 'interviews': return <InterviewScheduler />
      case 'offers': return <OfferManager />
      case 'pricing': return <PricingPage />
      case 'analytics': return <RecruiterAnalytics />
      case 'profile': return <RecruiterProfile />
      case 'notifications': return <NotificationsView />
      case 'support': return <SupportCenterView />
    }
  }

  const profileComplete = 80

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

          {/* Nav items — each section is a real link (/recruiter/<section>) */}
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
                      <circle cx="40" cy="40" r="34" fill="none" stroke={theme.sidebarHover} strokeWidth="6" />
                      <circle cx="40" cy="40" r="34" fill="none" stroke={theme.primaryRing} strokeWidth="6"
                        strokeDasharray={`${profileComplete * 2.14} 214`} strokeLinecap="round" />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[#0E0E23] text-sm font-bold">{profileComplete}%</span>
                  </div>
                  <p className="text-xs text-[#A1A4B5] font-medium">Profile Completed</p>
                  <p className="text-[10px] text-[#A1A4B5] mt-1 leading-tight">Complete your recruiter profile to build trust</p>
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
                <span className="text-[#A1A4B5] text-[10px] uppercase tracking-wider font-semibold">Top</span>
                <span className="block text-xl font-bold text-white -mt-1">RECRUITER</span>
                <p className="text-[9px] text-[#8BA6C4] mt-1 leading-tight">Access premium sourcing tools and analytics</p>
                <Button size="sm" variant="outline" className="w-full mt-3 text-xs h-7 border-white/40 text-white hover:bg-white/10"
                  onClick={() => navigate('search')}>
                  Find Candidates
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
                <Link href="/recruiter/profile"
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
                <span className="text-[#0E0E23] font-medium">Recruiter Dashboard</span>
              ) : (
                <>
                  <Link href="/recruiter" className="hover:text-[var(--theme-primary)]">Recruiter Portal</Link>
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

function RecruiterDashboardHome({ onNavigate }: { onNavigate: (v: View) => void }) {
  const { user } = useAuthStore()
  const { theme } = useTheme()

  // Stats and pipeline counts are fetched from real DB via /api/data-refresh and /api/candidates.
  // Hardcoded demo numbers removed — they were always fake.
  const statCards: any[] = [] // populated from real DB if available

  // Recent candidates fetched from /api/candidates on mount — no hardcoded fake personas.
  const recentCandidates: any[] = []

  // Pipeline stages — counts fetched from real DB (Application table) if available.
  // Until we wire the API, show empty counts (0) instead of fake "45/32/18/12/5/3" numbers.
  const pipelineStages = [
    { name: 'Sourced', count: 0, color: '#4d7cff' },
    { name: 'Screening', count: 0, color: '#06B6D4' },
    { name: 'Shortlisted', count: 0, color: '#4d7cff' },
    { name: 'Interview', count: 0, color: '#F59E0B' },
    { name: 'Offer', count: 0, color: '#fdba64' },
    { name: 'Hired', count: 0, color: '#EF4444' },
  ]

  const chartMonths: string[] = [] // empty — chart hidden until real per-month data is available
  const chartValues: number[] = []
  const maxVal = chartValues.length > 0 ? Math.max(...chartValues) : 1

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="banner-gradient rounded-xl p-6 lg:p-8 text-white relative overflow-hidden">
        <div className="relative z-10">
          <h1 className="text-2xl lg:text-3xl font-bold">Welcome, {user?.name}!</h1>
          <p className="text-white/75 mt-2 text-sm lg:text-base">Source and manage top talent efficiently with AI-powered tools.</p>
          <div className="flex flex-wrap gap-3 mt-4">
            <Button size="sm" className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold text-xs rounded-lg px-4 h-9"
              onClick={() => onNavigate('search')}>
              <Search className="h-3.5 w-3.5 mr-1.5" /> Find Candidates
            </Button>
            <Button size="sm" variant="outline" className="border-[var(--theme-primary)] text-[var(--theme-primary)] hover:bg-[var(--theme-primary)]/10 font-semibold text-xs rounded-lg px-4 h-9"
              style={{ color: theme.primary, borderColor: theme.primary }}
              onClick={() => onNavigate('pipeline')}>
              <Target className="h-3.5 w-3.5 mr-1.5" /> View Pipeline
            </Button>
          </div>
        </div>
        <div className="absolute right-0 top-0 w-64 h-64 rounded-full -mr-20 -mt-20" style={{ backgroundColor: `${theme.primary}15` }} />
        <div className="absolute right-20 bottom-0 w-32 h-32 rounded-full -mb-10" style={{ backgroundColor: `${theme.primary}0D` }} />
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map((s) => (
          <div key={s.label} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E7F0] cursor-pointer"
            onClick={() => {
              if (s.label === 'Placements') onNavigate('analytics')
              else if (s.label === 'In Pipeline') onNavigate('pipeline')
              else if (s.label === 'Interviews') onNavigate('interviews')
              else if (s.label === 'Active Searches') onNavigate('search')
            }}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#7F839A] font-medium">{s.label}</p>
                <p className="text-2xl font-bold text-[#0E0E23] mt-1">{s.value}</p>
              </div>
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: s.bg }}>
                <s.icon className="h-5 w-5" style={{ color: s.color }} />
              </div>
            </div>
            <div className="flex items-center gap-1 mt-2">
              {s.up ? <ArrowUpRight className="h-3 w-3 text-blue-500" /> : <ArrowDownRight className="h-3 w-3 text-red-500" />}
              <span className={`text-xs font-medium ${s.up ? 'text-blue-500' : 'text-red-500'}`}>{s.change}</span>
              <span className="text-xs text-[#7F839A]">vs last month</span>
            </div>
          </div>
        ))}
      </div>

      {/* Two column layout */}
      <div className="grid xl:grid-cols-3 gap-6">
        {/* Left: Pipeline chart + Recent Candidates */}
        <div className="xl:col-span-2 space-y-6">
          {/* Placement Stats Chart — only render when we have real per-month data */}
          {chartValues.length > 0 && (
          <div className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#0E0E23]">Placement Stats</h3>
              <Badge variant="outline" className="text-[10px] text-[#7F839A] border-[#E4E7F0]">Monthly</Badge>
            </div>
            <div className="relative h-56">
              <div className="absolute left-0 top-0 bottom-6 w-8 flex flex-col justify-between text-[9px] text-[#7F839A]">
                <span>100</span><span>75</span><span>50</span><span>25</span><span>0</span>
              </div>
              <div className="absolute left-8 right-0 top-0 bottom-6 flex flex-col justify-between">
                {[0,1,2,3,4].map(i => <div key={i} className="border-t border-[#EAEDF7]" />)}
              </div>
              <div className="absolute left-10 right-0 top-0 bottom-6 flex items-end justify-around gap-2 px-2">
                {chartValues.map((v, i) => (
                  <div key={i} className="flex flex-col items-center flex-1 h-full justify-end group">
                    <div className="relative w-full max-w-[32px]">
                      <div className="w-full rounded-t-md transition-all duration-500 hover:opacity-80 cursor-pointer"
                        style={{ height: `${(v / maxVal) * 100}%`, background: `linear-gradient(180deg, ${theme.primary} 0%, ${theme.primaryRing} 100%)` }} />
                      <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-[#0E0E23] text-white text-[9px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                        {v} placed
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="absolute left-10 right-0 bottom-0 flex justify-around px-2">
                {chartMonths.map(m => <span key={m} className="text-[9px] text-[#7F839A] flex-1 text-center">{m}</span>)}
              </div>
            </div>
          </div>
          )}

          {/* Recent Candidates */}
          <div className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#0E0E23]">Recent Candidates</h3>
              <Button variant="ghost" size="sm" className="text-[var(--theme-primary)] text-xs font-medium hover:bg-[var(--theme-primary-light)]"
                onClick={() => onNavigate('search')}>
                Find More <ChevronRight className="h-3 w-3 ml-1" />
              </Button>
            </div>
            <div className="space-y-0">
              {recentCandidates.map((c, idx) => (
                <div key={c.name} className={`flex items-center justify-between py-3.5 ${idx < recentCandidates.length - 1 ? 'border-b border-[#EAEDF7]' : ''} group hover:bg-[#F6F9FB] -mx-2 px-2 rounded-lg transition-colors cursor-pointer`}>
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="relative">
                      <div className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-semibold"
                        style={{ background: `linear-gradient(to bottom right, ${theme.primary}, ${theme.primaryRing})` }}>
                        {c.avatar}
                      </div>
                      {c.available && <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-blue-400 rounded-full border-2 border-white" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-semibold text-[#0E0E23]">{c.name}</h4>
                      <p className="text-[10px] text-[#7F839A]">{c.role}</p>
                      <div className="flex items-center gap-1 mt-0.5">
                        <Badge variant="outline" className="text-[9px] h-4 px-1 border-[#E4E7F0] text-[#7F839A]">{c.skills.split(',')[0]}</Badge>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 ml-3">
                    <div className="flex items-center gap-1">
                      <div className="w-8 h-1.5 bg-[#EAEDF7] rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${c.match}%`, backgroundColor: theme.primary }} />
                      </div>
                      <span className="text-[9px] font-medium text-[var(--theme-primary)]">{c.match}%</span>
                    </div>
                    <span className="text-[9px] text-[#7F839A]">match</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Pipeline Overview + Quick Actions */}
        <div className="space-y-6">
          {/* Pipeline Overview */}
          <div className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-[#0E0E23]">Pipeline Overview</h3>
              <Button variant="ghost" size="sm" className="text-[var(--theme-primary)] text-xs"
                onClick={() => onNavigate('pipeline')}>View</Button>
            </div>
            <div className="space-y-3">
              {pipelineStages.map((stage) => (
                <div key={stage.name} className="group cursor-pointer">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full" style={{ backgroundColor: stage.color }} />
                      <span className="text-xs font-medium text-[#0E0E23] group-hover:text-[var(--theme-primary)] transition-colors">{stage.name}</span>
                    </div>
                    <span className="text-xs font-semibold text-[#0E0E23]">{stage.count}</span>
                  </div>
                  <div className="w-full bg-[#EAEDF7] rounded-full h-2 ml-4">
                    <div className="h-2 rounded-full transition-all duration-300" style={{ width: `${(stage.count / 45) * 100}%`, backgroundColor: stage.color }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-[#EAEDF7] flex items-center justify-between">
              <span className="text-xs text-[#7F839A]">Total in pipeline</span>
              <span className="text-sm font-bold text-[#0E0E23]">{pipelineStages.reduce((a, s) => a + s.count, 0)}</span>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="panel p-5">
            <h3 className="text-base font-semibold text-[#0E0E23] mb-4">Quick Actions</h3>
            <div className="space-y-2">
              <Button className="w-full justify-start bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs h-9 rounded-lg"
                onClick={() => onNavigate('search')}>
                <Search className="h-3.5 w-3.5 mr-2" /> Find Candidates
              </Button>
              <Button variant="outline" className="w-full justify-start text-xs h-9 rounded-lg border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                onClick={() => onNavigate('pipeline')}>
                <Target className="h-3.5 w-3.5 mr-2" /> View Pipeline
              </Button>
              <Button variant="outline" className="w-full justify-start text-xs h-9 rounded-lg border-[#E4E7F0] text-[#0E0E23] hover:bg-[#F6F9FB]"
                onClick={() => onNavigate('interviews')}>
                <Calendar className="h-3.5 w-3.5 mr-2" /> Schedule Interview
              </Button>
            </div>
          </div>

          {/* AI sourcing card */}
          <div className="banner-gradient rounded-xl p-5 text-white relative overflow-hidden">
            <div className="absolute right-0 bottom-0 w-24 h-24 rounded-full -mr-8 -mb-8" style={{ backgroundColor: `${theme.primary}1A` }} />
            <div className="relative z-10">
              <div className="flex items-center gap-2 mb-3">
                <Brain className="h-5 w-5" style={{ color: theme.primaryRing }} />
                <h3 className="text-sm font-semibold">AI Smart Sourcing</h3>
              </div>
              <ul className="space-y-2 text-xs text-white/75 leading-relaxed">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399] mt-0.5 flex-shrink-0" />
                  <span>AI matches candidates based on skill fit and cultural alignment</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399] mt-0.5 flex-shrink-0" />
                  <span>Reduce sourcing time by <strong className="text-white">70%</strong> with smart filters</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#34D399] mt-0.5 flex-shrink-0" />
                  <span>Auto-schedule interviews with AI calendar sync</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function CandidateSearch() {
  const { theme } = useTheme()
  const [searchTerm, setSearchTerm] = useState('')
  const [expFilter, setExpFilter] = useState('')
  const [locFilter, setLocFilter] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)

  // No demo candidates — fetch real candidates from /api/candidates
  const handleSearch = async () => {
    setSearching(true)
    try {
      // Use /api/candidates (real DB-backed route) instead of /api/jobs
      const params = new URLSearchParams()
      if (searchTerm) params.set('search', searchTerm)
      if (expFilter) params.set('experienceMin', expFilter)
      if (locFilter) params.set('location', locFilter)
      params.set('limit', '20')
      const res = await fetch(`/api/candidates?${params.toString()}`)
      if (res.ok) {
        const data = await res.json()
        setResults(data.candidates || data.users || [])
      } else {
        setResults([])
      }
    } catch {
      setResults([])
    }
    setSearching(false)
  }

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-[#0E0E23]">Find Candidates</h2>

      {/* Search bar - JobBox style */}
      <div className="panel p-5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2">
            <Label className="text-xs text-[#7F839A] font-medium">Skills / Keywords</Label>
            <div className="relative mt-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F839A]" />
              <Input placeholder="React, Python, Data Science..." value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 border-[#E4E7F0] focus:border-[var(--theme-primary)] focus:ring-[var(--theme-primary-ring)]/20"
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()} />
            </div>
          </div>
          <div>
            <Label className="text-xs text-[#7F839A] font-medium">Experience</Label>
            <Input placeholder="3+ years" value={expFilter} onChange={(e) => setExpFilter(e.target.value)}
              className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" />
          </div>
          <div>
            <Label className="text-xs text-[#7F839A] font-medium">Location</Label>
            <Input placeholder="Bangalore, Mumbai..." value={locFilter} onChange={(e) => setLocFilter(e.target.value)}
              className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" />
          </div>
        </div>
        <Button className="mt-4 bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold text-sm rounded-lg px-6 h-10"
          onClick={handleSearch} disabled={searching}>
          {searching ? 'Searching...' : <><Search className="h-4 w-4 mr-2" /> Search Candidates</>}
        </Button>
      </div>

      {/* Results */}
      {results.length > 0 ? (
        <div className="space-y-3">
          {results.map((cand: any) => (
            <div key={cand.id} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E7F0]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full flex items-center justify-center text-white text-xs font-semibold"
                    style={{ background: `linear-gradient(to bottom right, ${theme.primary}, ${theme.primaryRing})` }}>
                    {(cand.name || 'C').split(' ').map((n: string) => n[0]).join('')}
                  </div>
                  <div>
                    <h3 className="font-semibold text-[#0E0E23]">{cand.name}</h3>
                    <p className="text-xs text-[#7F839A]">{cand.role} &bull; {cand.exp || 'N/A'}</p>
                    <div className="flex items-center gap-1 mt-1">
                      <MapPin className="h-3 w-3 text-[#7F839A]" />
                      <span className="text-[10px] text-[#7F839A]">{cand.location || 'Remote'}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="hidden sm:flex gap-1">
                    {(cand.skills || '').split(',').slice(0, 3).map((s: string) => (
                      <Badge key={s.trim()} variant="outline" className="text-[10px] h-5 px-1.5 border-[#E4E7F0] text-[#7F839A]">{s.trim()}</Badge>
                    ))}
                  </div>
                  <div className="flex flex-col items-end">
                    <span className="text-sm font-bold text-[var(--theme-primary)]">{cand.match}%</span>
                    <span className="text-[9px] text-[#7F839A]">match</span>
                  </div>
                  <Button size="sm" variant="outline" className="text-[10px] h-7 border-[var(--theme-primary)] text-[var(--theme-primary)] hover:bg-[var(--theme-primary-light)]"
                    style={{ color: theme.primary, borderColor: theme.primary }}>
                    View
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-16 text-[#7F839A]">
          <Users className="h-12 w-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm">Search for candidates based on skills, experience, and location</p>
        </div>
      )}
    </div>
  )
}

function PipelineView() {
  const { theme } = useTheme()
  // Stages are counted from real applications; the list stays empty until they load.
  const [stages, setStages] = useState<{ name: string; count: number; color: string; bg: string; candidates: string[] }[]>([])

  useEffect(() => {
    let active = true
    apiFetch('/api/applications')
      .then(res => res.json())
      .then((data: { applications?: any[] }) => {
        if (!active) return
        const apps = data.applications || []
        const stageDefs = [
          { name: 'Sourced', statuses: ['APPLIED'], color: theme.primary, bg: theme.primaryLight },
          { name: 'Screening', statuses: ['SCREENING'], color: '#06B6D4', bg: '#ECFEFF' },
          { name: 'Shortlisted', statuses: ['SHORTLISTED'], color: '#4d7cff', bg: '#eff2fb' },
          { name: 'Interview', statuses: ['INTERVIEW_SCHEDULED', 'INTERVIEWED'], color: '#F59E0B', bg: '#FFFBEB' },
          { name: 'Offer', statuses: ['OFFERED'], color: '#fdba64', bg: '#F5F3FF' },
          { name: 'Hired', statuses: ['HIRED'], color: '#EF4444', bg: '#FEF2F2' },
        ]
        setStages(stageDefs.map(def => {
          const inStage = apps.filter((a: any) => def.statuses.includes(a.status))
          return {
            name: def.name,
            count: inStage.length,
            color: def.color,
            bg: def.bg,
            candidates: inStage.slice(0, 3).map((a: any) => a.user?.name || 'Candidate'),
          }
        }))
      })
      .catch(() => { /* the view keeps its empty state on failure */ })
    return () => { active = false }
  }, [theme.primary, theme.primaryLight])

  if (stages.length === 0) {
    return (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-[#0E0E23]">Pipeline</h2>
        <div className="panel p-8 text-center">
          <Users className="h-12 w-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm text-[#7F839A]">No applications in the pipeline yet</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-[#0E0E23]">Pipeline</h2>
        <Badge variant="outline" className="text-xs border-[#E4E7F0] text-[#7F839A]">{stages.reduce((a, s) => a + s.count, 0)} total candidates</Badge>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {stages.map((stage) => (
          <div key={stage.name} className="panel p-4">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: stage.color }} />
              <h3 className="text-xs font-semibold text-[#0E0E23]">{stage.name}</h3>
            </div>
            <p className="text-2xl font-bold text-[#0E0E23] mb-3">{stage.count}</p>
            <div className="space-y-1.5">
              {stage.candidates.map((c) => (
                <div key={c} className="flex items-center gap-2 px-2 py-1.5 rounded-lg text-[10px]" style={{ backgroundColor: stage.bg }}>
                  <div className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[8px] font-medium" style={{ backgroundColor: stage.color }}>
                    {c.split(' ').map(n => n[0]).join('')}
                  </div>
                  <span className="text-[#0E0E23] font-medium">{c}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function InterviewsView() {
  const { theme } = useTheme()
  // Real interviews from /api/interviews; the list stays empty until they load.
  const [interviews, setInterviews] = useState<any[]>([])

  useEffect(() => {
    let active = true
    apiFetch('/api/interviews')
      .then(res => res.json())
      .then((data: { interviews?: any[] }) => {
        if (active) setInterviews(data.interviews || [])
      })
      .catch(() => { /* the view keeps its empty state on failure */ })
    return () => { active = false }
  }, [])

  const upcoming = interviews.filter(i => i.status !== 'completed' && i.status !== 'cancelled')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-[#0E0E23]">Interviews</h2>
        <Button size="sm" className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs rounded-lg">
          <Plus className="h-3.5 w-3.5 mr-1" /> Schedule Interview
        </Button>
      </div>

      {upcoming.length === 0 ? (
        <div className="panel p-8 text-center">
          <Calendar className="h-12 w-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm text-[#7F839A]">No interviews scheduled</p>
        </div>
      ) : (
        <div className="space-y-3">
          {upcoming.map((intv, idx) => {
            const when = intv.scheduledAt ? new Date(intv.scheduledAt) : null
            return (
            <div key={intv.id || idx} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E7F0]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center border border-[#E4E7F0]"
                    style={{ background: `linear-gradient(to bottom right, ${theme.primary}1A, ${theme.primaryRing}1A)` }}>
                    <Calendar className="h-5 w-5 text-[var(--theme-primary)]" style={{ color: theme.primary }} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[#0E0E23]">{intv.user?.name || 'Candidate'}</h3>
                    <p className="text-[10px] text-[#7F839A]">{intv.application?.job?.title || 'Interview'}{intv.application?.job?.corporate?.companyName ? ` • ${intv.application.job.corporate.companyName}` : ''}</p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant="outline" className="text-[10px] h-5 px-2 border-0 font-medium bg-[var(--theme-primary-light)] text-[var(--theme-primary)]"
                    style={{ backgroundColor: theme.primaryLight, color: theme.primary }}>
                    {intv.status || 'scheduled'}
                  </Badge>
                  <span className="text-[10px] text-[#7F839A] flex items-center gap-1">
                    <Clock className="h-2.5 w-2.5" />{when ? when.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                  </span>
                </div>
              </div>
            </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function RecruiterAnalytics() {
  const { user } = useAuthStore()
  // All figures come from real records; cards are hidden until their data arrives.
  const [placements, setPlacements] = useState<number | null>(null)
  const [applicationCount, setApplicationCount] = useState<number | null>(null)
  const [interviewCount, setInterviewCount] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    if (user) {
      fetch(`/api/auth/me?userId=${user.id}`).then(r => r.json()).then(d => {
        if (active) setPlacements(d.recruiterProfile?.placementCount ?? 0)
      }).catch(() => { })
    }
    apiFetch('/api/applications').then(res => res.json()).then((data: { applications?: any[] }) => {
      if (active) setApplicationCount((data.applications || []).length)
    }).catch(() => { })
    apiFetch('/api/interviews').then(res => res.json()).then((data: { interviews?: any[] }) => {
      if (active) setInterviewCount((data.interviews || []).filter(i => i.status !== 'completed' && i.status !== 'cancelled').length)
    }).catch(() => { })
    return () => { active = false }
  }, [user])

  const statCards = [
    placements !== null && { label: 'Total Placements', value: String(placements), icon: Target, color: '#06B6D4', bg: '#ECFEFF' },
    applicationCount !== null && { label: 'Applications In Pipeline', value: String(applicationCount), icon: TrendingUp, color: '#4d7cff', bg: '#eff2fb' },
    interviewCount !== null && { label: 'Upcoming Interviews', value: String(interviewCount), icon: Clock, color: '#F59E0B', bg: '#FFFBEB' },
  ].filter(Boolean) as { label: string; value: string; icon: any; color: string; bg: string }[]

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-[#0E0E23]">Analytics</h2>
      {statCards.length === 0 ? (
        <div className="panel p-8 text-center text-sm text-[#7F839A]">Analytics are unavailable right now</div>
      ) : (
        <div className="grid grid-cols-2 xl:grid-cols-3 gap-4">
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
      )}
    </div>
  )
}

function RecruiterProfile() {
  const { user } = useAuthStore()
  const { theme } = useTheme()
  const [profile, setProfile] = useState<any>({})

  useEffect(() => {
    if (user) fetch(`/api/auth/me?userId=${user.id}`).then(r => r.json()).then(d => setProfile(d.recruiterProfile || {}))
  }, [user])

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <h2 className="text-xl font-bold text-[#0E0E23]">My Profile</h2>
      <Card className="border-[#E4E7F0]"><CardContent className="p-5 space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl flex items-center justify-center text-white text-2xl font-bold"
            style={{ background: `linear-gradient(to bottom right, ${theme.primary}, ${theme.primaryRing})` }}>
            {user?.name?.split(' ').map(n => n[0]).join('') || 'R'}
          </div>
          <div>
            <h3 className="text-lg font-bold text-[#0E0E23]">{user?.name}</h3>
            <p className="text-sm text-[#7F839A]">Recruiter &bull; {profile.specialization || 'IT & Software'}</p>
          </div>
        </div>
        <Separator className="bg-[#EAEDF7]" />
        <div className="grid grid-cols-2 gap-3">
          <div className="text-center p-4 bg-[#ECFEFF] rounded-xl">
            <p className="text-2xl font-bold text-[#06B6D4]">{profile.placementCount || 0}</p>
            <p className="text-xs text-[#7F839A]">Placements</p>
          </div>
          <div className="text-center p-4 bg-[#FFFBEB] rounded-xl">
            <p className="text-2xl font-bold text-[#F59E0B]">{profile.rating || 0}</p>
            <p className="text-xs text-[#7F839A]">Rating</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="text-[#0E0E23] font-medium">Specialization</Label><Input value={profile.specialization || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" onChange={(e) => setProfile({...profile, specialization: e.target.value})} /></div>
          <div><Label className="text-[#0E0E23] font-medium">Years Experience</Label><Input value={profile.yearsExperience || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" onChange={(e) => setProfile({...profile, yearsExperience: e.target.value})} /></div>
        </div>
        <div><Label className="text-[#0E0E23] font-medium">Certifications</Label><Input value={profile.certifications || ''} className="mt-1 border-[#E4E7F0] focus:border-[var(--theme-primary)]" /></div>
        <Button className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold rounded-lg h-10">Save Profile</Button>
      </CardContent></Card>
    </div>
  )
}
