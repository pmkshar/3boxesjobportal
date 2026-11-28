import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()
try {
  const users = await db.user.count()
  const admin = await db.user.findFirst({ where: { email: 'superadmin@3boxesjobs.com' }, select: { id: true, role: true } })
  console.log('users:', users, '| superadmin exists:', !!admin)
} catch (e) {
  console.log('DB ERROR:', e.message.slice(0, 120))
} finally { await db.$disconnect() }
