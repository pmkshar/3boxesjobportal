'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAuthStore } from '@/lib/store'
import { getRoleLabel, portalPath } from '@/lib/routes'
import { readQueryParam } from '@/lib/auth-redirect'
import { ChevronDown, LogOut, Menu } from 'lucide-react'
import { ThreeBoxesLogo3D } from './LandingPage'
import { NotificationCenter } from './NotificationCenter'

const navLinks = [
  { href: '/', label: 'Home' },
  { href: '/find-jobs', label: 'Find Jobs' },
  { href: '/corporate', label: 'Companies' },
  { href: '/ai-features', label: 'AI Features' },
  { href: '/training', label: 'Training' },
]

/**
 * Public website header. Sign-in and sign-up live on their own pages (/login, /register);
 * signed-in users get a link to their portal, the notification bell and a sign-out menu.
 */
export function PortalNavbar() {
  const user = useAuthStore(s => s.user)
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const logout = useAuthStore(s => s.logout)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    void Promise.resolve(useAuthStore.persist.rehydrate()).catch(() => {})
  }, [])

  useEffect(() => {
    setMobileMenuOpen(false)
    setUserMenuOpen(false)
  }, [pathname])

  // "next" keeps the visitor's destination through the login → register hop.
  const authLink = (path: 'login' | 'register') => {
    const next = readQueryParam('next')
    return next ? `/${path}?next=${encodeURIComponent(next)}` : `/${path}`
  }

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/'
    return pathname === href || pathname.startsWith(`${href}/`)
  }

  const handleLogout = () => {
    logout()
    setUserMenuOpen(false)
    router.push('/')
  }

  const linkClass = (href: string) =>
    `px-3 py-1.5 rounded-md font-semibold text-sm transition-colors ${
      isActive(href)
        ? 'bg-[#eff2fb] text-[#3c65f5]'
        : 'text-[#05264e] hover:text-[#3c65f5] hover:bg-[#eff2fb]'
    }`

  return (
    <nav className="sticky top-0 z-50 bg-white border-b border-[#e0e6f6]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[72px] gap-3">
          <Link href="/" className="flex items-center flex-shrink-0" aria-label="3 Boxes Jobs home">
            <ThreeBoxesLogo3D size={400} className="h-12 lg:h-[52px] w-auto max-w-[46vw] lg:max-w-none" />
          </Link>

          <div className="hidden lg:flex items-center gap-1 text-sm">
            {navLinks.map(link => (
              <Link key={link.href} href={link.href} className={linkClass(link.href)}>
                {link.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden sm:flex items-center gap-2 sm:gap-3">
            {isAuthenticated && user ? (
              <>
                <Badge className="hidden sm:inline-flex bg-[#05264e]/15 text-[#05264e] border-0 rounded-full px-3 py-0.5 text-xs font-medium">
                  {getRoleLabel(user.role)}
                </Badge>
                <NotificationCenter />
                {/* No "Dashboard" link here on purpose: portal → website is one-way from the
                    admin/portal applications (their header has the "Front-end Portal" button).
                    The public site stays the public site. */}
                <div className="relative">
                  <button
                    onClick={() => setUserMenuOpen(v => !v)}
                    aria-label="Account menu"
                    aria-expanded={userMenuOpen}
                    className="h-10 w-10 rounded-full bg-[#05264e] text-white text-sm font-bold flex items-center justify-center hover:bg-[#3c65f5]"
                  >
                    {(user.name || user.email || '?').charAt(0).toUpperCase()}
                  </button>
                  {userMenuOpen && (
                    <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl border border-[#E4E8EC] shadow-lg py-2 z-50">
                      <div className="px-4 py-2 border-b border-[#E4E8EC]">
                        <p className="text-sm font-semibold text-[#05264e] truncate">{user.name}</p>
                        <p className="text-xs text-[#66789C] truncate">{user.email}</p>
                      </div>
                      <Link href={portalPath(user.role, 'profile')} className="block px-4 py-2 text-sm text-[#05264e] hover:bg-[#F9FAFB]">My Profile</Link>
                      <Link href={portalPath(user.role, 'notifications')} className="block px-4 py-2 text-sm text-[#05264e] hover:bg-[#F9FAFB]">Notifications</Link>
                      <button onClick={handleLogout} className="w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-50 flex items-center gap-2">
                        <LogOut className="h-4 w-4" /> Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <Link href={authLink('login')}>
                  <Button variant="ghost" className="text-[#05264e] hover:text-[#3c65f5] hover:bg-[#eff2fb] font-semibold px-2.5 sm:px-4 text-sm">
                    Login
                  </Button>
                </Link>
                <Link href={authLink('register')}>
                  <Button className="bg-[#3c65f5] hover:bg-[#05264e] text-white font-semibold shadow-sm hover:-translate-y-0.5 transition-transform px-3 sm:px-5 text-sm">
                    Register Free
                  </Button>
                </Link>
              </>
            )}
            </div>

            <button
              className="lg:hidden text-[#05264e] p-2"
              onClick={() => setMobileMenuOpen(v => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden pb-4 border-t border-gray-200 mt-2 pt-3">
            <div className="flex flex-col gap-1">
              {navLinks.map(link => (
                <Link key={link.href} href={link.href} onClick={() => setMobileMenuOpen(false)} className={linkClass(link.href)}>
                  {link.label}
                </Link>
              ))}
              {isAuthenticated && user ? (
                <>
                  <Link href={portalPath(user.role, 'notifications')} onClick={() => setMobileMenuOpen(false)} className={linkClass(portalPath(user.role, 'notifications'))}>
                    Notifications
                  </Link>
                  <button onClick={handleLogout} className="mt-1 px-3 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50 text-left flex items-center gap-2">
                    <LogOut className="h-4 w-4" /> Sign Out
                  </button>
                </>
              ) : (
                <div className="flex gap-2 mt-2">
                  <Link href={authLink('login')} onClick={() => setMobileMenuOpen(false)} className="flex-1">
                    <Button variant="outline" className="w-full border-[#05264e] text-[#05264e]">Login</Button>
                  </Link>
                <Link href={authLink('register')} onClick={() => setMobileMenuOpen(false)} className="flex-1">
                  <Button className="w-full bg-[#3c65f5] hover:bg-[#05264e] text-white">Register Free</Button>
                </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </nav>
  )
}
