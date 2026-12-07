/**
 * Counts what the local database still holds for the throwaway test accounts
 * (browser check: ui-invited-*, integration test: fl-*). Every count must be 0
 * once the tests have finished.
 *
 * Usage: node scripts/test-data-leftovers.cjs
 */
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

async function main() {
  const users = await prisma.user.count({ where: { email: { startsWith: 'ui-invited-' } } })
  const flUsers = await prisma.user.count({ where: { email: { startsWith: 'fl-' } } })
  const audit = await prisma.auditLog.count({ where: { actorEmail: { startsWith: 'ui-invited-' } } })
  const flAudit = await prisma.auditLog.count({ where: { OR: [{ actorEmail: { startsWith: 'fl-' } }, { actorEmail: 'someone@example.test' }] } })
  const notifications = await prisma.notification.count({ where: { OR: [{ title: { startsWith: 'First sign-in: UI Test Company' } }, { title: { startsWith: 'First sign-in: FL ' } }, { title: { startsWith: 'Support request SR-' } }] } })
  const feedback = await prisma.softwareFeedback.count({ where: { user: { email: { startsWith: 'ui-invited-' } } } })
  const admins = await prisma.user.count({ where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] } } })
  console.log(JSON.stringify({ 'browser test users': users, 'integration test users': flUsers, 'browser test audit rows': audit, 'integration test audit rows': flAudit, 'test notifications': notifications, 'browser test feedback rows': feedback, 'admin accounts in local database': admins }, null, 1))
}

main()
  .catch((error) => { console.error(error); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
