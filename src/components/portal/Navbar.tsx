'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { getRoleLabel, notificationsPath, portalPath, settingsPath } from '@/lib/routes'
import { NotificationCenter } from './NotificationCenter'
import { ThreeBoxesLogo } from './LandingPage'
import {
  LogOut, User, Settings, ChevronDown, Search, X, Plus, Globe, Bell, ExternalLink,
} from 'lucide-react'

// Where the header search box leads for each role (roles without an entry get no search box).
const SEARCH_TARGETS: Record<string, { href: string; placeholder: string }> = {
  JOB_SEEKER: { href: '/candidate/jobs', placeholder: 'Search jobs...' },
  CORPORATE: { href: '/employer/find-candidates', placeholder: 'Search candidates...' },
  RECRUITER: { href: '/recruiter/search', placeholder: 'Search candidates...' },
}

/** Top bar shared by all four portals (admin, job seeker, employer, recruiter). */
export function Navbar() {
  const { user, isAuthenticated, logout } = useAuthStore()
  const { theme } = useTheme()
  const [searchOpen, setSearchOpen] = useState(false)
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    setSearchOpen(false)
  }, [pathname])

  const handleLogout = () => {
    logout()
    router.push('/')
  }

  const roleLabel = getRoleLabel(user?.role)
  const initials = (user?.name || user?.email || '?').split(' ').filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase()
  const searchTarget = user ? SEARCH_TARGETS[user.role] : undefined
  const goSearch = () => {
    if (searchTarget) router.push(searchTarget.href)
  }

  const searchBox = (
    <Input
      readOnly
      placeholder={searchTarget?.placeholder}
      onFocus={goSearch}
      onClick={goSearch}
      className="pl-10 h-10 bg-[#F9FAFB] border-[#E4E8EC] rounded-xl text-sm focus:bg-white transition-all cursor-pointer"
    />
  )

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-[#E4E8EC] shadow-sm">
      <div className="max-w-[1600px] mx-auto px-4 lg:px-6 h-[130px] flex items-center justify-between gap-3">
        {/* Left: Logo (opens the public website) + Role badge */}
        <div className="flex items-center gap-3 flex-shrink-0 min-w-0">
          <Link href="/" aria-label="3 Boxes Jobs — home page" className="flex items-center">
            <ThreeBoxesLogo size={400} className="h-[130px] w-auto" />
          </Link>
          {isAuthenticated && user && (
            <Badge className="hidden sm:inline-flex text-[10px] font-semibold border-0 rounded-full px-3 py-0.5"
              style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
              {roleLabel} Area
            </Badge>
          )}
        </div>

        {/* Center: Search (desktop) */}
        {isAuthenticated && searchTarget && (
          <div className="hidden lg:flex flex-1 max-w-lg mx-8">
            <div className="relative w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#66789C]" />
              {searchBox}
            </div>
          </div>
        )}

        {/* Right: Actions */}
        {isAuthenticated && user ? (
          <div className="flex items-center gap-1 flex-shrink-0">
            {user.role === 'CORPORATE' && (
              <Link href="/employer/post-job" className="hidden md:inline-flex">
                <Button className="text-white text-xs font-semibold rounded-lg px-4 h-9"
                  style={{ backgroundColor: theme.primary }}
                  onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = theme.primaryHover }}
                  onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = theme.primary }}>
                  <Plus className="h-3.5 w-3.5 mr-1" /> Post Job
                </Button>
              </Link>
            )}

            {/* Front-end portal (public website) — prominent, as the owner asked for a clear way back */}
            <Link href="/" title="Open the front-end portal (public website)" aria-label="Open the front-end portal (public website)"
              className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-sm font-semibold border border-[#014217]/30 text-[#014217] hover:bg-[#014217]/10 transition-colors">
              <ExternalLink className="h-4 w-4" />
              Front-end Portal
            </Link>
            <Link href="/" title="Open the front-end portal (public website)" aria-label="Open the front-end portal (public website)"
              className="sm:hidden flex items-center justify-center h-9 w-9 rounded-lg text-[#014217] border border-[#014217]/30 hover:bg-[#014217]/10 transition-colors">
              <ExternalLink className="h-4 w-4" />
            </Link>

            {searchTarget && (
              <Button variant="ghost" size="icon" className="lg:hidden h-9 w-9 text-[#66789C]" onClick={() => setSearchOpen(v => !v)}>
                {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
              </Button>
            )}

            <NotificationCenter />

            {/* Profile dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="flex items-center gap-2.5 pl-2 pr-2 py-1 rounded-xl hover:bg-[#F9FAFB] transition-colors ml-1">
                  <Avatar className="h-9 w-9 border-2 border-[#E4E8EC]">
                    <AvatarFallback className="text-xs font-semibold" style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="hidden sm:block text-left">
                    <p className="text-sm font-semibold text-[#0f172a] leading-tight max-w-[160px] truncate">{user.name}</p>
                    <p className="text-[10px] text-[#66789C] leading-tight">{roleLabel}</p>
                  </div>
                  <ChevronDown className="h-3 w-3 text-[#66789C] hidden sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 mt-1 border-[#E4E8EC] shadow-lg rounded-xl">
                <div className="px-3 py-2 border-b border-[#F0F2F5]">
                  <p className="text-sm font-semibold text-[#0f172a]">{user.name}</p>
                  <p className="text-xs text-[#66789C] break-all">{user.email}</p>
                </div>
                <DropdownMenuItem asChild className="text-sm text-[#0f172a] focus:bg-[#F9FAFB] focus:text-[#0f172a]">
                  <Link href={portalPath(user.role, 'profile')}><User className="mr-2 h-4 w-4 text-[#66789C]" /> Profile</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="text-sm text-[#0f172a] focus:bg-[#F9FAFB] focus:text-[#0f172a]">
                  <Link href={notificationsPath(user.role)}><Bell className="mr-2 h-4 w-4 text-[#66789C]" /> Notifications</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="text-sm text-[#0f172a] focus:bg-[#F9FAFB] focus:text-[#0f172a]">
                  <Link href={settingsPath(user.role)}><Settings className="mr-2 h-4 w-4 text-[#66789C]" /> Settings</Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="text-sm text-[#0f172a] focus:bg-[#F9FAFB] focus:text-[#0f172a]">
                  <Link href="/"><Globe className="mr-2 h-4 w-4 text-[#66789C]" /> Home Page</Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-[#F0F2F5]" />
                <DropdownMenuItem onClick={handleLogout} className="text-sm text-[#EF4444] focus:bg-[#FEF2F2] focus:text-[#EF4444]">
                  <LogOut className="mr-2 h-4 w-4" /> Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="text-[#0f172a] hover:bg-[#014217]/10 font-medium text-sm">
              <Link href="/login">Login</Link>
            </Button>
            <Button asChild size="sm" className="text-white font-semibold rounded-lg px-5 text-sm"
              style={{ backgroundColor: theme.primary }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = theme.primaryHover }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.backgroundColor = theme.primary }}>
              <Link href="/register">Register</Link>
            </Button>
          </div>
        )}
      </div>

      {/* Mobile search */}
      {searchOpen && isAuthenticated && searchTarget && (
        <div className="lg:hidden px-4 pb-3 border-t border-[#F0F2F5]">
          <div className="relative mt-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#66789C]" />
            {searchBox}
          </div>
        </div>
      )}
    </header>
  )
}
