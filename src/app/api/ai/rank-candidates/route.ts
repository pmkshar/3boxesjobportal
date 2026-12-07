import { NextRequest, NextResponse } from 'next/server'
import { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from '@/lib/ai/route-helpers'
import { getAuthUser } from '@/lib/auth-helpers'
import { companyApprovalGate } from '@/lib/company-verification'
import { rankCandidates } from '@/lib/ai/candidate-ranker'
import type { JobDetails, CandidateProfile } from '@/lib/ai/candidate-ranker'

export async function POST(request: NextRequest) {
  const auth = await validateAuth(request)
  if (!auth.authorized) return auth.error!

  // Compliance gate: an unapproved company cannot run AI ranking on candidates.
  const viewer = await getAuthUser(request)
  if (viewer) {
    const approvalGate = await companyApprovalGate(viewer)
    if (approvalGate) return approvalGate
  }

  const rateLimitError = checkAiRateLimit(request)
  if (rateLimitError) return rateLimitError

  const { data, error } = await parseJsonBody<{ job: JobDetails; candidates: CandidateProfile[] }>(request)
  if (error) return error

  if (!data?.job?.title) {
    return NextResponse.json(
      { error: 'job.title is required.' },
      { status: 400 }
    )
  }

  if (!data?.candidates?.length) {
    return NextResponse.json(
      { error: 'candidates array must not be empty.' },
      { status: 400 }
    )
  }

  try {
    const result = await rankCandidates(data.job, data.candidates)
    return NextResponse.json({ success: true, data: result })
  } catch (err) {
    return aiErrorResponse(err)
  }
}
