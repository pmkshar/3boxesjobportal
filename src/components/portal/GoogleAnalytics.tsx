'use client'

import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { trackPageView, initGa, usePageViewTracking } from '@/lib/analytics-tracking'
import { isPrivatePath } from '@/lib/routes'

const CONSENT_KEY = '3boxes-cookie-consent'
const CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000
// Bump when the tracking setup changes materially, so visitors are asked again.
const CONSENT_VERSION = 1

type ConsentChoice = 'accepted' | 'declined'
type ConsentState = ConsentChoice | 'unknown' | null

function readConsent(): ConsentState {
  try {
    const raw = window.localStorage.getItem(CONSENT_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw)
    if (saved?.version !== CONSENT_VERSION || typeof saved?.at !== 'number') return null
    if (Date.now() - saved.at > CONSENT_MAX_AGE_MS) return null
    return saved.choice === 'accepted' ? 'accepted' : 'declined'
  } catch {
    return null
  }
}

function saveConsent(choice: ConsentChoice) {
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ choice, at: Date.now(), version: CONSENT_VERSION }))
  } catch {
    // Storage blocked (private mode) — the choice simply is not remembered.
  }
}

/**
 * Google Analytics 4 for the public website.
 *
 * The Google tag ID (GTM-…, preferred) or the Measurement ID (G-…) comes from the admin
 * Analytics settings (GET /api/settings/public) or from NEXT_PUBLIC_GA_TAG_ID /
 * NEXT_PUBLIC_GA_MEASUREMENT_ID. Exactly one tag is loaded — a GTM-… ID and its G-… alias
 * are the same Google tag, so loading both would double-count every visit. gtag.js is loaded
 * only after the visitor accepts analytics cookies, and never on signed-in portal pages.
 * Nothing is loaded when no ID is configured.
 */
export function GoogleAnalytics() {
  const pathname = usePathname()
  // 'unknown' until localStorage has been read, so the banner does not flash for people who already chose.
  const [consent, setConsent] = useState<ConsentState>('unknown')
  const [tagId, setTagId] = useState<string | null>(null)

  usePageViewTracking()

  useEffect(() => {
    setConsent(readConsent())
  }, [])

  useEffect(() => {
    let cancelled = false
    const fromEnv = process.env.NEXT_PUBLIC_GA_TAG_ID?.trim() || process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim()
    const apply = (value?: string | null) => {
      if (!cancelled) setTagId(value?.trim() || fromEnv || null)
    }
    fetch('/api/settings/public', { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : {}))
      .then((data: { gaGoogleTagId?: string; gaMeasurementId?: string }) => apply(data?.gaGoogleTagId || data?.gaMeasurementId))
      .catch(() => apply(null))
    return () => { cancelled = true }
  }, [])

  const isPrivate = !pathname || isPrivatePath(pathname)

  useEffect(() => {
    if (consent !== 'accepted' || !tagId || isPrivate) return
    // The first successful load reports the page the visitor is already on; later route
    // changes are reported by usePageViewTracking().
    if (initGa(tagId)) {
      trackPageView(window.location.pathname + window.location.search, document.title)
    }
  }, [consent, tagId, isPrivate])

  const choose = (choice: ConsentChoice) => {
    saveConsent(choice)
    setConsent(choice)
  }

  if (consent !== null || isPrivate) return null

  return (
    <div
      role="region"
      aria-label="Cookie notice"
      className="fixed bottom-4 left-4 right-4 sm:left-6 sm:bottom-6 sm:right-auto sm:max-w-md z-[70] bg-white border border-[#E4E8EC] rounded-xl shadow-2xl p-4"
    >
      <p className="text-sm text-[#05264e]">
        We use analytics cookies (Google Analytics) to understand how the site is used and improve it.
      </p>
      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={() => choose('accepted')}
          className="px-4 py-2 rounded-lg bg-[#05264e] hover:bg-[#3c65f5] text-white text-sm font-semibold"
        >
          Accept analytics
        </button>
        <button
          onClick={() => choose('declined')}
          className="px-4 py-2 rounded-lg border border-[#E4E8EC] text-[#05264e] hover:bg-[#F9FAFB] text-sm font-medium"
        >
          Decline
        </button>
      </div>
    </div>
  )
}
