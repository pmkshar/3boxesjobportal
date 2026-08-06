import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { analyzeSkillGaps } from '@/lib/ai/skill-gap-analyzer'
import type { SkillGapInput } from '@/lib/ai/skill-gap-analyzer'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<SkillGapInput>(request)
  if (error) return error

  if (!data?.targetRole) {
    return NextResponse.json(
      { error: 'targetRole is required.' },
      { status: 400 }
    )
  }

  if (!data?.currentSkills?.length) {
    return NextResponse.json(
      { error: 'currentSkills array must not be empty.' },
      { status: 400 }
    )
  }

  try {
    const result = await analyzeSkillGaps(data)
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
