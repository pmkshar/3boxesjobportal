import type { MetadataRoute } from 'next'
import { db } from '@/lib/db'
import { absoluteUrl } from '@/lib/site'

// Public pages plus every active job; the portals and the API are kept out by robots.ts.
const PUBLIC_PAGES = ['/', '/find-jobs', '/corporate', '/training', '/ai-features', '/about', '/contact', '/blog', '/privacy-policy', '/terms', '/login', '/register']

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

  try {
    const posts = await db.blogPost.findMany({ where: { published: true }, select: { slug: true, updatedAt: true }, take: 200 })
    for (const post of posts) {
      entries.push({ url: absoluteUrl(`/blog/${post.slug}`), lastModified: post.updatedAt, changeFrequency: 'weekly', priority: 0.6 })
    }
  } catch (error) {
    console.error('[sitemap] Could not list blog posts:', error)
  }
  return entries
}
