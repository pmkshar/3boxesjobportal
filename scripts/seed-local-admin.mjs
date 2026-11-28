// Creates a local test admin (superadmin@3boxesjobs.com / demo123) in the DB
// pointed to by the local .env, so the admin application can be browser-tested
// locally without touching production data.
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const db = new PrismaClient()

async function main() {
  const existing = await db.user.findUnique({ where: { email: 'superadmin@3boxesjobs.com' } })
  if (existing) {
    console.log('superadmin already exists:', existing.id)
    return
  }
  const user = await db.user.create({
    data: {
      email: 'superadmin@3boxesjobs.com',
      name: 'Super Admin',
      role: 'SUPER_ADMIN',
      password: await bcrypt.hash('demo123', 10),
      isActive: true,
      emailVerified: true,
    },
  })
  console.log('created superadmin:', user.id)
}

main()
  .catch((e) => { console.error('SEED FAILED:', e.message); process.exit(1) })
  .finally(() => db.$disconnect())
