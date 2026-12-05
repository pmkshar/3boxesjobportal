/**
 * Blog posts.
 *
 *   GET   /api/blog              — public list (published), ?slug= for one post
 *   POST  /api/blog              (admin) create
 *   PUT   /api/blog              (admin) update { id, … }
 *   DELETE /api/blog?id=         (admin) delete
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function slugify(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || `post-${Date.now()}`
}

export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get('slug')
  try {
    if (slug) {
      const post = await db.blogPost.findUnique({ where: { slug: slug.toLowerCase() } })
      if (!post || !post.published) {
        return NextResponse.json({ error: 'Post not found' }, { status: 404, headers: NO_STORE })
      }
      return NextResponse.json({ post }, { headers: NO_STORE })
    }
    const posts = await db.blogPost.findMany({ where: { published: true }, orderBy: { createdAt: 'desc' }, take: 50 })
    return NextResponse.json({ posts }, { headers: NO_STORE })
  } catch (error) {
    console.error('[blog] fetch failed:', error)
    return NextResponse.json({ error: 'Could not load posts' }, { status: 500, headers: NO_STORE })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const body = await request.json().catch(() => ({}))
  const title = clean(body?.title, 160)
  if (!title) return NextResponse.json({ error: 'A title is required' }, { status: 400, headers: NO_STORE })
  try {
    const post = await db.blogPost.create({
      data: {
        slug: slugify(clean(body?.slug, 80) || title),
        title,
        excerpt: clean(body?.excerpt, 300) || null,
        content: clean(body?.content, 60000),
        author: clean(body?.author, 80) || '3 Boxes Jobs',
        tags: clean(body?.tags, 200) || null,
        published: body?.published !== false,
      },
    })
    return NextResponse.json({ post }, { status: 201, headers: NO_STORE })
  } catch (error) {
    const message = String(error).includes('Unique') ? 'A post with that slug already exists' : 'Could not create the post'
    return NextResponse.json({ error: message }, { status: String(error).includes('Unique') ? 409 : 500, headers: NO_STORE })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const body = await request.json().catch(() => ({}))
  const id = clean(body?.id, 64)
  if (!id) return NextResponse.json({ error: 'Post id is required' }, { status: 400, headers: NO_STORE })
  try {
    const post = await db.blogPost.update({
      where: { id },
      data: {
        ...(body?.title ? { title: clean(body.title, 160) } : {}),
        ...(body?.slug ? { slug: slugify(clean(body.slug, 80)) } : {}),
        ...(body?.excerpt !== undefined ? { excerpt: clean(body.excerpt, 300) || null } : {}),
        ...(body?.content !== undefined ? { content: clean(body.content, 60000) } : {}),
        ...(body?.author !== undefined ? { author: clean(body.author, 80) || null } : {}),
        ...(body?.tags !== undefined ? { tags: clean(body.tags, 200) || null } : {}),
        ...(body?.published !== undefined ? { published: Boolean(body.published) } : {}),
      },
    })
    return NextResponse.json({ post }, { headers: NO_STORE })
  } catch {
    return NextResponse.json({ error: 'Could not update the post' }, { status: 500, headers: NO_STORE })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const id = request.nextUrl.searchParams.get('id') ?? ''
  if (!id) return NextResponse.json({ error: 'Post id is required' }, { status: 400, headers: NO_STORE })
  try {
    await db.blogPost.delete({ where: { id } })
    return NextResponse.json({ ok: true }, { headers: NO_STORE })
  } catch {
    return NextResponse.json({ error: 'Could not delete the post' }, { status: 500, headers: NO_STORE })
  }
}
