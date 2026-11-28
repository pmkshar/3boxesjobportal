'use client'

/**
 * Google Analytics 4 helpers for client components.
 *
 * The tag ID (Measurement ID G-… or Google tag GTM-…) is supplied by <GoogleAnalytics /> (from
 * the environment or the admin Analytics settings). The gtag.js URL works for both forms — it is
 * Google's official Google-tag snippet; a GTM-… alias and its G-… measurement ID are the same
 * Google tag, so only one is ever loaded. Until initGa() runs, every call here is a harmless no-op.
 */

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

type EventParams = Record<string, string | number | boolean | null | undefined>

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

let initialized = false

function gtag(...args: unknown[]) {
  if (typeof window === 'undefined') return
  window.dataLayer = window.dataLayer || []
  window.dataLayer.push(args)
}

/** Loads gtag.js for a Google tag ID (G-… measurement ID or GTM-… container alias). Returns true only when it newly started tracking (repeat calls are no-ops). */
export function initGa(measurementId: string): boolean {
  const id = measurementId?.trim()
  if (!id || typeof window === 'undefined') return false
  if (initialized && currentId === id) return false
  currentId = id
  initialized = true

  window.dataLayer = window.dataLayer || []
  window.gtag = window.gtag || function (...args: unknown[]) { window.dataLayer!.push(args) }

  // Page views are sent by usePageViewTracking(), so gtag must not add a second one on load.
  gtag('js', new Date())
  gtag('config', id, { send_page_view: false })

  if (!document.getElementById('ga-gtag-script')) {
    const script = document.createElement('script')
    script.id = 'ga-gtag-script'
    script.async = true
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
    document.head.appendChild(script)
  }
  return true
}

let currentId: string | null = null

export function trackEvent(name: string, params: EventParams = {}) {
  if (!initialized) return
  gtag('event', name, params)
}

export function trackPageView(path: string, title?: string) {
  if (!initialized) return
  gtag('event', 'page_view', {
    page_path: path,
    page_title: title,
    page_location: typeof window !== 'undefined' ? window.location.href : undefined,
  })
}

/** Reports a page view on every route change (SPA navigations do not reload the page). */
export function usePageViewTracking(): void {
  const pathname = usePathname()

  useEffect(() => {
    if (!pathname) return
    // Wait a tick so per-section titles (set by the dashboards) are already applied.
    const timer = window.setTimeout(() => {
      const search = window.location.search
      trackPageView(search && search !== '?' ? `${pathname}${search}` : pathname, document.title)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [pathname])
}
