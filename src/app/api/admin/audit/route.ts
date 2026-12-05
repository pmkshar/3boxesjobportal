/**
 * Admin Audit Logs API — backs the Audit Logs section with the real table.
 *
 *   GET /api/admin/audit?user=&action=&from=&to=&page=1&pageSize=50
 *
 * Auth: ADMIN roles bearer token. Returns the newest entries first plus a
 * small action breakdown for the header chips.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { db } from '@/lib/db'
import { withAuditLogTable } from '@/lib/db-selfheal'

export const dynamic = 'force-dynamic'

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }
const MAX_PAGE_SIZE = 200

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  const params = request.nextUrl.searchParams
  const user = params.get('user')?.trim() || ''
  const action = params.get('action')?.trim() || ''
  const from = params.get('from')?.trim() || ''
  const to = params.get('to')?.trim() || ''
  const page = Math.max(1, Number(params.get('page') || '1') || 1)
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number(params.get('pageSize') || '50') || 50))

  const where: Record<string, unknown> = {}
  if (user && user !== 'all') where.actorEmail = user
  if (action && action !== 'all') where.action = action.toUpperCase()
  const createdAt: Record<string, Date> = {}
  if (from) {
    const d = new Date(from)
    if (!Number.isNaN(d.getTime())) createdAt.gte = d
  }
  if (to) {
    const d = new Date(to)
    d.setHours(23, 59, 59, 999)
    if (!Number.isNaN(d.getTime())) createdAt.lte = d
  }
  if (Object.keys(createdAt).length > 0) where.createdAt = createdAt

  try {
    const [entries, total, actionGroups] = await withAuditLogTable(async () =>
      Promise.all([
        db.auditLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.auditLog.count({ where }),
        db.auditLog.groupBy({
          by: ['action'],
          _count: { action: true },
        }),
      ]),
    )

    return NextResponse.json(
      {
        entries,
        total,
        page,
        pageSize,
        actionCounts: actionGroups.map(g => ({ action: g.action, count: g._count.action })),
      },
      { headers: NO_STORE },
    )
  } catch (error) {
    console.error('[audit] list failed:', String(error))
    return NextResponse.json({ error: 'Could not load the audit log.' }, { status: 500, headers: NO_STORE })
  }
}
