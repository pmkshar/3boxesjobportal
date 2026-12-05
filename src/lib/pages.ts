/**
 * Content-page helpers shared by the public routes and the admin editor.
 * The first read of a known slug seeds the default copy into the database,
 * so About / Privacy / Terms are live and admin-editable without a deploy.
 */

import { db } from '@/lib/db'
import { defaultPageFor, DEFAULT_PAGES } from '@/lib/default-content'

export type ContentPage = {
  id: string
  slug: string
  title: string
  content: string
  metaDescription: string | null
  published: boolean
}

/** Fetch a page by slug, seeding the default copy when missing. Null when unknown. */
export async function getOrSeedPage(slug: string): Promise<ContentPage | null> {
  const key = slug.toLowerCase()
  try {
    let page = await db.sitePage.findUnique({ where: { slug: key } })
    if (!page && DEFAULT_PAGES.some((p) => p.slug === key)) {
      page = await db.sitePage.create({ data: defaultPageFor(key) })
    }
    return page as ContentPage | null
  } catch (error) {
    console.error('[pages] getOrSeedPage failed:', error)
    return null
  }
}

export async function listPublishedPages(): Promise<ContentPage[]> {
  try {
    const pages = await db.sitePage.findMany({ where: { published: true }, orderBy: { slug: 'asc' } })
    return pages as ContentPage[]
  } catch {
    return []
  }
}

/** Minimal inline-markdown renderer output contract: blocks with kind + text. */
export function parseBlocks(content: string): Array<{ kind: 'h1' | 'h2' | 'h3' | 'li' | 'p'; text: string }> {
  const blocks: Array<{ kind: 'h1' | 'h2' | 'h3' | 'li' | 'p'; text: string }> = []
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('### ')) blocks.push({ kind: 'h3', text: line.slice(4) })
    else if (line.startsWith('## ')) blocks.push({ kind: 'h2', text: line.slice(3) })
    else if (line.startsWith('# ')) blocks.push({ kind: 'h1', text: line.slice(2) })
    else if (line.startsWith('- ')) blocks.push({ kind: 'li', text: line.slice(2) })
    else blocks.push({ kind: 'p', text: line })
  }
  return blocks
}
