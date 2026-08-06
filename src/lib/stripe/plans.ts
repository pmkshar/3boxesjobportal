/**
 * Subscription Plan Definitions & Stripe Sync
 *
 * Defines the 4 subscription tiers and provides utilities
 * to sync plan definitions with both the database and Stripe.
 */

import { db } from '@/lib/db'
import { getStripeClient, Stripe } from './client'

// ─── Plan Definitions ───────────────────────────────────────────────

export interface PlanDefinition {
  name: string
  price: number
  currency: string
  interval: 'monthly' | 'quarterly' | 'yearly'
  features: string[]
  limits: {
    maxJobs: number
    maxRecruiters: number
    maxApplications: number
    maxInterviews: number
  }
  popular?: boolean
}

export const PLAN_DEFINITIONS: Record<string, PlanDefinition> = {
  free: {
    name: 'Free',
    price: 0,
    currency: 'inr',
    interval: 'monthly',
    features: [
      'Up to 3 job postings',
      '50 applications per month',
      'Basic resume screening',
      'Email support',
    ],
    limits: {
      maxJobs: 3,
      maxRecruiters: 1,
      maxApplications: 50,
      maxInterviews: 10,
    },
  },
  starter: {
    name: 'Starter',
    price: 999,
    currency: 'inr',
    interval: 'monthly',
    features: [
      'Up to 15 job postings',
      '200 applications per month',
      'AI resume screening',
      'AI candidate ranking',
      'Interview scheduling',
      'Priority email support',
    ],
    limits: {
      maxJobs: 15,
      maxRecruiters: 3,
      maxApplications: 200,
      maxInterviews: 50,
    },
  },
  professional: {
    name: 'Professional',
    price: 4999,
    currency: 'inr',
    interval: 'monthly',
    popular: true,
    features: [
      'Unlimited job postings',
      'Unlimited applications',
      'Advanced AI resume screening',
      'AI candidate ranking & matching',
      'Bulk resume upload & parsing',
      'Interview scheduling & management',
      'Analytics & insights dashboard',
      'Team collaboration (up to 10)',
      'Priority phone & email support',
    ],
    limits: {
      maxJobs: -1, // unlimited
      maxRecruiters: 10,
      maxApplications: -1, // unlimited
      maxInterviews: -1, // unlimited
    },
  },
  enterprise: {
    name: 'Enterprise',
    price: 0, // custom pricing
    currency: 'inr',
    interval: 'monthly',
    features: [
      'Everything in Professional',
      'Custom AI model training',
      'Dedicated account manager',
      'SSO & advanced security',
      'Custom integrations (ATS, HRIS)',
      'Unlimited team members',
      'SLA guarantee (99.9%)',
      'On-premise deployment option',
      '24/7 dedicated support',
    ],
    limits: {
      maxJobs: -1,
      maxRecruiters: -1,
      maxApplications: -1,
      maxInterviews: -1,
    },
  },
}

// Annual pricing (20% discount)
export function getAnnualPrice(monthlyPrice: number): number {
  return Math.round(monthlyPrice * 12 * 0.8) // 20% annual discount
}

// ─── Sync Plans to Database ─────────────────────────────────────────

export async function syncPlansToDatabase(): Promise<void> {
  for (const [key, plan] of Object.entries(PLAN_DEFINITIONS)) {
    await db.subscriptionPlan.upsert({
      where: { id: `plan-${key}` },
      create: {
        id: `plan-${key}`,
        name: plan.name,
        price: plan.price,
        currency: plan.currency,
        interval: plan.interval,
        features: JSON.stringify(plan.features),
        limits: JSON.stringify(plan.limits),
        isActive: true,
      },
      update: {
        name: plan.name,
        price: plan.price,
        currency: plan.currency,
        interval: plan.interval,
        features: JSON.stringify(plan.features),
        limits: JSON.stringify(plan.limits),
        isActive: true,
      },
    })
  }
}

// ─── Sync Plans to Stripe ───────────────────────────────────────────

export async function syncPlansToStripe(): Promise<Record<string, string>> {
  const stripe = getStripeClient()
  const priceMap: Record<string, string> = {}

  // Ensure a product exists
  let product: { id: string }
  try {
    const products = await stripe.products.list({ limit: 1 })
    const existing = products.data.find((p) => p.name === '3Boxes Job Portal')
    if (existing) {
      product = existing
    } else {
      product = await stripe.products.create({
        name: '3Boxes Job Portal',
        description: 'AI-powered recruitment platform subscription',
      })
    }
  } catch (err) {
    console.error('Failed to create/find Stripe product:', err)
    throw err
  }

  for (const [key, plan] of Object.entries(PLAN_DEFINITIONS)) {
    if (plan.price === 0) {
      // Free or Enterprise (custom) — skip Stripe price creation
      priceMap[key] = ''
      continue
    }

    try {
      // Create a Stripe Price for this plan
      const stripePrice = await stripe.prices.create({
        product: product.id,
        unit_amount: plan.price * 100, // Stripe expects amount in paise/cents
        currency: plan.currency === 'inr' ? 'inr' : 'usd',
        recurring: {
          interval: (plan.interval === 'monthly' ? 'month' : plan.interval === 'quarterly' ? 'quarter' : 'year') as Stripe.PriceCreateParams.Recurring.Interval,
        },
        metadata: {
          planKey: key,
          planName: plan.name,
        },
      })

      priceMap[key] = stripePrice.id

      // Update database with Stripe price ID
      await db.subscriptionPlan.update({
        where: { id: `plan-${key}` },
        data: { stripePriceId: stripePrice.id },
      })
    } catch (err) {
      console.error(`Failed to create Stripe price for ${key}:`, err)
    }
  }

  return priceMap
}

// ─── Get Plan from DB ────────────────────────────────────────────────

export async function getPlansFromDB() {
  return db.subscriptionPlan.findMany({
    where: { isActive: true },
    orderBy: { price: 'asc' },
  })
}

export async function getCurrentSubscription(userId: string) {
  return db.subscription.findUnique({
    where: { userId },
    include: { plan: true },
  })
}
