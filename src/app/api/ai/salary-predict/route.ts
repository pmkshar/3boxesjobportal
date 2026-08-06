import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { predictSalary } from '@/lib/ai/salary-predictor'
import type { SalaryPredictInput } from '@/lib/ai/salary-predictor'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<SalaryPredictInput>(request)
  if (error) return error

  if (!data?.role && !data?.skills?.length) {
    return NextResponse.json(
      { error: 'At least role or skills must be provided.' },
      { status: 400 }
    )
  }

  try {
    const result = await predictSalary(data)
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
