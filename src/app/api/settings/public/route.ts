/**
 * Public site settings — the few values the browser needs (Google Analytics Measurement ID /
 * Google tag ID, Search Console verification code, portal name, support address). No secrets,
 * no authentication.
 *
 *   GET /api/settings/public
 */

import { NextResponse } from 'next/server'
import { getPublicSettings } from '@/lib/settings'

export const dynamic = 'force-dynamic'

const CACHE_HEADERS = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' }

export async function GET() {
  try {
    return NextResponse.json(await getPublicSettings(), { headers: CACHE_HEADERS })
  } catch (error) {
    console.error('[api/settings/public] Falling back to environment variables:', error)
    return NextResponse.json(
      {
        portalName: process.env.NEXT_PUBLIC_APP_NAME || '3 Boxes Jobs',
        supportEmail: process.env.SUPPORT_EMAIL || 'support@3boxesjobs.com',
        gaMeasurementId: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || '',
        gaGoogleTagId: process.env.NEXT_PUBLIC_GA_TAG_ID || '',
        googleSiteVerification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || '',
      },
      { headers: CACHE_HEADERS }
    )
  }
}
