import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// ─── Database Setup ────────────────────────────────────────────
// The portal has one data source: the database behind DATABASE_URL.
//   local      : DATABASE_URL=file:./db/custom.db        (SQLite)
//   production : DATABASE_URL=postgresql://…neon.tech    (Neon PostgreSQL)
// Nothing is seeded or held in memory — if the database cannot be reached the
// request fails with a 503 instead of being answered with sample data.

function createPrismaClient(): PrismaClient {
  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query'] : [],
  })
}

const baseClient = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = baseClient

// ─── Auth-upgrade schema self-heal ─────────────────────────────
// The phone-verification / email-OTP / login-awareness columns on "User" and the
// "LoginActivity" table may not exist on a database created before this feature was
// deployed (the production DB is not migrated by the build). Prisma's generated
// client selects every schema column, so a missing column turns EVERY User query
// into a P2022 error. To prevent that, the idempotent DDL below runs once per
// server process, before the first query — every model operation awaits this cached
// promise via the query extension, so on a healthy database the cost is one no-op.

const globalForAuthSchema = globalThis as unknown as {
  authSchemaReady: Promise<void> | undefined
}

export function ensureAuthSchema(): Promise<void> {
  if (!globalForAuthSchema.authSchemaReady) {
    globalForAuthSchema.authSchemaReady = (async () => {
      const isPostgres = process.env.DATABASE_URL?.startsWith('postgresql')
      if (!isPostgres) return // SQLite local demos get their schema from prisma db push
      const statements = [
        `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerified" BOOLEAN NOT NULL DEFAULT false`,
        `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailOtpRequired" BOOLEAN NOT NULL DEFAULT false`,
        `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginIp" TEXT`,
        `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginCity" TEXT`,
        `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastLoginCountry" TEXT`,
        `ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "postedById" TEXT`,
        `CREATE TABLE IF NOT EXISTS "LoginActivity" (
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
         )`,
        `CREATE INDEX IF NOT EXISTS "LoginActivity_userId_createdAt_idx" ON "LoginActivity" ("userId", "createdAt")`,
      ]
      for (const sql of statements) {
        try {
          await baseClient.$executeRawUnsafe(sql)
        } catch (error) {
          // Idempotent statements — a concurrent cold start or a permissions issue is
          // not fatal here; the per-call withColumn/withTable wrappers cover the rest.
          console.error('[db] auth-schema self-heal step failed:', error instanceof Error ? error.message : error)
        }
      }
    })()
  }
  return globalForAuthSchema.authSchemaReady
}

// Every model operation queues behind the one-time schema check (a cached promise —
// instant after the first call).
const extendedClient = baseClient.$extends({
  query: {
    $allModels: {
      async $allOperations({ args, query }) {
        await ensureAuthSchema()
        return query(args)
      },
    },
  },
})

// The extended client exposes the same model API callers rely on.
export const db = extendedClient as unknown as PrismaClient
