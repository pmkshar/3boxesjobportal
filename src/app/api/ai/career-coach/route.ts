import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { getCareerAdvice } from '@/lib/ai/career-coach'
import type { CareerCoachInput } from '@/lib/ai/career-coach'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<CareerCoachInput>(request)
  if (error) return error

  if (!data?.question?.trim()) {
    return NextResponse.json(
      { error: 'question is required.' },
      { status: 400 }
    )
  }

  try {
    const result = await getCareerAdvice({
      profile: data.profile || { skills: [], experience: 0 },
      question: data.question,
      context: data.context,
    })
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
