import { NextRequest, NextResponse } from 'next/server'
import { getCurrentSubscription, PLAN_DEFINITIONS } from '@/lib/stripe/plans'

/**
 * GET /api/subscriptions/verify
 * Verify subscription status and check limits
 * Query params: userId, limitType (maxJobs|maxRecruiters|maxApplications|maxInterviews), currentCount
 */
export async function GET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')
  const limitType = request.nextUrl.searchParams.get('limitType') as keyof {
    maxJobs: number
    maxRecruiters: number
    maxApplications: number
    maxInterviews: number
  } | null
  const currentCount = parseInt(request.nextUrl.searchParams.get('currentCount') || '0', 10)

  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 })
  }

  try {
    const subscription = await getCurrentSubscription(userId)

    // Determine plan limits
    let limits: { maxJobs: number; maxRecruiters: number; maxApplications: number; maxInterviews: number }
    let planName = 'Free'
    let planKey = 'free'

    if (subscription && subscription.status !== 'canceled') {
      limits = subscription.plan.limits
        ? JSON.parse(subscription.plan.limits)
        : PLAN_DEFINITIONS.free.limits
      planName = subscription.plan.name
      planKey = subscription.plan.id.replace('plan-', '')
    } else {
      limits = PLAN_DEFINITIONS.free.limits
    }

    // If checking a specific limit
    if (limitType) {
      const maxAllowed = limits[limitType]
      const isUnlimited = maxAllowed === -1
      const isWithinLimit = isUnlimited || currentCount < maxAllowed

      return NextResponse.json({
        success: true,
        data: {
          planName,
          planKey,
          limitType,
          maxAllowed: isUnlimited ? Infinity : maxAllowed,
          currentCount,
          isWithinLimit,
          isUnlimited,
          subscriptionStatus: subscription?.status || 'free',
        },
      })
    }

    // Return all limits
    return NextResponse.json({
      success: true,
      data: {
        planName,
        planKey,
        limits,
        subscriptionStatus: subscription?.status || 'free',
        currentPeriodEnd: subscription?.currentPeriodEnd,
        cancelAtPeriodEnd: subscription?.cancelAtPeriodEnd || false,
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to verify subscription'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
