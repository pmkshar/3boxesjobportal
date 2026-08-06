import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { scoreResume } from '@/lib/ai/resume-scorer'
import type { ParsedResume } from '@/lib/ai/resume-parser'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<{ resumeData: ParsedResume; jobDescription?: string }>(request)
  if (error) return error

  if (!data?.resumeData) {
    return NextResponse.json(
      { error: 'resumeData is required.' },
      { status: 400 }
    )
  }

  try {
    const result = await scoreResume(data.resumeData, data.jobDescription)
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
