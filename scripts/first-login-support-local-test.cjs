/**
 * Local integration test — first sign-in steps, iSmarq AI chat and support requests.
 *
 * Runs against the local dev server (next dev -p 3000) and its SQLite database:
 *   1. refuses to run when e-mail could really be sent (SMTP host saved or RESEND_API_KEY set)
 *   2. creates three throwaway users (an admin, an invited user that signs in, an invited user
 *      that never does), exercises the routes and prints one PASS / FAIL line per check
 *   3. removes everything it created
 *
 * Usage: node scripts/first-login-support-local-test.cjs
 */
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')

const BASE = process.env.TEST_BASE || 'http://localhost:3000'
const prisma = new PrismaClient()
const stamp = Date.now().toString(36)
const passwords = crypto.randomBytes(9).toString('base64url')
// Upper case, lower case and a number, but no special character — valid under the portal's rule.
const newPassword = 'Fltest' + crypto.randomInt(1000, 9999) + 'xy'

let failures = 0
function check(name, ok, detail = '') {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}

// Each run gets its own client address, so the per-IP rate limits of earlier runs do not apply.
const TEST_IP = `203.0.113.${10 + (Date.now() % 200)}`

async function call(path, { method = 'GET', body, token } = {}) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      'X-Forwarded-For': TEST_IP,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try { data = await response.json() } catch { /* not JSON */ }
  return { status: response.status, data }
}

async function chat(text, role) {
  const response = await fetch(BASE + '/api/support/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': TEST_IP },
    body: JSON.stringify({ messages: [{ role: 'user', text }], role }),
  })
  const raw = await response.text()
  const events = raw.split('\n').filter((line) => line.startsWith('data:')).map((line) => JSON.parse(line.slice(5)))
  return {
    status: response.status,
    meta: events.find((event) => event.t === 'meta') || null,
    done: events.find((event) => event.t === 'done') || null,
    answer: events.filter((event) => event.t === 'delta').map((event) => event.text).join(''),
  }
}

