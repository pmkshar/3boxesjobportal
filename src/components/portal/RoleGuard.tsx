'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useAuthStore, type UserRole } from '@/lib/store'
import { getRoleHome } from '@/lib/routes'

/** Branded full-screen loader shown while the auth state is restored from localStorage. */
export function PortalLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#014217] via-[#066722] to-[#22c55e]">
      <div className="text-center">
        <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center mx-auto mb-3 animate-pulse">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="7" width="20" height="14" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
          </svg>
        </div>
        <p className="text-white/70 text-sm">Loading...</p>
      </div>
    </div>
  )
}

/**
 * Restores the persisted auth state once per page load.
 * The Zustand store uses skipHydration (to keep SSR and the first client render identical),
 * so something has to call rehydrate() on the client — this does it on every page.
 */
export function AuthHydrator() {
  useEffect(() => {
    void Promise.resolve(useAuthStore.persist.rehydrate()).catch(() => {})
  }, [])
  return null
}

/**
 * Gate for signed-in pages. Sends visitors to /login (remembering where they wanted to go)
 * and sends signed-in users to their own portal when they open an area their role cannot use.
 */
export function RoleGuard({ allow, children }: { allow: readonly UserRole[]; children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuthStore()
  const router = useRouter()
  const pathname = usePathname()
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    let cancelled = false
    void Promise.resolve(useAuthStore.persist.rehydrate())
      .catch(() => {})
      .then(() => { if (!cancelled) setHydrated(true) })
    return () => { cancelled = true }
  }, [])

  const allowed = !!user && isAuthenticated && allow.includes(user.role)

  useEffect(() => {
    if (!hydrated) return
    if (!isAuthenticated || !user) {
      router.replace(`/login?next=${encodeURIComponent(pathname || '/')}`)
      return
    }
    if (!allow.includes(user.role)) {
      router.replace(getRoleHome(user.role))
    }
  }, [hydrated, isAuthenticated, user, allow, pathname, router])

  if (!hydrated || !allowed) return <PortalLoading />
  return <>{children}</>
}
