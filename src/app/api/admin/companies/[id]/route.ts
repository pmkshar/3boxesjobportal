/**
 * Admin — single company (CorporateProfile) management.
 *
 *   PATCH  /api/admin/companies/[id]   { companyName?, companyLogo?, industry?,
 *           companySize?, website?, description?, location?, foundedYear?,
 *           linkedInUrl?, contactEmail?, contactPhone?, isVerified? }
 *
 * The super admin corrects the company overview / info that the public
 * "Find Jobs" pages render from these fields.
 * Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const SIZE_OPTIONS = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+']

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  const body = await request.json().catch(() => ({}))
  const data: Record<string, unknown> = {}

  if (typeof body.companyName === 'string' && body.companyName.trim()) data.companyName = body.companyName.trim().slice(0, 200)
  if (body.companyLogo !== undefined) data.companyLogo = body.companyLogo === null ? null : String(body.companyLogo).slice(0, 500)
  if (body.industry !== undefined) data.industry = body.industry === null ? null : String(body.industry).slice(0, 120)
  if (body.companySize !== undefined) {
    if (body.companySize === null || body.companySize === '') data.companySize = null
    else if (SIZE_OPTIONS.includes(String(body.companySize))) data.companySize = String(body.companySize)
    else return NextResponse.json({ error: 'That company size is not one of the standard options' }, { status: 400 })
  }
  if (body.website !== undefined) data.website = body.website === null ? null : String(body.website).slice(0, 300)
  if (body.description !== undefined) data.description = body.description === null ? null : String(body.description).slice(0, 5000)
  if (body.location !== undefined) data.location = body.location === null ? null : String(body.location).slice(0, 200)
  if (body.foundedYear !== undefined) data.foundedYear = body.foundedYear === null ? null : Math.min(2100, Math.max(1800, Number(body.foundedYear) || 0)) || null
  if (body.linkedInUrl !== undefined) data.linkedInUrl = body.linkedInUrl === null ? null : String(body.linkedInUrl).slice(0, 300)
  if (body.contactEmail !== undefined) data.contactEmail = body.contactEmail === null ? null : String(body.contactEmail).slice(0, 200)
  if (body.contactPhone !== undefined) data.contactPhone = body.contactPhone === null ? null : String(body.contactPhone).slice(0, 40)
  if (body.isVerified !== undefined) data.isVerified = Boolean(body.isVerified)

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 })
  }

  try {
    const company = await db.corporateProfile.update({ where: { id }, data })
    return NextResponse.json({ ok: true, company, message: 'Company details updated.' })
  } catch (error) {
    console.error('[admin/companies] Update failed:', error)
    return NextResponse.json({ error: 'Could not update the company' }, { status: 500 })
  }
}
