import { NextRequest, NextResponse } from 'next/server'
import { getPlansFromDB, syncPlansToDatabase, PLAN_DEFINITIONS } from '@/lib/stripe/plans'

/**
 * GET /api/subscriptions/plans
 * List all available subscription plans
 */
export async function GET(request: NextRequest) {
  try {
    // Try to get plans from database, sync if none exist
    let plans = await getPlansFromDB()

    if (!plans.length) {
      await syncPlansToDatabase()
      plans = await getPlansFromDB()
    }

    // Merge with local definitions for richer data
    const enrichedPlans = plans.map((plan) => {
      const key = plan.id.replace('plan-', '')
      const definition = PLAN_DEFINITIONS[key]
      return {
        ...plan,
        features: JSON.parse(plan.features),
        limits: plan.limits ? JSON.parse(plan.limits) : null,
        popular: definition?.popular || false,
        planKey: key,
      }
    })

    return NextResponse.json({ success: true, data: enrichedPlans })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load plans'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