async function main() {
  // 1. Nothing in this test may reach a real mailbox.
  const savedHost = await prisma.siteSetting.findFirst({ where: { key: 'smtpHost' } }).catch(() => null)
  if ((savedHost && savedHost.value.trim()) || process.env.RESEND_API_KEY) {
    console.log('STOP: e-mail is configured in this environment — the test would send real messages.')
    process.exit(2)
  }

  const hash = await bcrypt.hash(passwords, 10)
  const admin = await prisma.user.create({
    data: { email: `fl-admin-${stamp}@example.test`, name: 'FL Test Admin', role: 'SUPER_ADMIN', password: hash, emailVerified: true },
  })
  const invited = await prisma.user.create({
    data: {
      email: `fl-invited-${stamp}@example.test`, name: 'FL Test Company', role: 'CORPORATE', password: hash,
      emailVerified: true, invitationSent: true, invitedAt: new Date(), mustChangePassword: true,
    },
  })
  const waiting = await prisma.user.create({
    data: {
      email: `fl-waiting-${stamp}@example.test`, name: 'FL Test Waiting', role: 'JOB_SEEKER', password: hash,
      emailVerified: true, invitationSent: true, invitedAt: new Date(), mustChangePassword: true,
    },
  })
  console.log(`Test accounts created (${admin.email}, ${invited.email}, ${waiting.email})`)

  try {
    // ── First sign-in of an invited user ───────────────────────────
    const first = await call('/api/auth/login', { method: 'POST', body: { email: invited.email, password: passwords } })
    check('login of an invited user succeeds', first.status === 200 && !!first.data?.token, `status ${first.status}`)
    check('login response marks firstLogin', first.data?.user?.firstLogin === true, `firstLogin=${first.data?.user?.firstLogin}`)
    check('login response marks mustChangePassword', first.data?.user?.mustChangePassword === true)
    check('login response marks hasPassword', first.data?.user?.hasPassword === true)

    // The alert runs after the response; give the server a moment to write the entry.
    let firstSignInAudits = 0
    for (let attempt = 0; attempt < 20 && firstSignInAudits === 0; attempt += 1) {
      firstSignInAudits = await prisma.auditLog.count({ where: { action: 'FIRST_LOGIN', actorEmail: invited.email } })
      if (firstSignInAudits === 0) await new Promise((resolve) => setTimeout(resolve, 250))
    }
    check('audit trail has the FIRST_LOGIN entry', firstSignInAudits >= 1, `rows: ${firstSignInAudits}`)
    const notified = await prisma.notification.findFirst({ where: { userId: admin.id, title: { startsWith: 'First sign-in' } } })
    check('administrator received the in-app first sign-in notification', !!notified, notified ? notified.title : 'none')
    check('notification links to the Invite page', notified?.link === '/invite', String(notified?.link))

    // ── Required password change ───────────────────────────────────
    const token = first.data?.token
    const withoutToken = await call('/api/auth/change-password', { method: 'POST', body: { currentPassword: passwords, newPassword } })
    check('change-password without a token is refused', withoutToken.status === 401, `status ${withoutToken.status}`)
    const wrongCurrent = await call('/api/auth/change-password', { method: 'POST', token, body: { currentPassword: 'not-the-password', newPassword } })
    check('wrong current password is refused (400, user stays signed in)', wrongCurrent.status === 400 && /incorrect/i.test(wrongCurrent.data?.error || ''), `status ${wrongCurrent.status}`)
    const weak = await call('/api/auth/change-password', { method: 'POST', token, body: { currentPassword: passwords, newPassword: 'abc' } })
    check('weak new password is refused', weak.status === 400, weak.data?.error || `status ${weak.status}`)
    const noSpecial = await call('/api/auth/change-password', {
      method: 'POST', token, body: { currentPassword: passwords, newPassword },
    })
    check('password with upper, lower, number and no special character is accepted', noSpecial.status === 200, `status ${noSpecial.status} ${noSpecial.data?.error || ''}`)
    check('mustChangePassword is cleared in the database', (await prisma.user.findUnique({ where: { id: invited.id } }))?.mustChangePassword === false)

    const again = await call('/api/auth/login', { method: 'POST', body: { email: invited.email, password: newPassword } })
    check('second sign-in works with the new password', again.status === 200 && !!again.data?.token, `status ${again.status}`)
    check('second sign-in is not a first sign-in', again.data?.user?.firstLogin === false && again.data?.user?.mustChangePassword === false)
    check('still exactly one FIRST_LOGIN audit entry', (await prisma.auditLog.count({ where: { action: 'FIRST_LOGIN', actorEmail: invited.email } })) === 1)

    // ── First-login feedback ───────────────────────────────────────
    const feedback = await call('/api/feedback', {
      method: 'POST', token: again.data?.token, body: { liked: false, comment: 'The password from the e-mail had a character I could not type.', source: 'first-login' },
    })
    check('first-login feedback with a reported issue is saved', feedback.status === 200 && feedback.data?.saved === true, `status ${feedback.status}`)
    const saved = await prisma.softwareFeedback.findUnique({ where: { userId: invited.id } })
    check('feedback row stores the comment', saved?.liked === false && !!saved?.comment)

    // ── Invite page data ───────────────────────────────────────────
    const adminLogin = await call('/api/auth/login', { method: 'POST', body: { email: admin.email, password: passwords } })
    const invite = await call('/api/admin/invite', { token: adminLogin.data?.token })
    check('admin can read the Invite page data', invite.status === 200, `status ${invite.status}`)
    const invitedRow = (invite.data?.companies || []).find((row) => row.id === invited.id)
    const waitingRow = (invite.data?.candidates || []).find((row) => row.id === waiting.id)
    check('invited user who signed in shows lastLoginAt', !!invitedRow?.lastLoginAt, String(invitedRow?.lastLoginAt))
    check('invited user who never signed in has lastLoginAt null', waitingRow && waitingRow.lastLoginAt === null)
    check('stats count signed-in companies', (invite.data?.stats?.signedInCompanies || 0) >= 1, `signedInCompanies=${invite.data?.stats?.signedInCompanies}`)

    // ── iSmarq AI chat ─────────────────────────────────────────────
    const questions = [
      ['I forgot my password', 'GUEST', 'forgot_password'],
      ['i cant log in it says invalid', 'JOB_SEEKER', 'login_problem'],
      ['it asked me to change my password when i signed in', 'CORPORATE', 'first_login'],
      ['How do I find jobs?', 'JOB_SEEKER', 'find_jobs'],
      ['How do I post a job?', 'CORPORATE', 'post_job'],
      ['What does a plan cost?', 'GUEST', 'pricing'],
      ['where do I add my cv', 'JOB_SEEKER', 'cv_resume'],
      ['how long is the company verification', 'CORPORATE', 'company_verification'],
      ['i want to talk to a person', 'GUEST', 'support'],
      ['what can you do', 'GUEST', 'capabilities'],
      ['view my job applications', 'CORPORATE', 'apply'],
      // Everyday questions that fell through or were mis-routed before the knowledge base grew.
      ['How do I create an account?', 'GUEST', 'register'],
      ['How do I register as a job seeker?', 'JOB_SEEKER', 'register'],
      ['I got an invitation email, how do I register?', 'GUEST', 'first_login'],
      ['Is 3 Boxes Jobs free for job seekers?', 'JOB_SEEKER', 'pricing'],
      ['Do you have a mobile app?', 'GUEST', 'mobile_app'],
      ['How do I change my email address?', 'JOB_SEEKER', 'account_profile'],
      ['How do I withdraw my application?', 'JOB_SEEKER', 'apply'],
    ]
    let kbHits = 0
    const answers = new Map()
    for (const [text, role, expected] of questions) {
      const result = await chat(text, role)
      const ok = result.status === 200 && result.meta?.engine === 'kb' && result.meta?.intent === expected && result.answer.length > 20 && result.done?.t === 'done'
      if (ok) kbHits += 1
      answers.set(text, result.answer || '')
      check(`chat "${text}" [${role}] → ${expected}`, ok, result.meta ? `engine=${result.meta.engine} intent=${result.meta.intent}` : `status ${result.status}`)
    }
    check('every knowledge-base question was answered instantly from the knowledge base', kbHits === questions.length, `${kbHits}/${questions.length}`)
    check('invitation question is told that no registration is needed', /do not need to register/i.test(answers.get('I got an invitation email, how do I register?') || ''))
    check('free-for-job-seekers question gets the plan answer', /free of charge/i.test(answers.get('Is 3 Boxes Jobs free for job seekers?') || ''))
    check('e-mail address change is handed to the team', /cannot be changed by yourself/i.test(answers.get('How do I change my email address?') || ''))
    check('withdrawal answer says there is no self-service option', /no self-service option to withdraw/i.test(answers.get('How do I withdraw my application?') || ''))
    check('mobile app answer names the three options', /Download Android App/.test(answers.get('Do you have a mobile app?') || '') && /Install as Web App/.test(answers.get('Do you have a mobile app?') || ''))

    const open = await chat('My cousin wants to move to Pune next spring, which area is best?', 'GUEST')
    console.log(`INFO  open question → engine=${open.meta?.engine} intent=${open.meta?.intent ?? '-'} done.failed=${open.done?.failed} offerRequest=${open.done?.offerRequest}`)
    console.log(`INFO  answer: ${open.answer.slice(0, 160)}`)
    check('open question still ends with a complete answer', open.status === 200 && open.answer.length > 10 && !!open.done)
    const empty = await call('/api/support/chat', { method: 'POST', body: { messages: [] } })
    check('chat without a question is refused', empty.status === 400, `status ${empty.status}`)

    // ── Support requests ───────────────────────────────────────────
    const noAddress = await call('/api/support/request', { method: 'POST', body: { category: 'jobs', message: 'I cannot open the jobs list.' } })
    check('guest support request without an e-mail address is refused', noAddress.status === 400, `status ${noAddress.status}`)
    const short = await call('/api/support/request', { method: 'POST', body: { message: 'hi', email: 'someone@example.test' } })
    check('support request that is too short is refused', short.status === 400, `status ${short.status}`)
    const guest = await call('/api/support/request', {
      method: 'POST',
      body: {
        category: 'not-a-category', message: 'The jobs page does not load on my phone.', email: 'Someone@Example.test',
        page: '/find-jobs', conversation: [{ role: 'user', text: 'jobs page is blank' }, { role: 'assistant', text: 'Open Find Jobs…' }],
      },
    })
    check('guest support request is recorded (e-mail cannot be sent locally → 502 with the support address)', guest.status === 502 && /support@3boxesjobs\.com/.test(guest.data?.error || '') && /^SR-[0-9A-F]{6}$/.test(guest.data?.ref || ''), `status ${guest.status} ref=${guest.data?.ref}`)
    const guestAudit = await prisma.auditLog.findFirst({ where: { action: 'SUPPORT_REQUEST', entityId: guest.data?.ref } })
    check('guest support request is in the audit trail under the address given', !!guestAudit && guestAudit.actorEmail === 'someone@example.test' && guestAudit.actorRole === null, guestAudit ? `${guestAudit.actorEmail} / ${guestAudit.actorRole}` : 'none')
    check('unknown category falls back to "Something else"', /Something else/.test(guestAudit?.details || ''), guestAudit?.details?.slice(0, 40))
    const categorised = await call('/api/support/request', {
      method: 'POST', body: { category: 'jobs', message: 'The job search shows no results for Chennai.', email: 'someone@example.test' },
    })
    const categorisedAudit = await prisma.auditLog.findFirst({ where: { action: 'SUPPORT_REQUEST', entityId: categorised.data?.ref } })
    check('a valid category is kept on the request', categorised.status === 502 && /Finding or applying to jobs/.test(categorisedAudit?.details || ''), categorisedAudit?.details?.slice(0, 60))
    const fallbackNote = await prisma.notification.findFirst({ where: { userId: admin.id, title: { startsWith: 'Support request SR-' } } })
    check('administrator gets an in-app note when the e-mail could not be sent', !!fallbackNote, fallbackNote ? fallbackNote.title : 'none')

    const signedIn = await call('/api/support/request', {
      method: 'POST', token: again.data?.token,
      body: { message: 'Please update my company name.', email: 'not-mine@example.test' },
    })
    const signedAudit = await prisma.auditLog.findFirst({ where: { action: 'SUPPORT_REQUEST', entityId: signedIn.data?.ref } })
    check('signed-in support request uses the account address and name', signedIn.status === 502 && signedAudit?.actorEmail === invited.email && signedAudit.actorRole === 'CORPORATE' && signedAudit.actorName === 'FL Test Company', `status ${signedIn.status}`)

    for (let index = 0; index < 5; index += 1) {
      await call('/api/support/request', { method: 'POST', body: { message: 'Rate limit probe number ' + index, email: 'limiter@example.test' } })
    }
    const limited = await call('/api/support/request', { method: 'POST', body: { message: 'One more request please', email: 'limiter@example.test' } })
    check('support requests are rate limited', limited.status === 429, `status ${limited.status}`)
  } finally {
    const refs = await prisma.auditLog.findMany({ where: { actorEmail: { in: [invited.email, admin.email, waiting.email, 'someone@example.test', 'limiter@example.test', 'not-mine@example.test'] } }, select: { entityId: true } })
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorEmail: { in: [invited.email, admin.email, waiting.email, 'someone@example.test', 'limiter@example.test', 'not-mine@example.test'] } }, { entityId: { in: refs.map((row) => row.entityId).filter(Boolean) } }] },
    })
    await prisma.notification.deleteMany({ where: { OR: [{ userId: admin.id }, { title: { startsWith: 'First sign-in' } }, { title: { startsWith: 'Support request SR-' } }] } })
    await prisma.loginActivity.deleteMany({ where: { userId: { in: [invited.id, admin.id, waiting.id] } } })
    for (const id of [invited.id, admin.id, waiting.id]) await prisma.user.deleteMany({ where: { id } })
    console.log('Test accounts and their rows removed.')
  }
}

main()
  .catch((error) => { failures += 1; console.error('ERROR', error) })
  .finally(async () => {
    await prisma.$disconnect()
    console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`)
    process.exit(failures === 0 ? 0 : 1)
  })
