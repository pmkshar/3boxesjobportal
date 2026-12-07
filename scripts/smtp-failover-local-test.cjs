/**
 * Local test of the SMTP port failover — proves that a refused or blocked SMTP port no
 * longer breaks delivery: the sender moves to the next standard port and gets an SMTP-level
 * answer from the mail server.
 *
 * Safety: the test never sends an e-mail. It saves SMTP settings WITHOUT a password, so the
 * mail server rejects the message at the AUTH step — a server response proves the connection
 * worked and nothing left the building. It refuses to run when RESEND_API_KEY is set, when
 * the local database already has an SMTP host configured, or when a password is involved.
 *
 * Run against the local dev server (next dev -p 3000): node scripts/smtp-failover-local-test.cjs
 */
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')

const BASE = 'http://localhost:3000'
const HOST = 'md-in-59.webhostbox.net' // the mail host behind 103.50.162.156 (ports 465 and 587 accept connections)

const prisma = new PrismaClient()
const stamp = Date.now().toString(36)
const password = 'Smtptest' + crypto.randomInt(1000, 9999) + 'ab'
let failures = 0

function check(name, ok, detail = '') {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}

async function call(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try { data = await response.json() } catch { /* not JSON */ }
  return { status: response.status, data }
}

function smtpSettings(port, secure) {
  return {
    smtpHost: HOST,
    smtpPort: String(port),
    smtpSecure: secure,
    smtpUser: '',
    smtpPassword: '',
    smtpFromEmail: 'no-reply@3boxesjobs.com',
    smtpFromName: '3 Boxes Jobs',
    smtpReplyTo: '',
  }
}

async function runTestEmail(token, label) {
  const started = Date.now()
  const result = await call('/api/admin/settings?action=test-email', {
    method: 'POST',
    token,
    body: { to: `smtp-test-${stamp}@example.test` },
  })
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  console.log(`INFO  ${label} → status ${result.status} in ${seconds}s note=${result.data?.note || '-'} provider=${result.data?.provider || '-'}`)
  console.log(`INFO  error: ${result.data?.error || '(none)'}`)
  return result
}

async function main() {
  if (process.env.RESEND_API_KEY) {
    console.error('ABORT: RESEND_API_KEY is set in this environment — the test could send real mail.')
    process.exit(2)
  }
  const existingHost = await prisma.siteSetting.findUnique({ where: { key: 'smtpHost' } })
  if (existingHost?.value) {
    console.error(`ABORT: an SMTP host is already configured locally (${existingHost.value}) — refusing to touch real settings.`)
    process.exit(2)
  }

  const hash = await bcrypt.hash(password, 10)
  const admin = await prisma.user.create({
    data: { email: `smtp-admin-${stamp}@example.test`, name: 'SMTP Test Admin', role: 'SUPER_ADMIN', password: hash, emailVerified: true },
  })
  const login = await call('/api/auth/login', { method: 'POST', body: { email: admin.email, password } })
  const token = login.data?.token
  check('administrator login succeeds', login.status === 200 && !!token, `status ${login.status}`)

  try {
    // ── Scenario 1: saved port 4650 — nothing listens there, refused at once; no port known to work yet ──
    await call('/api/admin/settings', { method: 'PUT', token, body: { settings: smtpSettings(4650, false) } })
    const b = await runTestEmail(token, 'port 4650 (refused)')
    check(
      'a refused port is failovered and the mail server answers at the SMTP level',
      b.status === 200 && b.data?.success === false && /550|refused the message|authentication/i.test(b.data?.error || '') && !/ECONNREFUSED/i.test(b.data?.error || ''),
      `error=${(b.data?.error || '').slice(0, 90)}`
    )
    check('the answer tells which port works', !!b.data?.note && /port 587|port 465/.test(b.data.note), b.data?.note || '')

    // ── Scenario 2: saved port 25 — blocked on cloud platforms, filtered here (slow timeout) ──
    await call('/api/admin/settings', { method: 'PUT', token, body: { settings: smtpSettings(25, false) } })
    const a = await runTestEmail(token, 'port 25 (blocked/filtered)')
    check(
      'port 25 is skipped for a port that answers',
      a.status === 200 && a.data?.success === false && /550|refused the message|authentication/i.test(a.data?.error || '') && !/ECONNREFUSED/i.test(a.data?.error || ''),
      `error=${(a.data?.error || '').slice(0, 90)}`
    )
    check('the answer tells which port works', !!a.data?.note && /port 587|port 465/.test(a.data.note), a.data?.note || '')

    // ── Scenario 3: saved port 587 — connects directly, no note needed ──
    await call('/api/admin/settings', { method: 'PUT', token, body: { settings: smtpSettings(587, false) } })
    const c = await runTestEmail(token, 'port 587 (correct)')
    check(
      'the saved port is used unchanged when it works',
      c.status === 200 && c.data?.success === false && /550|refused the message|authentication/i.test(c.data?.error || '') && !c.data?.note,
      `error=${(c.data?.error || '').slice(0, 90)}`
    )

    // ── Cleanup: remove the test SMTP settings while the admin session is still valid ──
    await call('/api/admin/settings', { method: 'PUT', token, body: { settings: {}, clearKeys: ['smtpHost', 'smtpPort', 'smtpSecure', 'smtpUser', 'smtpPassword', 'smtpFromEmail', 'smtpFromName', 'smtpReplyTo'] } })
    const view = await call('/api/admin/settings', { method: 'GET', token })
    console.log(`INFO  settings after cleanup: provider=${view.data?.email?.provider || '?'}`)
    check('local SMTP settings are cleared again', (view.data?.email?.provider || '') === 'none')
  } finally {
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorEmail: { startsWith: 'smtp-admin-' } }, { details: { contains: 'smtp-test-' } }] } })
    await prisma.loginActivity.deleteMany({ where: { userId: admin.id } })
    await prisma.user.deleteMany({ where: { id: admin.id } })
  }
}

main()
  .catch((error) => { console.error(error); failures += 1 })
  .finally(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: 'smtp-admin-' } } }).catch(() => {})
    await prisma.$disconnect()
    console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`)
    process.exit(failures === 0 ? 0 : 1)
  })
