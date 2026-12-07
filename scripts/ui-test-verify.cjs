/**
 * Prints what the local database holds for the browser test account
 * (feedback answer, audit entries, administrator notification).
 *
 * Usage: node scripts/ui-test-verify.cjs
 */
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const feedback = await prisma.softwareFeedback.findMany({
    where: { user: { email: { startsWith: 'ui-invited-' } } },
    select: { liked: true, comment: true, updatedAt: true },
  })
  console.log('feedback rows:', JSON.stringify(feedback, null, 1))

  const audit = await prisma.auditLog.findMany({
    where: { actorEmail: { startsWith: 'ui-invited-' } },
    select: { action: true, entityType: true, entityLabel: true, details: true, ip: true },
    orderBy: { createdAt: 'asc' },
  })
  console.log('audit entries:', JSON.stringify(audit, null, 1))

  const notifications = await prisma.notification.findMany({
    where: { title: { startsWith: 'First sign-in: UI Test Company' } },
    select: { title: true, message: true, link: true, type: true },
  })
  console.log('admin notifications:', JSON.stringify(notifications, null, 1))
}

main()
  .catch((error) => { console.error(error); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
