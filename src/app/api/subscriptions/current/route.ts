import { NextRequest, NextResponse } from 'next/server'
import { getCurrentSubscription, syncPlansToDatabase, PLAN_DEFINITIONS } from '@/lib/stripe/plans'
import { getStripeClient } from '@/lib/stripe/client'

/**
 * GET /api/subscriptions/current
 * Get the current user's subscription status
 */
export async function GET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId')

  if (!userId) {
    return NextResponse.json({ error: 'userId is required' }, { status: 400 })
  }

  try {
    const subscription = await getCurrentSubscription(userId)

    if (!subscription) {
      // No subscription = Free plan
      const freePlan = PLAN_DEFINITIONS.free
      return NextResponse.json({
        success: true,
        data: {
          plan: {
            name: freePlan.name,
            price: freePlan.price,
            features: freePlan.features,
            limits: freePlan.limits,
          },
          status: 'active',
          planKey: 'free',
        },
      })
    }

    return NextResponse.json({
      success: true,
      data: {
        id: subscription.id,
        plan: {
          ...subscription.plan,
          features: JSON.parse(subscription.plan.features),
          limits: subscription.plan.limits ? JSON.parse(subscription.plan.limits) : null,
        },
        status: subscription.status,
        currentPeriodStart: subscription.currentPeriodStart,
        currentPeriodEnd: subscription.currentPeriodEnd,
        cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
        planKey: subscription.plan.id.replace('plan-', ''),
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to get subscription'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

/**
 * POST /api/subscriptions/current
 * Create a Stripe Checkout Session for subscription
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { userId, planKey, interval = 'monthly' } = body

    if (!userId || !planKey) {
      return NextResponse.json(
        { error: 'userId and planKey are required' },
        { status: 400 }
      )
    }

    // Enterprise requires custom checkout
    if (planKey === 'enterprise') {
      return NextResponse.json({
        success: true,
        data: {
          type: 'contact_sales',
          message: 'Please contact our sales team for Enterprise pricing.',
        },
      })
    }

    // Free plan doesn't need checkout
    if (planKey === 'free') {
      return NextResponse.json({
        success: true,
        data: {
          type: 'free',
          message: 'Free plan activated.',
        },
      })
    }

    const plan = PLAN_DEFINITIONS[planKey]
    if (!plan) {
      return NextResponse.json({ error: 'Invalid plan key' }, { status: 400 })
    }

    // Ensure plans are synced to DB
    await syncPlansToDatabase()

    const stripe = getStripeClient()

    // Determine price
    let price = plan.price
    if (interval === 'yearly') {
      price = Math.round(plan.price * 12 * 0.8) // 20% annual discount
    }

    // Create or retrieve Stripe customer
    const existingSub = await getCurrentSubscription(userId)
    let customerId = existingSub?.stripeCustomerId

    if (!customerId) {
      const customer = await stripe.customers.create({
        metadata: { userId },
      })
      customerId = customer.id
    }

    // Create Checkout Session
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency: plan.currency === 'inr' ? 'inr' : 'usd',
            product_data: {
              name: `3Boxes ${plan.name} Plan`,
              description: interval === 'yearly'
                ? `${plan.name} plan (Annual - 20% off)`
                : `${plan.name} plan (Monthly)`,
            },
            unit_amount: price * 100, // paise
            recurring: {
              interval: interval === 'yearly' ? 'year' : 'month',
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${process.env.NEXT_PUBLIC_APP_URL}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/?checkout=canceled`,
      metadata: {
        userId,
        planId: `plan-${planKey}`,
        planKey,
        interval,
      },
    })

    return NextResponse.json({
      success: true,
      data: {
        type: 'checkout',
        sessionId: session.id,
        url: session.url,
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create checkout session'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
