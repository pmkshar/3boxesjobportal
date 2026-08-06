import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { parseResume } from '@/lib/ai/resume-parser'

export async function POST(request: NextRequest) {
  // Auth check
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  // Rate limit
  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  // Parse body
  const { data, error } = await parseJsonBody<{ resumeText: string }>(request)
  if (error) return error

  if (!data?.resumeText?.trim()) {
    return NextResponse.json(
      { error: 'resumeText is required.' },
      { status: 400 }
    )
  }

  try {
    const result = await parseResume(data.resumeText)
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
