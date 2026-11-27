'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useAuthStore } from '@/lib/store'
import { getRoleHome, getRoleLabel, portalPath } from '@/lib/routes'
import { readQueryParam } from '@/lib/auth-redirect'
import { ChevronDown, LayoutDashboard, LogOut, Menu } from 'lucide-react'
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
    `px-3 py-1.5 rounded-lg font-medium transition-colors ${
      isActive(href)
        ? 'bg-[#014217]/15 text-[#014217]'
        : 'text-[#014217]/80 hover:text-[#014217] hover:bg-[#014217]/10'
    }`

  return (
    <nav className="sticky top-0 z-50 bg-white shadow-sm border-b-2 border-[#014217]/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-[130px] gap-3">
          <Link href="/" className="flex items-center flex-shrink-0" aria-label="3 Boxes Jobs home">
            <ThreeBoxesLogo3D size={400} className="h-[130px] w-auto max-w-[46vw]" />
          </Link>

          <div className="hidden lg:flex items-center gap-1 text-sm">
            {navLinks.map(link => (
              <Link key={link.href} href={link.href} className={linkClass(link.href)}>
                {link.label}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated && user ? (
              <>
                <Badge className="hidden sm:inline-flex bg-[#014217]/15 text-[#014217] border-0 rounded-full px-3 py-0.5 text-xs font-medium">
                  {getRoleLabel(user.role)}
                </Badge>
                <NotificationCenter />
                <Link href={getRoleHome(user.role)}>
                  <Button className="bg-[#014217] hover:bg-[#066722] text-white font-bold shadow-md text-sm">
                    <LayoutDashboard className="hidden sm:inline h-4 w-4 mr-1" /> Dashboard
                  </Button>
                </Link>
                <div className="relative">
                  <button
                    onClick={() => setUserMenuOpen(v => !v)}
                    aria-label="Account menu"
                    aria-expanded={userMenuOpen}
                    className="h-10 w-10 rounded-full bg-[#014217] text-white text-sm font-bold flex items-center justify-center hover:bg-[#066722]"
                  >
                    {(user.name || user.email || '?').charAt(0).toUpperCase()}
                  </button>
                  {userMenuOpen && (
                    <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl border border-[#E4E8EC] shadow-lg py-2 z-50">
                      <div className="px-4 py-2 border-b border-[#E4E8EC]">
                        <p className="text-sm font-semibold text-[#0f172a] truncate">{user.name}</p>
                        <p className="text-xs text-[#66789C] truncate">{user.email}</p>
                      </div>
                      <Link href={portalPath(user.role, 'profile')} className="block px-4 py-2 text-sm text-[#0f172a] hover:bg-[#F9FAFB]">My Profile</Link>
                      <Link href={portalPath(user.role, 'notifications')} className="block px-4 py-2 text-sm text-[#0f172a] hover:bg-[#F9FAFB]">Notifications</Link>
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
                  <Button variant="ghost" className="text-[#014217] hover:text-[#014217] hover:bg-[#014217]/10]">
                    Login
                  </Button>
                </Link>
                <Link href={authLink('register')}>
                  <Button className="bg-[#014217] hover:bg-[#066722] text-white font-bold shadow-md">
                    Register Free
                  </Button>
                </Link>
              </>
            )}

            <button
              className="lg:hidden text-[#014217] p-2"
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
                  <Link href={getRoleHome(user.role)} onClick={() => setMobileMenuOpen(false)} className={linkClass(getRoleHome(user.role))}>
                    Dashboard
                  </Link>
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
                    <Button variant="outline" className="w-full border-[#014217] text-[#014217]">Login</Button>
                  </Link>
                  <Link href={authLink('register')} onClick={() => setMobileMenuOpen(false)} className="flex-1">
                    <Button className="w-full bg-[#014217] hover:bg-[#066722] text-white">Register Free</Button>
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
