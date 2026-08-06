import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { evaluateJobFit } from '@/lib/ai/job-fit-evaluator'
import type { CandidateProfile } from '@/lib/ai/job-fit-evaluator'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<{ candidateProfile: CandidateProfile; jobDescription: string }>(request)
  if (error) return error

  if (!data?.candidateProfile) {
    return NextResponse.json(
      { error: 'candidateProfile is required.' },
      { status: 400 }
    )
  }

  if (!data?.jobDescription?.trim()) {
    return NextResponse.json(
      { error: 'jobDescription is required.' },
      { status: 400 }
    )
  }

  try {
    const result = await evaluateJobFit(data.candidateProfile, data.jobDescription)
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
