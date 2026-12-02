'use client'

/**
 * Completes a Google / Microsoft / LinkedIn sign-in.
 *
 * The OAuth redirect only leaves a NextAuth session cookie behind — the portal itself
 * runs on the bearer token in the auth store. This component runs once on every fresh
 * page load: when the store is empty it quietly asks /api/auth/oauth-session whether an
 * OAuth session exists; if it does, the token goes into the store and the user is
 * forwarded to their role dashboard instead of staring at the login page.
 *
 * Mounted once in the root layout.
 */

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useAuthStore } from '@/lib/store'
import { ROLE_BASE_PATH, type PortalRole } from '@/lib/routes'

export function OAuthSessionBridge() {
  const router = useRouter()

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      // The persisted store rehydrates asynchronously — wait for it before checking,
      // so an already signed-in user (token from localStorage) never hits the bridge.
      try { await Promise.resolve(useAuthStore.persist.rehydrate()) } catch { /* ignore */ }
      if (cancelled || useAuthStore.getState().isAuthenticated) return
      try {
        const res = await fetch('/api/auth/oauth-session', { cache: 'no-store' })
        if (!res.ok) return // no OAuth session — a visitor or a password user, nothing to do
        const data = await res.json()
        if (cancelled || useAuthStore.getState().isAuthenticated) return
        useAuthStore.getState().login(data.user, data.token, data.refreshToken)
        toast.success(`Signed in with ${data.user.name || data.user.email}`)
        const base = ROLE_BASE_PATH[data.user.role as PortalRole] || '/candidate'
        router.replace(`${base}/dashboard`)
      } catch {
        /* network hiccup — leave the page as it is */
      }
    })()
    return () => { cancelled = true }
  }, [router])

  return null
}
