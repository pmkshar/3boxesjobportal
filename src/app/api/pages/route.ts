/**
 * Editable content pages (About us, Privacy policy, Terms of service, …).
 *
 *   GET  /api/pages            — public list (published)
 *   GET  /api/pages?slug=about — public single page
 *   PUT  /api/pages            (admin) { id?, slug, title, content, metaDescription?, published? }
 *
 * First read of a known slug auto-seeds sensible default copy so the page is
 * never empty; admins edit everything from the admin Content view.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { DEFAULT_PAGES, defaultPageFor } from '@/lib/default-content'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get('slug')
  try {
    if (slug) {
      const key = slug.toLowerCase()
      let page = await db.sitePage.findUnique({ where: { slug: key } })
      if (!page && DEFAULT_PAGES.some((p) => p.slug === key)) {
        page = await db.sitePage.create({ data: defaultPageFor(key) })
      }
      if (!page || (!page.published && !(await isAdmin(request)))) {
        return NextResponse.json({ error: 'Page not found' }, { status: 404, headers: NO_STORE })
      }
      return NextResponse.json({ page }, { headers: NO_STORE })
    }

    const pages = await db.sitePage.findMany({ orderBy: { slug: 'asc' } })
    return NextResponse.json({ pages: pages.filter((p) => p.published) }, { headers: NO_STORE })
  } catch (error) {
    console.error('[pages] fetch failed:', error)
    return NextResponse.json({ error: 'Could not load the page' }, { status: 500, headers: NO_STORE })
  }
}

async function isAdmin(request: NextRequest): Promise<boolean> {
  const auth = await requireAuth(request, ADMIN_ROLES)
  return !(auth instanceof NextResponse)
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const body = await request.json().catch(() => ({}))
  const slug = clean(body?.slug, 80).toLowerCase()
  const title = clean(body?.title, 160)
  const content = clean(body?.content, 60000)
  const metaDescription = clean(body?.metaDescription, 300) || null
  if (!slug || !title) {
    return NextResponse.json({ error: 'Slug and title are required' }, { status: 400, headers: NO_STORE })
  }

  try {
    const existing = await db.sitePage.findUnique({ where: { slug } })
    const page = existing
      ? await db.sitePage.update({ where: { slug }, data: { title, content, metaDescription, published: body?.published !== false } })
      : await db.sitePage.create({ data: { slug, title, content, metaDescription, published: body?.published !== false } })
    return NextResponse.json({ page }, { headers: NO_STORE })
  } catch (error) {
    console.error('[pages] save failed:', error)
    return NextResponse.json({ error: 'Could not save the page' }, { status: 500, headers: NO_STORE })
  }
}
