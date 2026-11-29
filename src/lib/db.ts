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

export const db = globalForPrisma.prisma ?? createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
