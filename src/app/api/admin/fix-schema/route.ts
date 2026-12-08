/**
 * Fix Production DB Schema — Self-healing endpoint
 *
 * Problem:
 *   Production Neon DB has an OLDER Prisma schema that doesn't have:
 *   - User.password column (causing login to fail with "Invalid credentials")
 *   - User.mustChangePassword, invitedAt, invitationSent columns (for invite system)
 *   - User.twoFactorEnabled, twoFactorSecret, twoFactorVerified columns
 *   - User.failedLoginAttempts, lockedUntil, lastLoginAt, passwordChangedAt
 *   - User.notificationPreferences
 *   - And possibly entire tables: Account, Session, VerificationToken, etc.
 *
 * Solution:
 *   Run raw SQL ALTER TABLE ADD COLUMN IF NOT EXISTS statements via Prisma's $executeRawUnsafe.
 *   Then UPSERT the admin + super admin users via raw SQL with bcrypt-hashed password.
 *
 * Auth:
 *   Requires either VERCEL_TOKEN env var (Bearer token) OR admin JWT
 */

import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { verifyToken } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function isAuthorized(request: NextRequest): Promise<boolean> {
  // Method 1: VERCEL_TOKEN Bearer
  const authHeader = request.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.substring(7)
    const vercelToken = process.env.VERCEL_TOKEN
    if (vercelToken && token === vercelToken) return true
  }

  // Method 2: query param ?token=
  const url = new URL(request.url)
  const queryToken = url.searchParams.get('token')
  if (queryToken && queryToken === process.env.VERCEL_TOKEN) return true

  // Method 3: Admin JWT
  if (authHeader?.startsWith('Bearer ')) {
    try {
      const token = authHeader.substring(7)
      const payload = await verifyToken(token)
      if (payload && (payload.role === 'SUPER_ADMIN' || payload.role === 'ADMIN')) {
        return true
      }
    } catch { /* ignore */ }
  }

  return false
}

// Check if a column exists on a table in PostgreSQL
async function columnExists(tableName: string, columnName: string): Promise<boolean> {
  const result = await db.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = ${tableName}
      AND column_name = ${columnName}
    ) as exists
  `
  return result[0]?.exists ?? false
}

// Check if a table exists
async function tableExists(tableName: string): Promise<boolean> {
  const result = await db.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_name = ${tableName}
    ) as exists
  `
  return result[0]?.exists ?? false
}

// Add column if not exists (PostgreSQL syntax)
async function addColumnIfNotExists(tableName: string, columnName: string, typeDef: string): Promise<boolean> {
  const exists = await columnExists(tableName, columnName)
  if (exists) {
    return false // already exists
  }
  // Use $executeRawUnsafe to allow dynamic column name and type
  await db.$executeRawUnsafe(`ALTER TABLE "${tableName}" ADD COLUMN IF NOT EXISTS "${columnName}" ${typeDef}`)
  return true // was added
}

// Create table if not exists for NextAuth and other models
async function createTableIfNotExists(tableName: string, schemaSQL: string): Promise<boolean> {
  const exists = await tableExists(tableName)
  if (exists) return false
  await db.$executeRawUnsafe(schemaSQL)
  return true
}

