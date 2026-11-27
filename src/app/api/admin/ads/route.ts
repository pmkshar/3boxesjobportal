import { requireAuth, ADMIN_ROLES } from '@/lib/auth-helpers'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/admin/ads - List all advertisements
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { searchParams } = new URL(req.url)
    const type = searchParams.get('type') || 'all'
    const active = searchParams.get('active') // 'true' | 'false' | null

    const where: any = {}
    if (type !== 'all') where.type = type
    if (active === 'true') where.isActive = true
    if (active === 'false') where.isActive = false

    const ads = await db.advertisement.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    })

    const stats = {
      total: await db.advertisement.count(),
      active: await db.advertisement.count({ where: { isActive: true } }),
      totalImpressions: ads.reduce((sum, ad) => sum + ad.impressions, 0),
      totalClicks: ads.reduce((sum, ad) => sum + ad.clicks, 0),
    }

    return NextResponse.json({ ads, stats })
  } catch (error: any) {
    console.error('[admin/ads] GET error:', error)
    return NextResponse.json({ error: error.message || 'Failed to fetch ads' }, { status: 500 })
  }
}

// POST /api/admin/ads - Create a new advertisement
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const body = await req.json()
    const { title, type, content, targetUrl, companyId, jobId, startDate, endDate, isActive } = body

    if (!title || !type || !startDate || !endDate) {
      return NextResponse.json({ error: 'title, type, startDate, and endDate are required' }, { status: 400 })
    }

    const ad = await db.advertisement.create({
      data: {
        title,
        type,
        content,
        targetUrl,
        companyId,
        jobId,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        isActive: isActive !== undefined ? isActive : true,
      },
    })

    return NextResponse.json({ ad }, { status: 201 })
  } catch (error: any) {
    console.error('[admin/ads] POST error:', error)
    return NextResponse.json({ error: error.message || 'Failed to create ad' }, { status: 500 })
  }
}
