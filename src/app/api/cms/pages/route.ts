import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/cms/pages - List all CMS pages
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type') || 'all'
    const search = searchParams.get('search') || ''
    const published = searchParams.get('published') // 'true' | 'false' | null (all)

    const where: any = {}
    if (type !== 'all') where.type = type
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { slug: { contains: search } },
      ]
    }
    if (published === 'true') where.isPublished = true
    if (published === 'false') where.isPublished = false

    const pages = await db.cMSPage.findMany({
      where,
      include: {
        author: { select: { id: true, name: true, email: true } },
      },
      orderBy: { updatedAt: 'desc' },
    })

    return NextResponse.json({ pages })
  } catch (error: any) {
    console.error('[cms/pages] GET error:', error)
    return NextResponse.json({ error: error.message || 'Failed to fetch pages' }, { status: 500 })
  }
}

// POST /api/cms/pages - Create a new CMS page
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { slug, title, content, type, category, authorId, isPublished, metaTitle, metaDescription } = body

    if (!slug || !title) {
      return NextResponse.json({ error: 'slug and title are required' }, { status: 400 })
    }

    // Check for slug uniqueness
    const existing = await db.cMSPage.findUnique({ where: { slug } })
    if (existing) {
      return NextResponse.json({ error: 'A page with this slug already exists' }, { status: 409 })
    }

    const page = await db.cMSPage.create({
      data: {
        slug,
        title,
        content: content || '',
        type: type || 'page',
        category,
        authorId,
        isPublished: isPublished || false,
        metaTitle,
        metaDescription,
        publishedAt: isPublished ? new Date() : null,
      },
      include: {
        author: { select: { id: true, name: true, email: true } },
      },
    })

    return NextResponse.json({ page }, { status: 201 })
  } catch (error: any) {
    console.error('[cms/pages] POST error:', error)
    return NextResponse.json({ error: error.message || 'Failed to create page' }, { status: 500 })
  }
}
