'use client'

/**
 * First-party visitor tracking + GPS city detection.
 *
 * - Page views: fires POST /api/analytics/track on every public route change
 *   (path, session id, search query when the URL carries one). The server
 *   attaches country/city from Vercel's edge geo headers. Private portals and
 *   the API are skipped server-side.
 * - GPS city: asks for one-off geolocation permission, reverse-geocodes the
 *   coordinates to a city name with BigDataCloud's free client endpoint, and
 *   caches it in localStorage as `3boxes-city`. The job search reads that key
 *   to pre-fill the location box.
 */

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

export const CITY_KEY = '3boxes-city'
const CITY_TTL_MS = 14 * 24 * 60 * 60 * 1000 // cached city expires after 14 days
export const SESSION_KEY = '3boxes-visit'
const TRACKED_QUERY_KEYS = new Set(['q', 'query', 'title', 'keyword', 'keywords', 'location', 'city', 'search'])

function sessionId(): string {
  let id = sessionStorage.getItem(SESSION_KEY)
  if (!id) {
    id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 40)
    sessionStorage.setItem(SESSION_KEY, id)
  }
  return id
}

function searchFromParams(params: URLSearchParams): string | null {
  const parts: string[] = []
  for (const [key, value] of params.entries()) {
    if (value?.trim() && TRACKED_QUERY_KEYS.has(key.toLowerCase())) parts.push(value.trim())
  }
  return parts.length ? parts.join(' ').slice(0, 160) : null
}

export function track(path: string, searchQuery: string | null) {
  try {
    const body = JSON.stringify({ path, searchQuery, sessionId: sessionId(), referrer: document.referrer || null })
    fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {})
  } catch {
    // analytics must never break the page
  }
}

/** One-off GPS → city detection (permission-gated, cached with a 14-day TTL). Returns the cached city immediately when fresh. */
export async function detectGpsCity(): Promise<string | null> {
  const cached = localStorage.getItem(CITY_KEY)
  if (cached) {
    const sep = cached.lastIndexOf('|')
    const ts = sep > 0 ? Number(cached.slice(sep + 1)) : NaN
    if (!Number.isNaN(ts) && Date.now() - ts > CITY_TTL_MS) {
      localStorage.removeItem(CITY_KEY) // stale city — re-detect below
    } else {
      return sep > 0 ? cached.slice(0, sep) : cached
    }
  }
  if (!navigator.geolocation) return null
  return new Promise((resolve) => {
    const done = (value: string | null) => {
      if (value) localStorage.setItem(CITY_KEY, `${value}|${Date.now()}`)
      resolve(value)
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords
          // BigDataCloud free client endpoint — no API key, CORS-enabled
          const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`)
          const data = await res.json()
          const city = (data.city || data.locality || data.principalSubdivision || '').toString().slice(0, 80)
          done(city || null)
        } catch {
          done(null)
        }
      },
      () => resolve(cached),
      { timeout: 8000, maximumAge: 3600000 },
    )
  })
}

export function SiteTracker() {
  const pathname = usePathname()

  useEffect(() => {
    // window.location.search (not useSearchParams) keeps this suspense-free in layouts.
    track(pathname, searchFromParams(new URLSearchParams(window.location.search)))
  }, [pathname])

  useEffect(() => {
    detectGpsCity().catch(() => {})
  }, [])

  return null
}
