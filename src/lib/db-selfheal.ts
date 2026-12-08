/**
 * Lazy table self-heal.
 *
 * The production database (Neon PostgreSQL) is not migrated by the build — tables are created by
 * hand or through /api/admin/fix-schema — so a table that is new in the Prisma schema may not exist
 * yet the first time a feature runs. `withTable()` retries a Prisma call once after creating the
 * missing table. Prisma names SQLite/PostgreSQL tables exactly like the model (`"Notification"`,
 * not the SQL-standard lower-case form), so the names below must match the model names. Every statement is idempotent (IF NOT EXISTS) and uses DDL that both PostgreSQL
 * and SQLite accept.
 */

import { db } from '@/lib/db'

export const NOTIFICATION_DDL = `
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'info',
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "link" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
`

export const NOTIFICATION_INDEXES = [
  `CREATE INDEX IF NOT EXISTS "Notification_userId_idx" ON "Notification" ("userId")`,
  `CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_idx" ON "Notification" ("userId", "isRead")`,
]

/** Columns an older "Notification" table may lack; created on first use. */
export const NOTIFICATION_COLUMNS: ReadonlyArray<[column: string, typeDef: string]> = [['link', 'TEXT']]

export const ANALYTICS_EVENT_DDL = `
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "category" TEXT,
  "metadata" TEXT,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
`

export const ANALYTICS_EVENT_INDEXES = [
  `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_userId_idx" ON "AnalyticsEvent" ("userId")`,
  `CREATE INDEX IF NOT EXISTS "AnalyticsEvent_timestamp_idx" ON "AnalyticsEvent" ("timestamp")`,
]

export const SITE_SETTING_DDL = `
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "isSecret" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("id")
`

export const SITE_SETTING_INDEXES = [
  `CREATE UNIQUE INDEX IF NOT EXISTS "SiteSetting_key_key" ON "SiteSetting" ("key")`,
]

export const SOFTWARE_FEEDBACK_DDL = `
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "liked" BOOLEAN NOT NULL,
  "comment" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SoftwareFeedback_pkey" PRIMARY KEY ("id")
`

export const SOFTWARE_FEEDBACK_INDEXES = [
  `CREATE UNIQUE INDEX IF NOT EXISTS "SoftwareFeedback_userId_key" ON "SoftwareFeedback" ("userId")`,
]

/** True when Prisma reports that a table is missing (P2021). */
export function isMissingTableError(error: unknown): boolean {
  const err = error as { code?: string; message?: string; meta?: { message?: string } } | null
  if (err?.code === 'P2021') return true
  const text = `${err?.message ?? ''} ${err?.meta?.message ?? ''}`.toLowerCase()
  return text.includes('does not exist') && text.includes('table')
}

export async function ensureTable(table: string, columns: string, indexes: readonly string[]): Promise<void> {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) throw new Error(`Invalid table name: ${table}`)
  await db.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "${table}" (${columns})`)
  for (const statement of indexes) {
    await db.$executeRawUnsafe(statement)
  }
}

/**
 * Runs `fn`; if it fails only because the table is missing, creates the table and runs it again.
 */
export const LOGIN_ACTIVITY_DDL = `
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "ip" TEXT,
  "city" TEXT,
  "region" TEXT,
  "country" TEXT,
  "device" TEXT,
  "browser" TEXT,
  "os" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoginActivity_pkey" PRIMARY KEY ("id")
`

export const LOGIN_ACTIVITY_INDEXES = [
  `CREATE INDEX IF NOT EXISTS "LoginActivity_userId_createdAt_idx" ON "LoginActivity" ("userId", "createdAt")`,
]

/** Run a LoginActivity Prisma call, creating the table first if the model is new in this environment. */
export async function withLoginActivityTable<T>(fn: () => Promise<T>): Promise<T> {
  return withTable('LoginActivity', LOGIN_ACTIVITY_DDL, LOGIN_ACTIVITY_INDEXES, fn)
}

export const AUDIT_LOG_DDL = `
  "id" TEXT NOT NULL,
  "actorEmail" TEXT,
  "actorName" TEXT,
  "actorRole" TEXT,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT,
  "entityLabel" TEXT,
  "details" TEXT,
  "ip" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
`

export const AUDIT_LOG_INDEXES = [
  `CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog" ("createdAt")`,
  `CREATE INDEX IF NOT EXISTS "AuditLog_actorEmail_idx" ON "AuditLog" ("actorEmail")`,
  `CREATE INDEX IF NOT EXISTS "AuditLog_action_createdAt_idx" ON "AuditLog" ("action", "createdAt")`,
]

/** Run an AuditLog Prisma call, creating the table first if the model is new in this environment. */
export async function withAuditLogTable<T>(fn: () => Promise<T>): Promise<T> {
  return withTable('AuditLog', AUDIT_LOG_DDL, AUDIT_LOG_INDEXES, fn)
}

/** Columns added to "User" for phone verification, the signup email-OTP gate and login awareness. */
export const USER_VERIFICATION_COLUMNS: ReadonlyArray<[column: string, typeDef: string]> = [
  ['phoneVerified', 'BOOLEAN NOT NULL DEFAULT false'],
  ['emailOtpRequired', 'BOOLEAN NOT NULL DEFAULT false'],
  ['lastLoginIp', 'TEXT'],
  ['lastLoginCity', 'TEXT'],
  ['lastLoginCountry', 'TEXT'],
]

/** Run a User Prisma call that touches the verification/login-awareness columns, self-healing them first. */
export async function withUserVerificationColumns<T>(fn: () => Promise<T>): Promise<T> {
  const run = USER_VERIFICATION_COLUMNS.reduce<() => Promise<T>>(
    (next, [column, typeDef]) => () => withColumn('User', column, typeDef, next),
    fn,
  )
  return run()
}

