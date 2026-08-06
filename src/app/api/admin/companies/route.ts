import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'

// GET /api/admin/companies - List companies with verification status filter
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url)
    const status = searchParams.get('status') || 'all'
    const search = searchParams.get('search') || ''

    const where: any = {}

    if (status === 'pending') {
      where.isVerified = false
    } else if (status === 'verified') {
      where.isVerified = true
    } else if (status === 'rejected') {
      // Companies that were rejected - we use a convention:
      // isVerified = false AND description contains "[REJECTED]"
      // For simplicity, we'll just return unverified ones for "rejected"
      where.isVerified = false
      where.description = { contains: '[REJECTED]' }
    }

    if (search) {
      where.OR = [
        { companyName: { contains: search } },
        { industry: { contains: search } },
        { location: { contains: search } },
      ]
    }

    const companies = await db.corporateProfile.findMany({
      where,
      include: {
        user: {
          select: { id: true, name: true, email: true, phone: true, avatar: true, createdAt: true }
        },
        jobs: {
          select: { id: true, title: true, status: true },
          take: 5,
        }
      },
      orderBy: { createdAt: 'desc' },
    })

    const total = await db.corporateProfile.count({ where })
    const pending = await db.corporateProfile.count({ where: { isVerified: false } })
    const verified = await db.corporateProfile.count({ where: { isVerified: true } })

    return NextResponse.json({
      companies,
      stats: { total, pending, verified },
    })
  } catch (error: any) {
    console.error('[admin/companies] GET error:', error)
    return NextResponse.json({ error: error.message || 'Failed to fetch companies' }, { status: 500 })
  }
}

// PUT /api/admin/companies - Update verification status
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json()
    const { companyId, action, notes, reason } = body

    if (!companyId || !action) {
      return NextResponse.json({ error: 'companyId and action are required' }, { status: 400 })
    }

    const company = await db.corporateProfile.findUnique({
      where: { id: companyId },
      include: { user: { select: { id: true, name: true, email: true } } },
    })

    if (!company) {
      return NextResponse.json({ error: 'Company not found' }, { status: 404 })
    }

    if (action === 'approve') {
      const updated = await db.corporateProfile.update({
        where: { id: companyId },
        data: {
          isVerified: true,
          description: company.description?.replace('[REJECTED]', '').trim() || company.description,
        },
      })

      // Create notification for company user
      await db.notification.create({
        data: {
          userId: company.userId,
          title: 'Company Verified!',
          message: `Congratulations! ${company.companyName} has been verified on 3 Boxes Jobs.${notes ? ` Admin notes: ${notes}` : ''}`,
          type: 'success',
        },
      })

      return NextResponse.json({ company: updated, message: 'Company approved successfully' })
    }

    if (action === 'reject') {
      if (!reason) {
        return NextResponse.json({ error: 'Reason is required for rejection' }, { status: 400 })
      }

      const updated = await db.corporateProfile.update({
        where: { id: companyId },
        data: {
          isVerified: false,
          description: `${company.description || ''} [REJECTED: ${reason}]`.trim(),
        },
      })

      await db.notification.create({
        data: {
          userId: company.userId,
          title: 'Verification Update',
          message: `Your company ${company.companyName} verification was not approved. Reason: ${reason}`,
          type: 'warning',
        },
      })

      return NextResponse.json({ company: updated, message: 'Company rejected' })
    }

    if (action === 'request_info') {
      await db.notification.create({
        data: {
          userId: company.userId,
          title: 'Additional Information Required',
          message: `We need more information to verify ${company.companyName}.${notes ? ` Requested: ${notes}` : ''}`,
          type: 'info',
        },
      })

      return NextResponse.json({ message: 'Info request sent to company' })
    }

    return NextResponse.json({ error: 'Invalid action. Use: approve, reject, request_info' }, { status: 400 })
  } catch (error: any) {
    console.error('[admin/companies] PUT error:', error)
    return NextResponse.json({ error: error.message || 'Failed to update company' }, { status: 500 })
  }
}
