import type { MetadataRoute } from 'next'
import { db } from '@/lib/db'
import { absoluteUrl } from '@/lib/site'

// Public pages plus every active job; the portals and the API are kept out by robots.ts.
const PUBLIC_PAGES = ['/', '/find-jobs', '/corporate', '/training', '/ai-features', '/login', '/register']

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date()
  const entries: MetadataRoute.Sitemap = PUBLIC_PAGES.map((path) => ({
    url: absoluteUrl(path),
    lastModified: now,
    changeFrequency: path === '/' || path === '/find-jobs' ? 'daily' : 'weekly',
    priority: path === '/' ? 1 : path === '/find-jobs' ? 0.9 : 0.6,
  }))

  try {
    const jobs = await db.job.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true, updatedAt: true },
      orderBy: { postedDate: 'desc' },
      take: 5000,
    })
    for (const job of jobs) {
      entries.push({ url: absoluteUrl(`/jobs/${job.id}`), lastModified: job.updatedAt, changeFrequency: 'weekly', priority: 0.8 })
    }
  } catch (error) {
    // The static pages are still listed when the database cannot be reached.
    console.error('[sitemap] Could not list jobs:', error)
  }
  return entries
}
