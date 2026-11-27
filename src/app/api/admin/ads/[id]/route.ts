import { requireAuth, ADMIN_ROLES } from '@/lib/auth-helpers'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// PUT /api/admin/ads/[id] - Update an advertisement
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const body = await req.json()

    const existing = await db.advertisement.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Ad not found' }, { status: 404 })
    }

    const updateData: any = {}
    if (body.title !== undefined) updateData.title = body.title
    if (body.type !== undefined) updateData.type = body.type
    if (body.content !== undefined) updateData.content = body.content
    if (body.targetUrl !== undefined) updateData.targetUrl = body.targetUrl
    if (body.isActive !== undefined) updateData.isActive = body.isActive
    if (body.startDate !== undefined) updateData.startDate = new Date(body.startDate)
    if (body.endDate !== undefined) updateData.endDate = new Date(body.endDate)
    if (body.impressions !== undefined) updateData.impressions = body.impressions
    if (body.clicks !== undefined) updateData.clicks = body.clicks

    const ad = await db.advertisement.update({
      where: { id },
      data: updateData,
    })

    return NextResponse.json({ ad })
  } catch (error: any) {
    console.error('[admin/ads/[id]] PUT error:', error)
    return NextResponse.json({ error: error.message || 'Failed to update ad' }, { status: 500 })
  }
}

// DELETE /api/admin/ads/[id] - Delete an advertisement
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const existing = await db.advertisement.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: 'Ad not found' }, { status: 404 })
    }

    await db.advertisement.delete({ where: { id } })
    return NextResponse.json({ message: 'Ad deleted successfully' })
  } catch (error: any) {
    console.error('[admin/ads/[id]] DELETE error:', error)
    return NextResponse.json({ error: error.message || 'Failed to delete ad' }, { status: 500 })
  }
}
