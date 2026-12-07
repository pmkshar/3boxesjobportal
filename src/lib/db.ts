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
        // ── Content pages / blog / enquiries / visitor analytics ──
        `CREATE TABLE IF NOT EXISTS "SitePage" (
           "id" TEXT NOT NULL,
           "slug" TEXT NOT NULL,
           "title" TEXT NOT NULL,
           "content" TEXT NOT NULL DEFAULT '',
           "metaDescription" TEXT,
           "published" BOOLEAN NOT NULL DEFAULT true,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "SitePage_pkey" PRIMARY KEY ("id")
         )`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "SitePage_slug_key" ON "SitePage" ("slug")`,
        `CREATE TABLE IF NOT EXISTS "BlogPost" (
           "id" TEXT NOT NULL,
           "slug" TEXT NOT NULL,
           "title" TEXT NOT NULL,
           "excerpt" TEXT,
           "content" TEXT NOT NULL DEFAULT '',
           "author" TEXT,
           "tags" TEXT,
           "published" BOOLEAN NOT NULL DEFAULT true,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "BlogPost_pkey" PRIMARY KEY ("id")
         )`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "BlogPost_slug_key" ON "BlogPost" ("slug")`,
        `CREATE INDEX IF NOT EXISTS "BlogPost_published_createdAt_idx" ON "BlogPost" ("published", "createdAt")`,
        `CREATE TABLE IF NOT EXISTS "Enquiry" (
           "id" TEXT NOT NULL,
           "name" TEXT NOT NULL,
           "email" TEXT NOT NULL,
           "phone" TEXT,
           "subject" TEXT,
           "message" TEXT NOT NULL,
           "status" TEXT NOT NULL DEFAULT 'new',
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "Enquiry_pkey" PRIMARY KEY ("id")
         )`,
        `CREATE INDEX IF NOT EXISTS "Enquiry_createdAt_idx" ON "Enquiry" ("createdAt")`,
        `CREATE TABLE IF NOT EXISTS "PageView" (
           "id" TEXT NOT NULL,
           "path" TEXT NOT NULL,
           "searchQuery" TEXT,
           "sessionId" TEXT NOT NULL,
           "userId" TEXT,
           "country" TEXT,
           "city" TEXT,
           "referrer" TEXT,
           "userAgent" TEXT,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "PageView_pkey" PRIMARY KEY ("id")
         )`,
        `CREATE INDEX IF NOT EXISTS "PageView_createdAt_idx" ON "PageView" ("createdAt")`,
        `CREATE INDEX IF NOT EXISTS "PageView_session_createdAt_idx" ON "PageView" ("sessionId", "createdAt")`,
        `CREATE INDEX IF NOT EXISTS "PageView_path_createdAt_idx" ON "PageView" ("path", "createdAt")`,
        // ── Agent team: roster, proposals (CEO approval), daily logs ──
        `CREATE TABLE IF NOT EXISTS "AgentMember" (
           "id" TEXT NOT NULL,
           "slug" TEXT NOT NULL,
           "name" TEXT NOT NULL,
           "category" TEXT NOT NULL,
           "focus" TEXT NOT NULL,
           "responsibilities" TEXT NOT NULL DEFAULT '[]',
           "dailyDuty" TEXT NOT NULL,
           "status" TEXT NOT NULL DEFAULT 'active',
           "lastRunAt" TIMESTAMP(3),
           "totalRuns" INTEGER NOT NULL DEFAULT 0,
           "totalProposals" INTEGER NOT NULL DEFAULT 0,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "AgentMember_pkey" PRIMARY KEY ("id")
         )`,
        `CREATE UNIQUE INDEX IF NOT EXISTS "AgentMember_slug_key" ON "AgentMember" ("slug")`,
        `CREATE TABLE IF NOT EXISTS "AgentProposal" (
           "id" TEXT NOT NULL,
           "agentSlug" TEXT NOT NULL,
           "title" TEXT NOT NULL,
           "category" TEXT NOT NULL,
           "summary" TEXT NOT NULL,
           "details" TEXT NOT NULL DEFAULT '',
           "autoAppliable" BOOLEAN NOT NULL DEFAULT false,
           "applyAction" TEXT,
           "applyPayload" TEXT,
           "riskLevel" TEXT NOT NULL DEFAULT 'medium',
           "reviewNotes" TEXT,
           "status" TEXT NOT NULL DEFAULT 'pending_approval',
           "approvalToken" TEXT NOT NULL,
           "decidedBy" TEXT,
           "decidedAt" TIMESTAMP(3),
           "appliedAt" TIMESTAMP(3),
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "AgentProposal_pkey" PRIMARY KEY ("id")
         )`,
        `CREATE INDEX IF NOT EXISTS "AgentProposal_status_createdAt_idx" ON "AgentProposal" ("status", "createdAt")`,
        `CREATE TABLE IF NOT EXISTS "AgentDailyLog" (
           "id" TEXT NOT NULL,
           "stats" TEXT NOT NULL DEFAULT '{}',
           "summary" TEXT NOT NULL DEFAULT '',
           "reportSent" BOOLEAN NOT NULL DEFAULT false,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "AgentDailyLog_pkey" PRIMARY KEY ("id")
         )`,
        // ── Company verification workflow (document review + resume viewer) ──
        `ALTER TABLE "CorporateProfile" ADD COLUMN IF NOT EXISTS "verificationStatus" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED'`,
        `ALTER TABLE "CorporateProfile" ADD COLUMN IF NOT EXISTS "verificationNote" TEXT`,
        `ALTER TABLE "CorporateProfile" ADD COLUMN IF NOT EXISTS "verificationSubmittedAt" TIMESTAMP(3)`,
        `ALTER TABLE "CorporateProfile" ADD COLUMN IF NOT EXISTS "verificationReviewedAt" TIMESTAMP(3)`,
        `ALTER TABLE "Resume" ADD COLUMN IF NOT EXISTS "fileData" TEXT`,
        `CREATE TABLE IF NOT EXISTS "CompanyDocument" (
           "id" TEXT NOT NULL,
           "corporateId" TEXT NOT NULL,
           "docType" TEXT NOT NULL,
           "fileName" TEXT NOT NULL,
           "fileType" TEXT NOT NULL,
           "fileSize" INTEGER NOT NULL,
           "fileData" TEXT NOT NULL,
           "status" TEXT NOT NULL DEFAULT 'PENDING',
           "rejectionNote" TEXT,
           "reviewedAt" TIMESTAMP(3),
           "reviewedBy" TEXT,
           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
           CONSTRAINT "CompanyDocument_pkey" PRIMARY KEY ("id")
         )`,
        `CREATE INDEX IF NOT EXISTS "CompanyDocument_corporateId_idx" ON "CompanyDocument" ("corporateId")`,
        // Companies verified before the workflow existed keep their access.
        `UPDATE "CorporateProfile" SET "verificationStatus"='APPROVED', "verificationReviewedAt"=COALESCE("verificationReviewedAt", CURRENT_TIMESTAMP) WHERE "isVerified"=true AND "verificationStatus"='NOT_SUBMITTED'`,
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
