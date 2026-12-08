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

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' }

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

/**
 * DELETE /api/admin/companies/[id]
 *
 * Removes exactly ONE company: the corporateProfile and — when an account
 * exists — its owning user, whose remaining rows cascade. Every delete is
 * scoped to ids read inside the same transaction for this single profile,
 * so no other company's data can ever be touched. Orphaned profiles
 * (dataset imports whose user row no longer exists) are removed as a
 * profile alone. The response reports what was removed and how many
 * companies remain, so the admin UI can show the delete's exact scope.
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth
  const { id } = await params

  try {
    const result = await db.$transaction(async (tx) => {
      const profile = await tx.corporateProfile.findUnique({
        where: { id },
        select: {
          id: true,
          companyName: true,
          userId: true,
          jobs: { select: { id: true } },
          documents: { select: { id: true } },
        },
      })
      if (!profile) return null
      // Second query instead of a relation join: an orphaned profile (import
      // leftover with no user row) would make the join throw.
      const owner = await tx.user.findUnique({
        where: { id: profile.userId },
        select: { id: true, email: true },
      })

      const jobIds = profile.jobs.map((job) => job.id)
      let applications = 0
      let savedJobs = 0
      let interviews = 0
      let offers = 0
      if (jobIds.length > 0) {
        // Interviews and offers hang off applications, so scope them by the
        // application ids of this company's jobs before removing the jobs.
        const applicationIds = (
          await tx.application.findMany({ where: { jobId: { in: jobIds } }, select: { id: true } })
        ).map((application) => application.id)
        if (applicationIds.length > 0) {
          interviews = (await tx.interview.deleteMany({ where: { applicationId: { in: applicationIds } } })).count
          offers = (await tx.offer.deleteMany({ where: { applicationId: { in: applicationIds } } })).count
        }
        applications = (await tx.application.deleteMany({ where: { jobId: { in: jobIds } } })).count
        savedJobs = (await tx.savedJob.deleteMany({ where: { jobId: { in: jobIds } } })).count
        await tx.job.deleteMany({ where: { id: { in: jobIds } } })
      }
      const documents = (await tx.companyDocument.deleteMany({ where: { corporateId: profile.id } })).count
      await tx.corporateProfile.delete({ where: { id: profile.id } })

      let userEmail: string | null = null
      if (owner) {
        userEmail = owner.email
        // Everything else owned by the account (notifications, tickets,
        // sessions…) follows the schema's ON DELETE CASCADE rules.
        await tx.user.delete({ where: { id: owner.id } })
      }

      const remaining = await tx.corporateProfile.count()
      return {
        companyName: profile.companyName,
        userEmail,
        jobs: jobIds.length,
        applications,
        savedJobs,
        interviews,
        offers,
        documents,
        remaining,
      }
    })

    if (!result) return NextResponse.json({ error: 'Company not found' }, { status: 404 })

    const scope = [
      `${result.jobs} job${result.jobs === 1 ? '' : 's'}`,
      `${result.applications} application${result.applications === 1 ? '' : 's'}`,
      `${result.documents} document${result.documents === 1 ? '' : 's'}`,
    ].join(', ')
    return NextResponse.json({
      ok: true,
      deleted: result,
      message: `${result.companyName} was deleted — removed ${scope}. ${result.remaining} companies remain.`,
    }, { headers: NO_STORE_HEADERS })
  } catch (error) {
    console.error('[admin/companies/{id}] DELETE failed:', error)
    return NextResponse.json({ error: 'The company could not be deleted. Please try again in a moment.' }, { status: 500 })
  }
}
