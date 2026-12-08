/**
 * Stripe Client Initialization
 *
 * Initializes the Stripe SDK with the secret key from env.
 * Only used on the server side.
 */

import Stripe from 'stripe'

let stripeClient: Stripe | null = null

export function getStripeClient(): Stripe {
  if (stripeClient) return stripeClient

  const secretKey = process.env.STRIPE_SECRET_KEY
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY is not set in environment variables')
  }

  stripeClient = new Stripe(secretKey, {
    apiVersion: '2026-08-26.dahlia',
    typescript: true,
  })

  return stripeClient
}

export { Stripe }
