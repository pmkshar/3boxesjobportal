/**
 * Stripe Webhook Handler
 *
 * Processes Stripe webhook events:
 * - checkout.session.completed → Create/activate subscription
 * - customer.subscription.updated → Update subscription status
 * - customer.subscription.deleted → Cancel subscription
 * - invoice.payment_failed → Mark subscription as past_due
 */

import { getStripeClient, Stripe } from './client'
import { db } from '@/lib/db'

// ─── Webhook Secret ─────────────────────────────────────────────────

function getWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    throw new Error('STRIPE_WEBHOOK_SECRET is not set')
  }
  return secret
}

// ─── Verify Webhook Signature ───────────────────────────────────────

export function verifyWebhookSignature(
  payload: string | Buffer,
  signature: string
): Stripe.Event {
  const stripe = getStripeClient()
  const secret = getWebhookSecret()

  const event = stripe.webhooks.constructEvent(
    payload,
    signature,
    secret
  )

  return event
}

// ─── Handle Webhook Event ───────────────────────────────────────────

export async function handleWebhookEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed':
      await handleCheckoutCompleted(event.data.object as Stripe.Checkout.Session)
      break

    case 'customer.subscription.updated':
      await handleSubscriptionUpdated(event.data.object as Stripe.Subscription)
      break

    case 'customer.subscription.deleted':
      await handleSubscriptionDeleted(event.data.object as Stripe.Subscription)
      break

    case 'invoice.payment_failed':
      await handlePaymentFailed(event.data.object as Stripe.Invoice)
      break

    default:
      console.log(`Unhandled Stripe event type: ${event.type}`)
  }
}

// ─── Type-safe property accessors ────────────────────────────────────

function getSubscriptionPeriodStart(sub: Stripe.Subscription): number {
  // Stripe SDK types vary across versions; access via any for compatibility
  return (sub as any).current_period_start ?? 0
}

function getSubscriptionPeriodEnd(sub: Stripe.Subscription): number {
  return (sub as any).current_period_end ?? 0
}

function getSubscriptionCancelAtPeriodEnd(sub: Stripe.Subscription): boolean {
  return (sub as any).cancel_at_period_end ?? false
}

function getInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const sub = (invoice as any).subscription
  return typeof sub === 'string' ? sub : sub?.id ?? null
}

// ─── Checkout Session Completed ─────────────────────────────────────

async function handleCheckoutCompleted(session: Stripe.Checkout.Session) {
  const userId = session.metadata?.userId
  const planId = session.metadata?.planId

  if (!userId || !planId) {
    console.error('Missing userId or planId in checkout session metadata')
    return
  }

  const stripeSubscriptionId = typeof session.subscription === 'string'
    ? session.subscription
    : session.subscription?.id

  const stripeCustomerId = typeof session.customer === 'string'
    ? session.customer
    : session.customer?.id

  if (!stripeSubscriptionId) {
    console.error('No subscription ID in checkout session')
    return
  }

  // Fetch subscription details from Stripe
  const stripe = getStripeClient()
  const stripeSub = await stripe.subscriptions.retrieve(stripeSubscriptionId)

  const periodStart = getSubscriptionPeriodStart(stripeSub)
  const periodEnd = getSubscriptionPeriodEnd(stripeSub)

  // Create or update subscription in database
  await db.subscription.upsert({
    where: { userId },
    create: {
      userId,
      planId,
      status: stripeSub.status === 'trialing' ? 'trialing' : 'active',
      currentPeriodStart: new Date(periodStart * 1000),
      currentPeriodEnd: new Date(periodEnd * 1000),
      stripeCustomerId: stripeCustomerId || undefined,
      stripeSubscriptionId,
    },
    update: {
      planId,
      status: stripeSub.status === 'trialing' ? 'trialing' : 'active',
      currentPeriodStart: new Date(periodStart * 1000),
      currentPeriodEnd: new Date(periodEnd * 1000),
      stripeCustomerId: stripeCustomerId || undefined,
      stripeSubscriptionId,
      cancelAtPeriodEnd: false,
    },
  })

  console.log(`Subscription activated for user ${userId}, plan ${planId}`)
}

// ─── Subscription Updated ──────────────────────────────────────────

async function handleSubscriptionUpdated(stripeSub: Stripe.Subscription) {
  const stripeSubscriptionId = stripeSub.id

  const existing = await db.subscription.findFirst({
    where: { stripeSubscriptionId },
  })

  if (!existing) {
    console.error(`No subscription found for Stripe ID: ${stripeSubscriptionId}`)
    return
  }

  const periodStart = getSubscriptionPeriodStart(stripeSub)
  const periodEnd = getSubscriptionPeriodEnd(stripeSub)

  await db.subscription.update({
    where: { id: existing.id },
    data: {
      status: mapStripeStatus(stripeSub.status),
      currentPeriodStart: new Date(periodStart * 1000),
      currentPeriodEnd: new Date(periodEnd * 1000),
      cancelAtPeriodEnd: getSubscriptionCancelAtPeriodEnd(stripeSub),
    },
  })

  console.log(`Subscription ${existing.id} updated: status=${stripeSub.status}`)
}

// ─── Subscription Deleted ──────────────────────────────────────────

async function handleSubscriptionDeleted(stripeSub: Stripe.Subscription) {
  const stripeSubscriptionId = stripeSub.id

  const existing = await db.subscription.findFirst({
    where: { stripeSubscriptionId },
  })

  if (!existing) {
    console.error(`No subscription found for Stripe ID: ${stripeSubscriptionId}`)
    return
  }

  await db.subscription.update({
    where: { id: existing.id },
    data: {
      status: 'canceled',
      cancelAtPeriodEnd: false,
    },
  })

  console.log(`Subscription ${existing.id} canceled`)
}

// ─── Payment Failed ────────────────────────────────────────────────

async function handlePaymentFailed(invoice: Stripe.Invoice) {
  const stripeSubscriptionId = getInvoiceSubscriptionId(invoice)

  if (!stripeSubscriptionId) return

  const existing = await db.subscription.findFirst({
    where: { stripeSubscriptionId },
  })

  if (!existing) return

  await db.subscription.update({
    where: { id: existing.id },
    data: {
      status: 'past_due',
    },
  })

  console.log(`Subscription ${existing.id} marked as past_due due to payment failure`)
}

// ─── Helpers ────────────────────────────────────────────────────────

function mapStripeStatus(status: Stripe.Subscription.Status): string {
  const statusMap: Record<string, string> = {
    active: 'active',
    past_due: 'past_due',
    canceled: 'canceled',
    trialing: 'trialing',
    incomplete: 'past_due',
    incomplete_expired: 'canceled',
    paused: 'past_due',
    unpaid: 'past_due',
  }
  return statusMap[status] || 'active'
}