export async function withTable<T>(table: string, columns: string, indexes: readonly string[], fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    if (!isMissingTableError(error)) throw error
    await ensureTable(table, columns, indexes)
    return fn()
  }
}

/** True when Prisma reports that a column is missing (P2022). */
export function isMissingColumnError(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === 'P2022'
}

/**
 * The same idea for a column added to an existing table. PostgreSQL only — SQLite (local demos)
 * gets its columns from `prisma db push` and does not support `ADD COLUMN IF NOT EXISTS`.
 */
export async function withColumn<T>(table: string, column: string, typeDef: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    const isPostgres = process.env.DATABASE_URL?.startsWith('postgresql')
    const safeName = /^[A-Za-z_][A-Za-z0-9_]*$/
    if (!isMissingColumnError(error) || !isPostgres || !safeName.test(table) || !safeName.test(column)) throw error
    await db.$executeRawUnsafe(`ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "${column}" ${typeDef}`)
    return fn()
  }
}

/**
 * Runs a "Notification" query, creating the table — and the columns added after the first
 * release when an older table lacks them — before trying again.
 */
export async function withNotificationTable<T>(fn: () => Promise<T>): Promise<T> {
  const guarded = NOTIFICATION_COLUMNS.reduce<() => Promise<T>>(
    (run, [column, typeDef]) => () => withColumn('Notification', column, typeDef, run),
    fn,
  )
  return withTable('Notification', NOTIFICATION_DDL, NOTIFICATION_INDEXES, guarded)
}

export const SOURCED_LEAD_DDL = `
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'job',
  "sourcePlatform" TEXT NOT NULL DEFAULT 'web',
  "sourceUrl" TEXT,
  "rawText" TEXT,
  "scrapeData" TEXT,
  "companyName" TEXT,
  "jobRoles" TEXT,
  "experienceMin" INTEGER,
  "experienceMax" INTEGER,
  "contactPerson" TEXT,
  "contactEmail" TEXT,
  "contactPhone" TEXT,
  "candidateName" TEXT,
  "location" TEXT,
  "jobDescription" TEXT,
  "salary" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "statusNote" TEXT,
  "corporateUserId" TEXT,
  "recruiterUserId" TEXT,
  "candidateUserId" TEXT,
  "jobId" TEXT,
  "emailSent" BOOLEAN NOT NULL DEFAULT false,
  "emailSentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SourcedLead_pkey" PRIMARY KEY ("id")
`

export const SOURCED_LEAD_INDEXES = [
  `CREATE INDEX IF NOT EXISTS "SourcedLead_status_createdAt_idx" ON "SourcedLead" ("status", "createdAt")`,
  `CREATE INDEX IF NOT EXISTS "SourcedLead_contactEmail_idx" ON "SourcedLead" ("contactEmail")`,
]

/** Run a SourcedLead Prisma call, creating the table first if the model is new in this environment. */
export async function withSourcedLeadTable<T>(fn: () => Promise<T>): Promise<T> {
  return withTable('SourcedLead', SOURCED_LEAD_DDL, SOURCED_LEAD_INDEXES, fn)
}

/** Runs a "SoftwareFeedback" query, creating the table on production before trying again. */
export async function withSoftwareFeedbackTable<T>(fn: () => Promise<T>): Promise<T> {
  return withTable('SoftwareFeedback', SOFTWARE_FEEDBACK_DDL, SOFTWARE_FEEDBACK_INDEXES, fn)
}

export const SUPPORT_TICKET_DDL = `
  "id" TEXT NOT NULL,
  "ref" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'other',
  "priority" TEXT NOT NULL DEFAULT 'medium',
  "status" TEXT NOT NULL DEFAULT 'open',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
`

export const SUPPORT_TICKET_INDEXES = [
  `CREATE UNIQUE INDEX IF NOT EXISTS "SupportTicket_ref_key" ON "SupportTicket" ("ref")`,
  `CREATE INDEX IF NOT EXISTS "SupportTicket_userId_idx" ON "SupportTicket" ("userId")`,
  `CREATE INDEX IF NOT EXISTS "SupportTicket_status_idx" ON "SupportTicket" ("status")`,
  `CREATE INDEX IF NOT EXISTS "SupportTicket_updatedAt_idx" ON "SupportTicket" ("updatedAt")`,
]

export const SUPPORT_TICKET_MESSAGE_DDL = `
  "id" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "senderRole" TEXT NOT NULL,
  "senderName" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SupportTicketMessage_pkey" PRIMARY KEY ("id")
`

export const SUPPORT_TICKET_MESSAGE_INDEXES = [
  `CREATE INDEX IF NOT EXISTS "SupportTicketMessage_ticketId_createdAt_idx" ON "SupportTicketMessage" ("ticketId", "createdAt")`,
]

/** Run a SupportTicket Prisma call, creating the table first if the model is new in this environment. */
export async function withSupportTicketTable<T>(fn: () => Promise<T>): Promise<T> {
  return withTable('SupportTicket', SUPPORT_TICKET_DDL, SUPPORT_TICKET_INDEXES, fn)
}

/** Run a SupportTicketMessage Prisma call, creating the table first if the model is new in this environment. */
export async function withSupportTicketMessageTable<T>(fn: () => Promise<T>): Promise<T> {
  return withTable('SupportTicketMessage', SUPPORT_TICKET_MESSAGE_DDL, SUPPORT_TICKET_MESSAGE_INDEXES, fn)
}
