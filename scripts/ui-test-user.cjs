/**
 * Throwaway account for the browser check of the first-login steps and iSmarq AI.
 *
 * Local only: creates an invited user that has never signed in and whose password must be
 * changed, and writes its sign-in details to a file that is read by the browser commands
 * (never printed). `remove` deletes the account together with the rows it produced.
 *
 * Usage: node scripts/ui-test-user.cjs create | remove
 */
const fs = require('fs')
const path = require('path')
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')

const prisma = new PrismaClient()
const FILE = '/tmp/render/ui-user.json'
const stamp = Date.now().toString(36)

async function create() {
  const password = 'Ui' + crypto.randomBytes(9).toString('base64url') + '7a'
  const user = await prisma.user.create({
    data: {
      email: `ui-invited-${stamp}@example.test`,
      name: 'UI Test Company',
      role: 'CORPORATE',
      password: await bcrypt.hash(password, 10),
      emailVerified: true,
      invitationSent: true,
      invitedAt: new Date(),
      mustChangePassword: true,
    },
  })
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  fs.writeFileSync(FILE, JSON.stringify({ id: user.id, email: user.email, password }))
  console.log('Browser test account created:', user.email)
}

async function remove() {
  let id = null
  if (fs.existsSync(FILE)) {
    id = JSON.parse(fs.readFileSync(FILE, 'utf8')).id
  } else {
    // The details file is gone: fall back to the account address, so earlier runs are cleaned too.
    const user = await prisma.user.findFirst({ where: { email: { startsWith: 'ui-invited-' } }, select: { id: true } })
    id = user?.id ?? null
  }
  if (!id) {
    console.log('Nothing to remove.')
    return
  }
  // Sign-in audit entries carry the address of the account, not its id — remove those as well.
  await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: id }, { actorEmail: { startsWith: 'ui-invited-' } }] } })
  await prisma.notification.deleteMany({ where: { OR: [{ userId: id }, { title: { startsWith: 'First sign-in: UI Test Company' } }] } })
  await prisma.loginActivity.deleteMany({ where: { userId: id } })
  await prisma.softwareFeedback.deleteMany({ where: { userId: id } })
  await prisma.user.deleteMany({ where: { id } })
  fs.rmSync(FILE, { force: true })
  console.log('Browser test account removed.')
}

const command = process.argv[2]
if (command === 'create') {
  create()
    .catch((error) => { console.error(error); process.exitCode = 1 })
    .finally(() => prisma.$disconnect())
} else if (command === 'remove') {
  remove()
    .catch((error) => { console.error(error); process.exitCode = 1 })
    .finally(() => prisma.$disconnect())
} else {
  console.log('Usage: node scripts/ui-test-user.cjs create | remove')
  prisma.$disconnect()
}
