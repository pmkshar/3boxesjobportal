import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/cms/pages/[slug] - Get a CMS page by slug
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const page = await db.cMSPage.findUnique({
      where: { slug },
      include: {
        author: { select: { id: true, name: true, email: true } },
      },
    })

    if (!page) {
      return NextResponse.json({ error: 'Page not found' }, { status: 404 })
    }

    return NextResponse.json({ page })
  } catch (error: any) {
    console.error('[cms/pages/[slug]] GET error:', error)
    return NextResponse.json({ error: error.message || 'Failed to fetch page' }, { status: 500 })
  }
}

// PUT /api/cms/pages/[slug] - Update a CMS page
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const body = await req.json()

    const existing = await db.cMSPage.findUnique({ where: { slug } })
    if (!existing) {
      return NextResponse.json({ error: 'Page not found' }, { status: 404 })
    }

    const updateData: any = {}
    if (body.title !== undefined) updateData.title = body.title
    if (body.content !== undefined) updateData.content = body.content
    if (body.type !== undefined) updateData.type = body.type
    if (body.category !== undefined) updateData.category = body.category
    if (body.metaTitle !== undefined) updateData.metaTitle = body.metaTitle
    if (body.metaDescription !== undefined) updateData.metaDescription = body.metaDescription

    // Handle publish/unpublish
    if (body.isPublished !== undefined) {
      updateData.isPublished = body.isPublished
      if (body.isPublished && !existing.publishedAt) {
        updateData.publishedAt = new Date()
      }
    }

    const page = await db.cMSPage.update({
      where: { slug },
      data: updateData,
      include: {
        author: { select: { id: true, name: true, email: true } },
      },
    })

    return NextResponse.json({ page })
  } catch (error: any) {
    console.error('[cms/pages/[slug]] PUT error:', error)
    return NextResponse.json({ error: error.message || 'Failed to update page' }, { status: 500 })
  }
}

// DELETE /api/cms/pages/[slug] - Delete a CMS page
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params
    const existing = await db.cMSPage.findUnique({ where: { slug } })
    if (!existing) {
      return NextResponse.json({ error: 'Page not found' }, { status: 404 })
    }

    await db.cMSPage.delete({ where: { slug } })
    return NextResponse.json({ message: 'Page deleted successfully' })
  } catch (error: any) {
    console.error('[cms/pages/[slug]] DELETE error:', error)
    return NextResponse.json({ error: error.message || 'Failed to delete page' }, { status: 500 })
  }
}
