/**
 * Training courses
 *
 *   GET    /api/training?category=&level=&search=      active courses (public)
 *   POST   /api/training { courseId }                  enrol the signed-in user
 *   PUT    /api/training { enrollmentId, progress?, status? }   update own enrolment
 *   DELETE /api/training?enrollmentId=                 leave a course
 *
 * Enrolment, progress and learner counts are real rows in TrainingEnrollment. A course's
 * `rating` is 0 until learners have rated it — the API never invents one.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { forbidden, getAuthUser, unauthorized } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

const ENROLLMENT_STATUSES = ['enrolled', 'in_progress', 'completed', 'dropped']

async function courseList(where: Record<string, unknown>, viewerId?: string) {
  const courses = await db.trainingCourse.findMany({
    where,
    include: {
      _count: { select: { enrollments: true } },
      enrollments: viewerId ? { where: { userId: viewerId }, take: 1 } : false,
    },
    orderBy: [{ createdAt: 'desc' }, { title: 'asc' }],
  })
  return courses.map(({ _count, enrollments, ...course }) => ({
    ...course,
    enrollCount: _count.enrollments,
    enrollment: enrollments && enrollments.length > 0 ? enrollments[0] : null,
  }))
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const where: Record<string, unknown> = { isActive: true }
    const category = searchParams.get('category')
    const level = searchParams.get('level')
    const search = searchParams.get('search')
    if (category) where.category = category
    if (level) where.level = level
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { description: { contains: search } },
        { skills: { contains: search } },
      ]
    }

    // A signed-in viewer also learns which courses they are enrolled in.
    const viewer = await getAuthUser(request)

    return NextResponse.json({ courses: await courseList(where, viewer?.userId) }, { headers: NO_STORE })
  } catch (error) {
    console.error('Training fetch error:', error)
    return NextResponse.json({ error: 'Failed to fetch training courses. Please try again.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await getAuthUser(request)
  if (!auth) return unauthorized()

  let body: { courseId?: string } = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }
  const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : ''
  if (!courseId) {
    return NextResponse.json({ error: 'Course ID is required' }, { status: 400 })
  }

  try {
    const course = await db.trainingCourse.findUnique({ where: { id: courseId } })
    if (!course || !course.isActive) {
      return NextResponse.json({ error: 'Course not found' }, { status: 404 })
    }
    const existing = await db.trainingEnrollment.findFirst({ where: { userId: auth.userId, courseId } })
    if (existing) {
      return NextResponse.json({ error: 'You are already enrolled in this course', enrollment: existing }, { status: 409 })
    }

    const enrollment = await db.trainingEnrollment.create({ data: { userId: auth.userId, courseId, status: 'enrolled' } })
    return NextResponse.json({ enrollment, message: 'Enrolled successfully' }, { status: 201 })
  } catch (error) {
    console.error('Training enrollment error:', error)
    return NextResponse.json({ error: 'Failed to enroll. Please try again.' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  const auth = await getAuthUser(request)
  if (!auth) return unauthorized()

  let body: { enrollmentId?: string; progress?: number; status?: string } = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }
  const enrollmentId = typeof body.enrollmentId === 'string' ? body.enrollmentId.trim() : ''
  if (!enrollmentId) {
    return NextResponse.json({ error: 'Enrollment ID required' }, { status: 400 })
  }
  if (body.status && !ENROLLMENT_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
  }

  try {
    const enrollment = await db.trainingEnrollment.findUnique({ where: { id: enrollmentId } })
    if (!enrollment) {
      return NextResponse.json({ error: 'Enrollment not found' }, { status: 404 })
    }
    if (enrollment.userId !== auth.userId) {
      return forbidden('You can only update your own enrolment')
    }

    const updateData: Record<string, unknown> = {}
    if (typeof body.progress === 'number' && Number.isFinite(body.progress)) {
      updateData.progress = Math.min(Math.max(body.progress, 0), 100)
    }
    if (body.status) {
      updateData.status = body.status
      updateData.completedAt = body.status === 'completed' ? new Date() : null
    }
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ enrollment, message: 'Nothing to update' })
    }

    const updated = await db.trainingEnrollment.update({ where: { id: enrollmentId }, data: updateData })

    // Skill auto-update: completing a course adds the course's skills to the learner's
    // profile — this is what the completion toast promises, so it happens for real.
    let skillsAdded = false
    if (body.status === 'completed') {
      try {
        const course = await db.trainingCourse.findUnique({ where: { id: enrollment.courseId }, select: { skills: true } })
        const newSkills = (course?.skills || '').split(',').map(s => s.trim()).filter(Boolean)
        if (newSkills.length > 0) {
          const profile = await db.jobSeekerProfile.findUnique({ where: { userId: auth.userId } })
          if (profile) {
            const existing = (profile.skills || '').split(',').map(s => s.trim()).filter(Boolean)
            const merged = Array.from(new Set([...existing, ...newSkills])).join(', ')
            if (merged !== (profile.skills || '')) {
              await db.jobSeekerProfile.update({ where: { userId: auth.userId }, data: { skills: merged } })
              skillsAdded = true
            }
          }
        }
      } catch (skillError) {
        console.error('Skill auto-update failed:', skillError)
      }
    }

    return NextResponse.json({ enrollment: updated, skillsAdded, message: 'Enrollment updated successfully' })
  } catch (error) {
    console.error('Training update error:', error)
    return NextResponse.json({ error: 'Failed to update enrollment. Please try again.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await getAuthUser(request)
  if (!auth) return unauthorized()

  const enrollmentId = request.nextUrl.searchParams.get('enrollmentId')?.trim() || ''
  if (!enrollmentId) {
    return NextResponse.json({ error: 'Enrollment ID required' }, { status: 400 })
  }

  try {
    const enrollment = await db.trainingEnrollment.findUnique({ where: { id: enrollmentId } })
    if (!enrollment) {
      return NextResponse.json({ error: 'Enrollment not found' }, { status: 404 })
    }
    if (enrollment.userId !== auth.userId) {
      return forbidden('You can only change your own enrolment')
    }
    await db.trainingEnrollment.delete({ where: { id: enrollmentId } })
    return NextResponse.json({ message: 'You have left the course' })
  } catch (error) {
    console.error('Training leave error:', error)
    return NextResponse.json({ error: 'Failed to update enrollment. Please try again.' }, { status: 500 })
  }
}
