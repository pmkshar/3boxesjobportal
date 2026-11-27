/**
 * Site-wide constants shared by server code (SEO metadata, sitemap, emails)
 * and client components (document titles).
 */

export const SITE_NAME = '3 Boxes Jobs'

export const SITE_TAGLINE = "India's AI-Powered Job Portal"

export const SITE_DESCRIPTION =
  'Search and apply to jobs across India with AI-powered matching, an ATS-friendly resume builder, ' +
  'AI mock interviews and skill gap analysis. Free for job seekers, employers and recruiters.'

export const DEFAULT_SITE_URL = 'https://3boxesjobs.com'

/** Production site URL without a trailing slash (used for canonical URLs, sitemap, email links). */
export function getSiteUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || DEFAULT_SITE_URL
  try {
    return new URL(url).origin
  } catch {
    return DEFAULT_SITE_URL
  }
}

/** Absolute URL for a site-relative path. Paths that are already absolute are returned unchanged. */
export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path
  return `${getSiteUrl()}${path.startsWith('/') ? '' : '/'}${path}`
}
