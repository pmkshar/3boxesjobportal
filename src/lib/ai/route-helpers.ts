/**
 * AI Route Helpers
 *
 * Shared utilities for AI API routes: authentication, error handling, rate limiting.
 */

import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from '@/lib/auth'
import { checkRateLimit, getClientIP } from '@/lib/rate-limiter'

// ─── Auth Check ─────────────────────────────────────────────────────

export interface AuthResult {
  authorized: boolean
  userId?: string
  error?: NextResponse
}

/**
 * Validates Authorization header for AI routes.
 * Accepts: Bearer <JWT token>
 */
export async function validateAuth(request: NextRequest): Promise<AuthResult> {
  const authHeader = request.headers.get('Authorization')

  if (!authHeader?.startsWith('Bearer ')) {
    return {
      authorized: false,
      error: NextResponse.json(
        { error: 'Authentication required. Provide a Bearer token.' },
        { status: 401 }
      ),
    }
  }

  const token = authHeader.replace('Bearer ', '')
  const payload = await verifyToken(token)

  if (!payload?.userId) {
    return {
      authorized: false,
      error: NextResponse.json(
        { error: 'Invalid or expired token.' },
        { status: 401 }
      ),
    }
  }

  return { authorized: true, userId: payload.userId }
}

// ─── Rate Limit Check ───────────────────────────────────────────────

/**
 * Checks rate limit for AI endpoints (more conservative than login: 20 req/15min)
 */
export function checkAiRateLimit(request: NextRequest): NextResponse | null {
  const ip = getClientIP(request)
  const result = checkRateLimit(ip)

  if (!result.allowed) {
    return NextResponse.json(
      { error: result.message },
      {
        status: 429,
        headers: { 'Retry-After': String(Math.ceil(result.retryAfterMs / 1000)) },
      }
    )
  }

  return null // Allowed
}

// ─── Error Response ─────────────────────────────────────────────────

/**
 * Creates a standardized error response for AI route failures
 */
export function aiErrorResponse(error: unknown, status = 500): NextResponse {
  const message =
    error instanceof Error
      ? error.message
      : 'An unexpected error occurred while processing the AI request.'

  // Don't leak internal errors in production
  const isDev = process.env.NODE_ENV === 'development'

  return NextResponse.json(
    {
      error: message,
      ...(isDev && error instanceof Error ? { stack: error.stack } : {}),
    },
    { status }
  )
}

// ─── Parse JSON Body ────────────────────────────────────────────────

/**
 * Safely parses JSON body from request
 */
export async function parseJsonBody<T>(request: NextRequest): Promise<{ data: T | null; error: NextResponse | null }> {
  try {
    const data = await request.json()
    return { data: data as T, error: null }
  } catch {
    return {
      data: null,
      error: NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 }),
    }
  }
}