export async function GET(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const isPostgres = process.env.DATABASE_URL?.includes('postgresql')
    if (!isPostgres) {
      return NextResponse.json({
        error: 'This endpoint only works with PostgreSQL production DB',
        databaseUrl: process.env.DATABASE_URL ? 'configured' : 'missing',
      }, { status: 400 })
    }

    const report: any = {
      startedAt: new Date().toISOString(),
      steps: [],
      columnsAdded: [],
      tablesCreated: [],
    }

    // ─── STEP 1: Add missing columns to User table ─────────────────
    const userColumns: Array<{ name: string; type: string }> = [
      { name: 'password', type: 'TEXT' },
      { name: 'avatar', type: 'TEXT' },
      { name: 'phone', type: 'TEXT' },
      { name: 'location', type: 'TEXT' },
      { name: 'bio', type: 'TEXT' },
      { name: 'isActive', type: 'BOOLEAN DEFAULT true' },
      { name: 'emailVerified', type: 'BOOLEAN DEFAULT false' },
      { name: 'twoFactorEnabled', type: 'BOOLEAN DEFAULT false' },
      { name: 'twoFactorSecret', type: 'TEXT' },
      { name: 'twoFactorVerified', type: 'BOOLEAN DEFAULT false' },
      { name: 'failedLoginAttempts', type: 'INTEGER DEFAULT 0' },
      { name: 'lockedUntil', type: 'TIMESTAMP(3)' },
      { name: 'lastLoginAt', type: 'TIMESTAMP(3)' },
      { name: 'passwordChangedAt', type: 'TIMESTAMP(3)' },
      { name: 'mustChangePassword', type: 'BOOLEAN DEFAULT false' },
      { name: 'invitedAt', type: 'TIMESTAMP(3)' },
      { name: 'invitationSent', type: 'BOOLEAN DEFAULT false' },
      { name: 'notificationPreferences', type: 'TEXT' },
      { name: 'phoneVerified', type: 'BOOLEAN DEFAULT false' },
      { name: 'emailOtpRequired', type: 'BOOLEAN DEFAULT false' },
      { name: 'lastLoginIp', type: 'TEXT' },
      { name: 'lastLoginCity', type: 'TEXT' },
      { name: 'lastLoginCountry', type: 'TEXT' },
    ]

    for (const col of userColumns) {
      try {
        const added = await addColumnIfNotExists('User', col.name, col.type)
        if (added) report.columnsAdded.push(`User.${col.name}`)
      } catch (e: any) {
        report.steps.push({ step: `add-User.${col.name}`, status: 'error', message: e.message })
      }
    }

    report.steps.push({ step: 'add-user-columns', status: 'success', added: report.columnsAdded.length })

    // ─── STEP 2: Convert role column to proper UserRole enum type ───
    // If role is TEXT (from previous run), convert it back to a proper PostgreSQL enum
    // so Prisma's typed role queries work correctly.
    try {
      const roleType = await db.$queryRaw<{ dataType: string }[]>`
        SELECT data_type as "dataType"
        FROM information_schema.columns
        WHERE table_name = 'User' AND column_name = 'role'
      `
      if (roleType[0]?.dataType === 'text') {
        // It's TEXT — convert back to UserRole enum type
        // 1. Create the enum type if it doesn't exist (idempotent)
        await db.$executeRawUnsafe(`DO $$ BEGIN CREATE TYPE "UserRole" AS ENUM ('JOB_SEEKER', 'CORPORATE', 'RECRUITER', 'ADMIN', 'SUPER_ADMIN', 'HR_MANAGER', 'INTERVIEWER'); EXCEPTION WHEN duplicate_object THEN null; END $$`)
        // 2. Drop the default, alter the column type to use the enum, restore default
        await db.$executeRawUnsafe(`ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT`)
        await db.$executeRawUnsafe(`ALTER TABLE "User" ALTER COLUMN "role" TYPE "UserRole" USING "role"::text::"UserRole"`)
        await db.$executeRawUnsafe(`ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'JOB_SEEKER'`)
        report.steps.push({ step: 'convert-role-to-enum', status: 'success' })
      } else if (roleType[0]?.dataType === 'USER-DEFINED') {
        // Already an enum — verify it has all 7 expected values, add missing ones
        try {
          const enumValues = await db.$queryRaw<{ enumlabel: string }[]>`
            SELECT enumlabel FROM pg_enum WHERE enumtypid = (
              SELECT oid FROM pg_type WHERE typname = 'UserRole'
            )
          `
          const existing = new Set(enumValues.map(v => v.enumlabel))
          const required = ['JOB_SEEKER', 'CORPORATE', 'RECRUITER', 'ADMIN', 'SUPER_ADMIN', 'HR_MANAGER', 'INTERVIEWER']
          for (const r of required) {
            if (!existing.has(r)) {
              await db.$executeRawUnsafe(`ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS '${r}'`)
            }
          }
          report.steps.push({ step: 'convert-role-to-enum', status: 'success', message: 'enum already exists, verified all values' })
        } catch (e: any) {
          report.steps.push({ step: 'convert-role-to-enum', status: 'warning', message: e.message })
        }
      } else {
        report.steps.push({ step: 'convert-role-to-enum', status: 'skipped', message: `role is ${roleType[0]?.dataType}` })
      }
    } catch (e: any) {
      report.steps.push({ step: 'convert-role-to-enum', status: 'error', message: e.message })
    }

    // ─── STEP 3: Create missing tables (Account, Session, VerificationToken, etc.) ───────
    const tablesToCreate: Array<{ name: string; sql: string }> = [
      {
        name: 'Account',
        sql: `CREATE TABLE IF NOT EXISTS "Account" (
          "id" TEXT NOT NULL,
          "userId" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "provider" TEXT NOT NULL,
          "providerAccountId" TEXT NOT NULL,
          "refresh_token" TEXT,
          "access_token" TEXT,
          "expires_at" INTEGER,
          "token_type" TEXT,
          "scope" TEXT,
          "id_token" TEXT,
          "session_state" TEXT,
          CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'Session',
        sql: `CREATE TABLE IF NOT EXISTS "Session" (
          "id" TEXT NOT NULL,
          "sessionToken" TEXT NOT NULL,
          "userId" TEXT NOT NULL,
          "expires" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'VerificationToken',
        sql: `CREATE TABLE IF NOT EXISTS "VerificationToken" (
          "identifier" TEXT NOT NULL,
          "token" TEXT NOT NULL,
          "expires" TIMESTAMP(3) NOT NULL
        )`,
      },
      {
        name: 'LoginActivity',
        sql: `CREATE TABLE IF NOT EXISTS "LoginActivity" (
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
      },
      {
        name: 'Offer',
        sql: `CREATE TABLE IF NOT EXISTS "Offer" (
          "id" TEXT NOT NULL,
          "applicationId" TEXT NOT NULL,
          "position" TEXT NOT NULL,
          "salary" TEXT NOT NULL,
          "startDate" TIMESTAMP(3) NOT NULL,
          "benefits" TEXT,
          "conditions" TEXT,
          "expiryDate" TIMESTAMP(3) NOT NULL,
          "status" TEXT DEFAULT 'pending',
          "candidateResponse" TEXT,
          "respondedAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'SubscriptionPlan',
        sql: `CREATE TABLE IF NOT EXISTS "SubscriptionPlan" (
          "id" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "price" DOUBLE PRECISION NOT NULL,
          "currency" TEXT DEFAULT 'inr',
          "interval" TEXT DEFAULT 'monthly',
          "features" TEXT NOT NULL,
          "limits" TEXT,
          "isActive" BOOLEAN DEFAULT true,
          "stripePriceId" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'Subscription',
        sql: `CREATE TABLE IF NOT EXISTS "Subscription" (
          "id" TEXT NOT NULL,
          "userId" TEXT NOT NULL,
          "planId" TEXT NOT NULL,
          "status" TEXT DEFAULT 'active',
          "currentPeriodStart" TIMESTAMP(3) NOT NULL,
          "currentPeriodEnd" TIMESTAMP(3) NOT NULL,
          "stripeCustomerId" TEXT,
          "stripeSubscriptionId" TEXT,
          "cancelAtPeriodEnd" BOOLEAN DEFAULT false,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'CMSPage',
        sql: `CREATE TABLE IF NOT EXISTS "CMSPage" (
          "id" TEXT NOT NULL,
          "slug" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "content" TEXT NOT NULL,
          "type" TEXT DEFAULT 'page',
          "category" TEXT,
          "authorId" TEXT,
          "isPublished" BOOLEAN DEFAULT false,
          "metaTitle" TEXT,
          "metaDescription" TEXT,
          "publishedAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "CMSPage_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'Advertisement',
        sql: `CREATE TABLE IF NOT EXISTS "Advertisement" (
          "id" TEXT NOT NULL,
          "title" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "content" TEXT,
          "targetUrl" TEXT,
          "companyId" TEXT,
          "jobId" TEXT,
          "startDate" TIMESTAMP(3) NOT NULL,
          "endDate" TIMESTAMP(3) NOT NULL,
          "isActive" BOOLEAN DEFAULT true,
          "impressions" INTEGER DEFAULT 0,
          "clicks" INTEGER DEFAULT 0,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "Advertisement_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'AIAgent',
        sql: `CREATE TABLE IF NOT EXISTS "AIAgent" (
          "id" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "status" TEXT DEFAULT 'ACTIVE',
          "description" TEXT,
          "strategy" TEXT,
          "dailyLimit" INTEGER DEFAULT 50,
          "dailySent" INTEGER DEFAULT 0,
          "dailyResetAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "totalTasks" INTEGER DEFAULT 0,
          "totalSuccess" INTEGER DEFAULT 0,
          "totalFailed" INTEGER DEFAULT 0,
          "totalEmailsSent" INTEGER DEFAULT 0,
          "totalResponses" INTEGER DEFAULT 0,
          "totalConversions" INTEGER DEFAULT 0,
          "avgResponseRate" DOUBLE PRECISION DEFAULT 0,
          "createdBy" TEXT NOT NULL,
          "lastRunAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "AIAgent_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'AIAgentTask',
        sql: `CREATE TABLE IF NOT EXISTS "AIAgentTask" (
          "id" TEXT NOT NULL,
          "agentId" TEXT NOT NULL,
          "type" TEXT NOT NULL,
          "status" TEXT DEFAULT 'PENDING',
          "priority" INTEGER DEFAULT 5,
          "targetEmail" TEXT,
          "targetName" TEXT,
          "targetCompany" TEXT,
          "targetUrl" TEXT,
          "targetData" TEXT,
          "scheduledAt" TIMESTAMP(3),
          "startedAt" TIMESTAMP(3),
          "completedAt" TIMESTAMP(3),
          "result" TEXT,
          "error" TEXT,
          "retryCount" INTEGER DEFAULT 0,
          "maxRetries" INTEGER DEFAULT 3,
          "requiresApproval" BOOLEAN DEFAULT false,
          "approvedBy" TEXT,
          "approvedAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "AIAgentTask_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'AIAgentEmail',
        sql: `CREATE TABLE IF NOT EXISTS "AIAgentEmail" (
          "id" TEXT NOT NULL,
          "agentId" TEXT NOT NULL,
          "taskId" TEXT,
          "toEmail" TEXT NOT NULL,
          "toName" TEXT,
          "company" TEXT,
          "subject" TEXT NOT NULL,
          "body" TEXT NOT NULL,
          "templateId" TEXT,
          "templateData" TEXT,
          "status" TEXT DEFAULT 'DRAFT',
          "sentAt" TIMESTAMP(3),
          "deliveredAt" TIMESTAMP(3),
          "openedAt" TIMESTAMP(3),
          "repliedAt" TIMESTAMP(3),
          "openCount" INTEGER DEFAULT 0,
          "replyCount" INTEGER DEFAULT 0,
          "bouncedReason" TEXT,
          "followUpSequence" INTEGER DEFAULT 0,
          "nextFollowUpAt" TIMESTAMP(3),
          "parentEmailId" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "AIAgentEmail_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'AIAgentDailyStat',
        sql: `CREATE TABLE IF NOT EXISTS "AIAgentDailyStat" (
          "id" TEXT NOT NULL,
          "agentId" TEXT NOT NULL,
          "date" TIMESTAMP(3) NOT NULL,
          "tasksCreated" INTEGER DEFAULT 0,
          "tasksCompleted" INTEGER DEFAULT 0,
          "tasksFailed" INTEGER DEFAULT 0,
          "emailsSent" INTEGER DEFAULT 0,
          "emailsDelivered" INTEGER DEFAULT 0,
          "emailsOpened" INTEGER DEFAULT 0,
          "emailsReplied" INTEGER DEFAULT 0,
          "emailsBounced" INTEGER DEFAULT 0,
          "companiesScraped" INTEGER DEFAULT 0,
          "contactsFound" INTEGER DEFAULT 0,
          "jobsApplied" INTEGER DEFAULT 0,
          "interviewsScheduled" INTEGER DEFAULT 0,
          "onboardingsStarted" INTEGER DEFAULT 0,
          "onboardingsCompleted" INTEGER DEFAULT 0,
          "deliveryRate" DOUBLE PRECISION DEFAULT 0,
          "openRate" DOUBLE PRECISION DEFAULT 0,
          "replyRate" DOUBLE PRECISION DEFAULT 0,
          "bounceRate" DOUBLE PRECISION DEFAULT 0,
          "conversionRate" DOUBLE PRECISION DEFAULT 0,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "AIAgentDailyStat_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'AIEmailTemplate',
        sql: `CREATE TABLE IF NOT EXISTS "AIEmailTemplate" (
          "id" TEXT NOT NULL,
          "name" TEXT NOT NULL,
          "agentType" TEXT NOT NULL,
          "subject" TEXT NOT NULL,
          "body" TEXT NOT NULL,
          "category" TEXT,
          "isActive" BOOLEAN DEFAULT true,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "AIEmailTemplate_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'AICompanyScrape',
        sql: `CREATE TABLE IF NOT EXISTS "AICompanyScrape" (
          "id" TEXT NOT NULL,
          "companyUrl" TEXT NOT NULL,
          "companyName" TEXT,
          "careersPageUrl" TEXT,
          "contactEmail" TEXT,
          "hrEmail" TEXT,
          "linkedInUrl" TEXT,
          "industry" TEXT,
          "companySize" TEXT,
          "location" TEXT,
          "scrapeData" TEXT,
          "status" TEXT DEFAULT 'pending',
          "lastScrapedAt" TIMESTAMP(3),
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "AICompanyScrape_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'SoftwareFeedback',
        sql: `CREATE TABLE IF NOT EXISTS "SoftwareFeedback" (
          "id" TEXT NOT NULL,
          "userId" TEXT NOT NULL,
          "liked" BOOLEAN NOT NULL,
          "comment" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL,
          CONSTRAINT "SoftwareFeedback_pkey" PRIMARY KEY ("id")
        )`,
      },
      {
        name: 'SourcedLead',
        sql: `CREATE TABLE IF NOT EXISTS "SourcedLead" (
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
        )`,
      },
      {
        name: 'SourcedLead_status_createdAt_idx',
        sql: `CREATE INDEX IF NOT EXISTS "SourcedLead_status_createdAt_idx" ON "SourcedLead" ("status", "createdAt")`,
      },
      {
        name: 'SourcedLead_contactEmail_idx',
        sql: `CREATE INDEX IF NOT EXISTS "SourcedLead_contactEmail_idx" ON "SourcedLead" ("contactEmail")`,
      },
      {
        name: 'SupportTicket',
        sql: `CREATE TABLE IF NOT EXISTS "SupportTicket" (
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
        )`,
      },
      {
        name: 'SupportTicketMessage',
        sql: `CREATE TABLE IF NOT EXISTS "SupportTicketMessage" (
          "id" TEXT NOT NULL,
          "ticketId" TEXT NOT NULL,
          "senderRole" TEXT NOT NULL,
          "senderName" TEXT NOT NULL,
          "body" TEXT NOT NULL,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT "SupportTicketMessage_pkey" PRIMARY KEY ("id")
        )`,
      }
    ]

    for (const t of tablesToCreate) {
      try {
        const created = await createTableIfNotExists(t.name, t.sql)
        if (created) {
          report.tablesCreated.push(t.name)
        }
      } catch (e: any) {
        report.steps.push({ step: `create-${t.name}`, status: 'error', message: e.message })
      }
    }

    report.steps.push({ step: 'create-tables', status: 'success', created: report.tablesCreated.length })

    // ─── STEP 3b: Performance index for LoginActivity (latest-first listing) ───────
    try {
      const idxExists = await db.$queryRaw<{ exists: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM pg_indexes
          WHERE indexname = 'LoginActivity_userId_createdAt_idx'
        ) as exists
      `
      if (!idxExists[0]?.exists) {
        await db.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "LoginActivity_userId_createdAt_idx" ON "LoginActivity" ("userId", "createdAt")`)
        report.steps.push({ step: 'index-LoginActivity', status: 'success' })
      }
    } catch (e: any) {
      report.steps.push({ step: 'index-LoginActivity', status: 'error', message: e.message })
    }

    // ─── STEP 4: Create unique indexes on unique fields ───────
    const uniqueIndexes = [
      { table: 'Account', columns: ['provider', 'providerAccountId'], name: 'Account_provider_providerAccountId_key' },
      { table: 'Session', columns: ['sessionToken'], name: 'Session_sessionToken_key' },
      { table: 'VerificationToken', columns: ['identifier', 'token'], name: 'VerificationToken_identifier_token_key' },
      { table: 'CMSPage', columns: ['slug'], name: 'CMSPage_slug_key' },
      { table: 'AIAgentDailyStat', columns: ['agentId', 'date'], name: 'AIAgentDailyStat_agentId_date_key' },
      { table: 'SoftwareFeedback', columns: ['userId'], name: 'SoftwareFeedback_userId_key' },
    ]
    for (const idx of uniqueIndexes) {
      try {
        const idxExists = await db.$queryRaw<{ exists: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE indexname = ${idx.name}
          ) as exists
        `
        if (!idxExists[0]?.exists) {
          const cols = idx.columns.map(c => `"${c}"`).join(', ')
          await db.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "${idx.name}" ON "${idx.table}" (${cols})`)
        }
      } catch (e: any) {
        // ignore — index may already exist or have conflicting data
        report.steps.push({ step: `index-${idx.name}`, status: 'warning', message: e.message })
      }
    }

    // ─── STEP 6: Final stats ─────────
    const finalStatsRaw = await db.$queryRaw<any[]>`
      SELECT
        (SELECT COUNT(*) FROM "User") as users,
        (SELECT COUNT(*) FROM "Job") as jobs,
        (SELECT COUNT(*) FROM "CorporateProfile") as companies
    `
    // Convert BigInt to Number for JSON serialization
    const finalStats = finalStatsRaw[0] ? {
      users: Number(finalStatsRaw[0].users),
      jobs: Number(finalStatsRaw[0].jobs),
      companies: Number(finalStatsRaw[0].companies),
    } : { users: 0, jobs: 0, companies: 0 }
    report.finalStats = finalStats
    report.completedAt = new Date().toISOString()

    return NextResponse.json({
      success: true,
      message: "Schema fix complete. No users were created or modified.",
      report,
    })
  } catch (error: any) {
    console.error('[fix-schema] Error:', error)
    return NextResponse.json({
      error: 'Schema fix failed',
      details: error.message,
      stack: process.env.NODE_ENV === 'development' ? error.stack : undefined,
    }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  // Same as GET — allow POST too for convenience
  return GET(request)
}
