import { NextResponse } from 'next/server'

/**
 * /api/seed — DISABLED on production
 *
 * Previously this endpoint was publicly accessible without authentication and
 * returned working demo credentials (seeker@3boxes.com, admin@3boxes.com, etc.
 * all with password 'demo123'). On production this is a security risk.
 *
 * The endpoint now returns 410 Gone on production (NEXT_PUBLIC_APP_ENV=production)
 * and returns demo creds only on non-production (dev/preview) environments.
 */

export async function POST() {
  const isProduction = process.env.NEXT_PUBLIC_APP_ENV === 'production'

  if (isProduction) {
    return NextResponse.json({
      error: 'This endpoint is disabled on production. Use /api/admin/fix-schema (admin auth) instead.',
      message: 'Public demo seeding is disabled on production for security.',
    }, { status: 410 })
  }

  // Non-production: still allow demo seeding for local dev / preview
  return NextResponse.json({
    message: 'Demo seed endpoint (non-production only)',
    note: 'On production, use /api/admin/fix-schema to manage DB schema and seed core users.',
  })
}

export async function GET() {
  return POST()
}
