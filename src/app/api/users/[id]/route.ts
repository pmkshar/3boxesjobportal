/**
 * Single user administration
 *
 *   GET    /api/users/{id}   full user record incl. profile ids (administrators)
 *   DELETE /api/users/{id}   permanently remove a user and their cascaded records
 *
 * DELETE guards: an administrator cannot delete themselves, cannot delete the last
 * active administrator, and only a SUPER_ADMIN can remove a SUPER_ADMIN. Prisma
 * cascade rules take care of profiles; if the user owns a corporate profile the
 * response reports it (its jobs are removed with it) so the caller knows the blast
 * radius before confirming.
 *
 * Auth: Bearer access token of an administrator (SUPER_ADMIN / ADMIN).
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'
import { PUBLIC_USER_FIELDS } from '@/lib/db-adapter'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

type Params = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const user = await db.user.findUnique({
      where: { id },
      select: {
        ...PUBLIC_USER_FIELDS,
        isActive: true,
        emailVerified: true,
        createdAt: true,
        lastLoginAt: true,
        mustChangePassword: true,
        jobSeekerProfile: true,
        corporateProfile: { select: { id: true, companyName: true } },
        recruiterProfile: { select: { id: true } },
        applications: {
          take: 10,
          orderBy: { appliedDate: 'desc' },
          select: {
            id: true,
            status: true,
            appliedDate: true,
            aiMatchScore: true,
            job: {
              select: {
                id: true, title: true, location: true, jobType: true,
                corporate: { select: { companyName: true } },
              },
            },
          },
        },
        resumes: {
          take: 5,
          orderBy: { updatedAt: 'desc' },
          select: {
            id: true, title: true, updatedAt: true, template: true,
            education: true, experience: true, certifications: true, summary: true,
            pdfUrl: true, fileName: true, fileType: true, uploadSource: true,
          },
        },
        _count: { select: { applications: true, savedJobs: true, resumes: true } },
      },
    })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })
    return NextResponse.json({ user }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/users/{id}] GET failed:', error)
    return NextResponse.json({ error: 'Failed to load the user. Please try again in a moment.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const { id } = await params
  if (id === auth.userId) return forbidden('You cannot delete your own account')

  try {
    const user = await db.user.findUnique({
      where: { id },
      select: {
        id: true, email: true, name: true, role: true, isActive: true,
        corporateProfile: { select: { id: true, companyName: true, _count: { select: { jobs: true } } } },
        recruiterProfile: { select: { id: true } },
        jobSeekerProfile: { select: { id: true } },
      },
    })
    if (!user) return NextResponse.json({ error: 'User not found' }, { status: 404 })

    const isAdminRole = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN'
    if (user.role === 'SUPER_ADMIN' && auth.role !== 'SUPER_ADMIN') {
      return forbidden('Only a SUPER_ADMIN can remove another SUPER_ADMIN')
    }

    if (isAdminRole && user.isActive) {
      const activeAdmins = await db.user.count({
        where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, isActive: true, id: { not: id } },
      })
      if (activeAdmins === 0) {
        return forbidden('This is the last active administrator — promote another admin first')
      }
    }

    await db.user.delete({ where: { id } })

    return NextResponse.json({
      deleted: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        corporateProfile: user.corporateProfile
          ? { id: user.corporateProfile.id, companyName: user.corporateProfile.companyName, jobsRemoved: user.corporateProfile._count.jobs }
          : null,
      },
      message: 'User deleted. Profiles and owned records were removed with them.',
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('[api/users/{id}] DELETE failed:', error)
    return NextResponse.json({ error: 'Failed to delete the user. Please try again in a moment.' }, { status: 500 })
  }
}
