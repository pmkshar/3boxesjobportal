'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { DEFAULT_VIEW, getAreaTitle, pageTitle, sectionFromPathname } from './routes'

/**
 * Keeps a dashboard's active section in sync with the browser URL.
 *
 * The URL is the source of truth, so sections can be bookmarked, shared and
 * reached with back/forward. Clicking a section updates local state immediately
 * (instant feedback) and pushes the matching URL; when the URL changes from
 * outside (back/forward, direct link) the local state follows.
 *
 * Two layouts are supported:
 *  - prefixed (default):  sections live under the base path — /candidate/jobs.
 *  - rootSections:        sections live at the site root — /users, /analytics —
 *    while the dashboard section itself keeps the base path (/admin). This is
 *    the admin application layout the owner asked for.
 *
 * `validViews` must be a stable (module-level) array.
 */
export function useRouteView<V extends string>(
  basePath: string,
  validViews: readonly V[],
  titles: Partial<Record<V, string>>,
  opts?: { rootSections?: boolean }
) {
  const rootSections = !!opts?.rootSections
  const pathname = usePathname()
  const router = useRouter()

  const routeView = useMemo<V>(() => {
    let section: string
    if (rootSections) {
      // First URL segment is the section (/users → users); the dashboard home
      // (/admin or /) maps to 'dashboard'.
      section = pathname ? pathname.split('/')[1] || DEFAULT_VIEW : DEFAULT_VIEW
    } else {
      section = sectionFromPathname(pathname, basePath) ?? DEFAULT_VIEW
    }
    if (section === basePath.replace('/', '')) section = DEFAULT_VIEW // /admin → dashboard
    return (validViews as readonly string[]).includes(section) ? (section as V) : (DEFAULT_VIEW as V)
  }, [pathname, basePath, validViews, rootSections])

  const [view, setView] = useState<V>(routeView)

  // Follow URL changes that did not originate from navigate() (back/forward, direct link).
  useEffect(() => {
    setView(routeView)
  }, [routeView])

  // Per-section browser tab title.
  useEffect(() => {
    document.title = pageTitle(titles[view], getAreaTitle(basePath))
  }, [view, titles, basePath])

  const hrefFor = useCallback(
    (next: V) => {
      if (next === DEFAULT_VIEW) return basePath
      return rootSections ? `/${next}` : `${basePath}/${next}`
    },
    [basePath, rootSections]
  )

  const navigate = useCallback(
    (next: V) => {
      setView(next)
      const target = hrefFor(next)
      if (typeof window !== 'undefined' && window.location.pathname !== target) {
        router.push(target)
      }
    },
    [router, hrefFor]
  )

  return { view, navigate, hrefFor }
}

/**
 * Click handler for section links: a normal left click goes through navigate() (instant switch,
 * single history entry); new-tab / new-window clicks are left to the browser.
 */
export function handleLinkClick(e: React.MouseEvent<HTMLAnchorElement>, go: () => void) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  go()
}
