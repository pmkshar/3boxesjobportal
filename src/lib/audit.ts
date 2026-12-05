/**
 * Audit trail writer.
 *
 * Every login (success or failure) and every data mutation recorded through
 * the db adapter lands in the "AuditLog" table so the admin Audit Logs page
 * shows who changed what, when — including IP and user agent when the call
 * comes from a request context.
 *
 * Recording never breaks the caller: failures are logged and swallowed.
 */

import { db } from '@/lib/db'
import { withAuditLogTable } from '@/lib/db-selfheal'

export interface AuditEntryInput {
  actorEmail?: string | null
  actorName?: string | null
  actorRole?: string | null
  /** LOGIN | LOGIN_FAILED | REGISTER | CREATE | UPDATE | DELETE | SCRAPE | INVITE | CONFIG */
  action: string
  /** user | job | application | resume | lead | session | settings | company */
  entityType: string
  entityId?: string | null
  entityLabel?: string | null
  details?: string | null
  ip?: string | null
  userAgent?: string | null
}

/** Best-effort client IP from proxy headers (Vercel / Neon fronted requests). */
export function auditIpFromRequest(request: Request): string | null {
  const h = request.headers
  return (
    h.get('x-real-ip') ||
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    h.get('x-vercel-forwarded-for') ||
    null
  )
}

export function auditUserAgentFromRequest(request: Request): string | null {
  return request.headers.get('user-agent')?.slice(0, 400) || null
}

/** Writes one audit row. Never throws — audit must not break business flows. */
export async function recordAudit(entry: AuditEntryInput): Promise<void> {
  try {
    await withAuditLogTable(async () => {
      await db.auditLog.create({
        data: {
          actorEmail: entry.actorEmail ?? null,
          actorName: entry.actorName ?? null,
          actorRole: entry.actorRole ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          entityLabel: entry.entityLabel?.slice(0, 300) ?? null,
          details: entry.details?.slice(0, 2000) ?? null,
          ip: entry.ip ?? null,
          userAgent: entry.userAgent ?? null,
        },
      })
    })
  } catch (error) {
    console.error('[audit] Failed to record entry:', String(error))
  }
}

/** Fire-and-forget wrapper for request handlers. */
export function audit(entry: AuditEntryInput): void {
  void recordAudit(entry)
}
