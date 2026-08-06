import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { evaluateInterviewAnswer } from '@/lib/ai/interview-evaluator'
import type { InterviewEvaluationInput } from '@/lib/ai/interview-evaluator'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<InterviewEvaluationInput>(request)
  if (error) return error

  if (!data?.question || !data?.answer) {
    return NextResponse.json(
      { error: 'question and answer are required.' },
      { status: 400 }
    )
  }

  try {
    const result = await evaluateInterviewAnswer({
      question: data.question,
      answer: data.answer,
      jobRole: data.jobRole || 'Software Engineer',
      difficulty: data.difficulty || 'mid',
      category: data.category,
    })
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
