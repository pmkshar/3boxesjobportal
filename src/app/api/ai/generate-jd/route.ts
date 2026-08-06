import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { generateJobDescription } from '@/lib/ai/jd-generator'
import type { JDInput } from '@/lib/ai/jd-generator'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<JDInput>(request)
  if (error) return error

  if (!data?.title) {
    return NextResponse.json(
      { error: 'title is required.' },
      { status: 400 }
    )
  }

  try {
    const result = await generateJobDescription(data)
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
