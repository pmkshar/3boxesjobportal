import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentSubscription } from '@/lib/stripe/plans'
import { getStripeClient } from '@/lib/stripe/client'

/**
 * POST /api/subscriptions/manage
 * Manage subscription: open customer portal or cancel subscription
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { userId, action } = body

    if (!userId || !action) {
      return NextResponse.json(
        { error: 'userId and action are required' },
        { status: 400 }
      )
    }

    const subscription = await getCurrentSubscription(userId)

    if (!subscription) {
      return NextResponse.json(
        { error: 'No active subscription found' },
        { status: 404 }
      )
    }

    switch (action) {
      case 'portal': {
        // Open Stripe Customer Portal
        if (!subscription.stripeCustomerId) {
          return NextResponse.json(
            { error: 'No Stripe customer ID found' },
            { status: 400 }
          )
        }

        const stripe = getStripeClient()

        // Create or retrieve portal configuration
        const configurations = await stripe.billingPortal.configurations.list({ limit: 1 })
        let configurationId = configurations.data[0]?.id

        if (!configurationId) {
          const config = await stripe.billingPortal.configurations.create({
            business_profile: {
              headline: '3Boxes Job Portal Subscription',
            },
            features: {
              payment_method_update: { enabled: true },
              subscription_cancel: { enabled: true, mode: 'at_period_end' },
              subscription_update: { enabled: true },
              invoice_history: { enabled: true },
            },
          })
          configurationId = config.id
        }

        const session = await stripe.billingPortal.sessions.create({
          customer: subscription.stripeCustomerId,
          configuration: configurationId,
          return_url: `${process.env.NEXT_PUBLIC_APP_URL}/`,
        })

        return NextResponse.json({
          success: true,
          data: { url: session.url },
        })
      }

      case 'cancel': {
        // Cancel subscription at period end
        if (!subscription.stripeSubscriptionId) {
          return NextResponse.json(
            { error: 'No Stripe subscription ID found' },
            { status: 400 }
          )
        }

        const stripe = getStripeClient()
        await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
          cancel_at_period_end: true,
        })

        await db.subscription.update({
          where: { id: subscription.id },
          data: { cancelAtPeriodEnd: true },
        })

        return NextResponse.json({
          success: true,
          data: {
            message: 'Subscription will be canceled at the end of the billing period.',
            cancelAtPeriodEnd: true,
            currentPeriodEnd: subscription.currentPeriodEnd,
          },
        })
      }

      case 'reactivate': {
        // Reactivate a subscription that was set to cancel
        if (!subscription.stripeSubscriptionId) {
          return NextResponse.json(
            { error: 'No Stripe subscription ID found' },
            { status: 400 }
          )
        }

        const stripe = getStripeClient()
        await stripe.subscriptions.update(subscription.stripeSubscriptionId, {
          cancel_at_period_end: false,
        })

        await db.subscription.update({
          where: { id: subscription.id },
          data: { cancelAtPeriodEnd: false },
        })

        return NextResponse.json({
          success: true,
          data: { message: 'Subscription reactivated successfully.' },
        })
      }

      default:
        return NextResponse.json(
          { error: 'Invalid action. Use: portal, cancel, or reactivate' },
          { status: 400 }
        )
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to manage subscription'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
