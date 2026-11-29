/**
 * Skill assessments of the signed-in user
 *
 *   GET  /api/skills            own assessments, profile skills and stored skill score
 *        &userId=               another user's — administrators only
 *   POST /api/skills { skillName, level, source? }
 *
 * `level` (0–100) is required: the API never invents a default level for a skill.
 * Sources: self (self-rating), training, ai_assessment, interview.
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { ADMIN_ROLES, forbidden, requireAuth } from '@/lib/auth-helpers'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const SOURCES = ['self', 'training', 'ai_assessment', 'interview']

function profileSkills(skills: string | null | undefined): string[] {
  return skills ? skills.split(',').map(s => s.trim()).filter(Boolean) : []
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  const requestedUserId = request.nextUrl.searchParams.get('userId')?.trim() || ''
  const userId = requestedUserId || auth.userId
  if (userId !== auth.userId && !(ADMIN_ROLES as readonly string[]).includes(auth.role)) {
    return forbidden('You can only view your own skills')
  }

  try {
    const [assessments, profile] = await Promise.all([
      db.skillAssessment.findMany({ where: { userId }, orderBy: { assessedAt: 'desc' } }),
      db.jobSeekerProfile.findUnique({ where: { userId }, select: { skills: true, aiSkillScore: true } }),
    ])

    return NextResponse.json({
      assessments,
      profileSkills: profileSkills(profile?.skills),
      aiSkillScore: profile?.aiSkillScore || 0,
    }, { headers: NO_STORE })
  } catch (error) {
    console.error('Skills fetch error:', error)
    return NextResponse.json({ error: 'Failed to load skills. Please try again.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if (auth instanceof NextResponse) return auth

  let body: Record<string, unknown> = {}
  try {
    body = await request.json()
  } catch { /* handled below */ }

  const skillName = typeof body.skillName === 'string' ? body.skillName.trim().slice(0, 100) : ''
  if (!skillName) return NextResponse.json({ error: 'Skill name is required' }, { status: 400 })

  // Only a self-rating may be entered by hand; assessed sources are written by the AI routes.
  const source = typeof body.source === 'string' && body.source.trim() ? body.source.trim() : 'self'
  if (source !== 'self') {
    if (!(ADMIN_ROLES as readonly string[]).includes(auth.role)) {
      return forbidden('Only a self-rating can be added by hand')
    }
    if (!SOURCES.includes(source)) {
      return NextResponse.json({ error: `source must be one of: ${SOURCES.join(', ')}` }, { status: 400 })
    }
  }

  if (typeof body.level !== 'number' || !Number.isFinite(body.level) || body.level < 0 || body.level > 100) {
    return NextResponse.json({ error: 'level is required and must be between 0 and 100' }, { status: 400 })
  }

  // Users may only rate themselves; administrators may record an assessment for another user.
  const userId = typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim() : auth.userId
  if (userId !== auth.userId && !(ADMIN_ROLES as readonly string[]).includes(auth.role)) {
    return forbidden('You can only add skills to your own profile')
  }

  try {
    const [assessment, profile] = await Promise.all([
      db.skillAssessment.create({ data: { userId, skillName, level: body.level, source } }),
      db.jobSeekerProfile.findUnique({ where: { userId }, select: { skills: true } }),
    ])
    if (profile && !profileSkills(profile.skills).some(s => s.toLowerCase() === skillName.toLowerCase())) {
      await db.jobSeekerProfile.update({
        where: { userId },
        data: { skills: [...profileSkills(profile.skills), skillName].join(', ') },
      })
    }

    return NextResponse.json({ assessment, message: 'Skill added successfully' }, { status: 201 })
  } catch (error) {
    console.error('Skill create error:', error)
    return NextResponse.json({ error: 'Failed to add skill. Please try again.' }, { status: 500 })
  }
}
