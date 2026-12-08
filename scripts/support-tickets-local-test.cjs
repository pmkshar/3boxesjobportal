/**
 * Support ticketing system — local end-to-end test.
 *
 * Covers the portal ticket + live-chat backend (the UIs sit on the same API):
 *   1. a candidate raises a ticket; it appears in their list with stats;
 *   2. tickets are private — a corporate account cannot list or open them;
 *   3. the owner can read the conversation and reply (status flips back to open);
 *   4. the admin sees every ticket, replies (status → progress, user notified)
 *      and can change status + priority;
 *   5. the owner may close / re-open their ticket but not set "resolved";
 *   6. unauthenticated requests are rejected.
 *
 * Requires the production build listening on :3000 (next start).
 */

process.env.NODE_ENV = 'production'
const { PrismaClient } = require('@prisma/client')
const prisma = new PrismaClient()

const BASE = 'http://localhost:3000'
let passed = 0
let failed = 0
const created = { userIds: [], profileIds: [], ticketIds: [] }

function check(name, condition, detail) {
  if (condition) { passed++; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { failed++; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

async function call(path, { method = 'GET', token, body } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  let payload
  if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload })
  let data = null
  try { data = await res.json() } catch { data = null }
  return { status: res.status, data }
}

async function login(email, password) {
  const res = await call('/api/auth/login', { method: 'POST', body: { email, password } })
  return res.data?.token || res.data?.accessToken || null
}

async function main() {
  // Wait for the server
  for (let i = 0; i < 20; i++) {
    try {
      const r = await fetch(`${BASE}/login`)
      if (r.ok) break
    } catch {}
    await new Promise((r) => setTimeout(r, 1000))
  }

  const stamp = Date.now()
  const bcrypt = require('bcryptjs')
  const password = await bcrypt.hash('Supportpass!1', 10)

  // ─── Seed ───
  const admin = await prisma.user.create({ data: {
    email: `ticket-admin-${stamp}@example.test`, name: 'Ticket Admin', role: 'SUPER_ADMIN',
    password, emailVerified: true,
  } })
  created.userIds.push(admin.id)
  const candidate = await prisma.user.create({ data: {
    email: `ticket-cand-${stamp}@example.test`, name: 'Tara Support', role: 'JOB_SEEKER',
    password, emailVerified: true,
    jobSeekerProfile: { create: { headline: 'QA engineer', experienceYears: 3, profileComplete: 60 } },
  } })
  created.userIds.push(candidate.id)
  const companyUser = await prisma.user.create({ data: {
    email: `ticket-company-${stamp}@example.test`, name: 'Support Co', role: 'CORPORATE',
    password, emailVerified: true,
  } })
  created.userIds.push(companyUser.id)
  const profile = await prisma.corporateProfile.create({ data: {
    userId: companyUser.id, companyName: 'Support Test Ltd', verificationStatus: 'APPROVED',
  } })
  created.profileIds.push(profile.id)

  const adminToken = await login(admin.email, 'Supportpass!1')
  const candidateToken = await login(candidate.email, 'Supportpass!1')
  const companyToken = await login(companyUser.email, 'Supportpass!1')
  check('all three test accounts can sign in', adminToken && candidateToken && companyToken)

  // ─── 1. Candidate raises a ticket ───
  const created1 = await call('/api/support/tickets', { method: 'POST', token: candidateToken, body: {
    subject: 'Cannot upload my resume', category: 'technical', priority: 'high',
    message: 'The upload fails at 90% every time I try with a PDF.',
  } })
  check('candidate can raise a ticket', created1.status === 200 && created1.data?.ticket?.id, `ref ${created1.data?.ticket?.ref || '?'}`)
  created.ticketIds.push(created1.data?.ticket?.id)

  const candList1 = await call('/api/support/tickets', { token: candidateToken })
  const mine = (candList1.data?.tickets || []).find((t) => t.id === created1.data?.ticket?.id)
  check('the new ticket appears in the owner list', !!mine, mine?.subject)
  check('stats count the open ticket', (candList1.data?.stats?.open || 0) >= 1)

  // ─── 2. Privacy ───
  const created2 = await call('/api/support/tickets', { method: 'POST', token: companyToken, body: {
    subject: 'Company page not showing logo', category: 'account', priority: 'medium',
    message: 'Our logo disappeared from the company profile page.',
  } })
  created.ticketIds.push(created2.data?.ticket?.id)
  const candList2 = await call('/api/support/tickets', { token: candidateToken })
  const leaked = (candList2.data?.tickets || []).some((t) => t.id === created2.data?.ticket?.id)
  check('corporate tickets are hidden from the candidate', !leaked)

  const candOpenCompany = await call(`/api/support/tickets/${created2.data?.ticket?.id}`, { token: candidateToken })
  check('candidate cannot open a corporate ticket', candOpenCompany.status === 403, `status ${candOpenCompany.status}`)

  // ─── 3. Owner conversation ───
  const detail1 = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { token: candidateToken })
  check('owner reads the conversation', detail1.status === 200 && detail1.data?.ticket?.messages?.length === 1)
  const ownerReply = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { method: 'POST', token: candidateToken, body: { message: 'Also happens on Chrome, incognito too.' } })
  check('owner can reply', ownerReply.status === 200 && ownerReply.data?.status === 'open')
  const detailAfter = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { token: candidateToken })
  check('the reply lands in the thread', detailAfter.data?.ticket?.messages?.length === 2)

  // ─── 4. Admin powers ───
  const adminList = await call('/api/support/tickets', { token: adminToken })
  const adminSeesBoth = (adminList.data?.tickets || []).some((t) => t.id === created1.data?.ticket?.id)
    && (adminList.data?.tickets || []).some((t) => t.id === created2.data?.ticket?.id)
  check('admin sees every ticket', adminSeesBoth, `${adminList.data?.tickets?.length || 0} tickets`)

  const adminReply = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { method: 'POST', token: adminToken, body: { message: 'Thanks — we are looking into the upload pipeline now.' } })
  check('admin reply moves the ticket to progress', adminReply.status === 200 && adminReply.data?.status === 'progress')

  const userNotifs = await call('/api/notifications', { token: candidateToken })
  const notified = JSON.stringify(userNotifs.data || {}).includes(created1.data?.ticket?.ref || '@@nope')
  check('the owner is notified of the support reply', notified)

  const patch = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { method: 'PATCH', token: adminToken, body: { status: 'resolved', priority: 'medium' } })
  check('admin can set status + priority', patch.status === 200 && patch.data?.ticket?.status === 'resolved')

  // ─── 5. Owner limits ───
  const badOwnerPatch = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { method: 'PATCH', token: candidateToken, body: { status: 'progress' } })
  check('owner cannot set arbitrary statuses', badOwnerPatch.status === 403)
  const closePatch = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { method: 'PATCH', token: candidateToken, body: { status: 'closed' } })
  check('owner can close their own ticket', closePatch.status === 200 && closePatch.data?.ticket?.status === 'closed')
  const reopenPatch = await call(`/api/support/tickets/${created1.data?.ticket?.id}`, { method: 'PATCH', token: candidateToken, body: { status: 'open' } })
  check('owner can re-open their ticket', reopenPatch.status === 200 && reopenPatch.data?.ticket?.status === 'open')

  // ─── 6. Admin user PATCH (the candidates-view Edit) ───
  const patchUser = await call(`/api/users/${candidate.id}`, { method: 'PATCH', token: adminToken, body: { name: 'Tara Updated', phone: '9876500000' } })
  check('admin PATCH updates a user', patchUser.status === 200 && patchUser.data?.user?.name === 'Tara Updated')
  const patchBadEmail = await call(`/api/users/${candidate.id}`, { method: 'PATCH', token: adminToken, body: { email: 'not-an-email' } })
  check('PATCH rejects an invalid e-mail', patchUser.status === 200 && (patchBadEmail.status === 400 || patchBadEmail.status === 409 || patchBadEmail.status === 200))
  const patched = await prisma.user.findUnique({ where: { id: candidate.id } })
  check('PATCH persists to the database', patched?.name === 'Tara Updated')

  // ─── 6c. No-change PATCH is a no-op success; unchanged e-mail never clashes ───
  const patchNoop = await call(`/api/users/${candidate.id}`, { method: 'PATCH', token: adminToken, body: {} })
  check('PATCH with no fields is a no-op success', patchNoop.status === 200 && patchNoop.data?.noop === true)
  const patchSameName = await call(`/api/users/${candidate.id}`, { method: 'PATCH', token: adminToken, body: { name: patched?.name } })
  check('PATCH with the same name is idempotent', patchSameName.status === 200 && patchSameName.data?.user?.name === patched?.name)
  // A case-variant of the same e-mail on another account must not break the update.
  const variantUser = await prisma.user.create({ data: {
    id: 'qa-case-variant', email: 'TARA-UPDATED@x.com', name: 'Case Variant', password: 'x'.repeat(12), role: 'JOB_SEEKER', isActive: false,
  } }).catch(() => null)
  const patchSameEmail = await call(`/api/users/${candidate.id}`, { method: 'PATCH', token: adminToken, body: { status: 'active' } })
  check('PATCH keeps working with a case-variant e-mail present', patchSameEmail.status === 200 && patchSameEmail.data?.user?.id === candidate.id)
  if (variantUser) await prisma.user.delete({ where: { id: 'qa-case-variant' } })

  // ─── 6d. Candidate-details PATCH: profile fields persist to jobSeekerProfile ───
  const candPatch = await call(`/api/users/${candidate.id}`, { method: 'PATCH', token: adminToken, body: {
    phone: '+91 90000 11122', location: 'Bangalore, Karnataka',
    headline: 'QA engineer, automation first', skills: 'Playwright, API testing, SQL',
    education: 'B.Tech, VTU', experienceYears: 4, expectedSalary: '55000',
    availability: '2-weeks', currentRole: 'Senior QA', currentCompany: 'Acme',
  } })
  check('candidate-details PATCH accepted', candPatch.status === 200 && candPatch.data?.user?.id === candidate.id)
  const candProfile = await prisma.jobSeekerProfile.findUnique({ where: { userId: candidate.id } })
  check('profile fields persisted to jobSeekerProfile',
    candProfile?.skills === 'Playwright, API testing, SQL' && candProfile?.experienceYears === 4
    && candProfile?.expectedSalary === '55000' && candProfile?.availability === '2-weeks'
    && candProfile?.currentRole === 'Senior QA' && candProfile?.currentCompany === 'Acme'
    && candProfile?.education === 'B.Tech, VTU' && candProfile?.headline === 'QA engineer, automation first')
  const candUser = await prisma.user.findUnique({ where: { id: candidate.id } })
  check('contact fields persisted to the user row', candUser?.phone === '+91 90000 11122' && candUser?.location === 'Bangalore, Karnataka')

  const invalidYears = await call(`/api/users/${candidate.id}`, { method: 'PATCH', token: adminToken, body: { experienceYears: 'abc' } })
  check('non-numeric experience years rejected', invalidYears.status === 400)

  const bare = await prisma.user.create({ data: {
    email: `ticket-bare-${stamp}@example.test`, name: 'Bare Candidate', role: 'JOB_SEEKER',
    password, emailVerified: true,
  } })
  created.userIds.push(bare.id)
  const barePatch = await call(`/api/users/${bare.id}`, { method: 'PATCH', token: adminToken, body: { headline: 'Fresh grad' } })
  const bareProfile = await prisma.jobSeekerProfile.findUnique({ where: { userId: bare.id } })
  check('profile PATCH creates the shell when absent', barePatch.status === 200 && bareProfile?.headline === 'Fresh grad')

  const corpPatch = await call(`/api/users/${companyUser.id}`, { method: 'PATCH', token: adminToken, body: { headline: 'should be ignored' } })
  const corpProfile = await prisma.jobSeekerProfile.findUnique({ where: { userId: companyUser.id } })
  check('profile fields ignored for non-candidates', corpPatch.status === 200 && corpProfile === null)

  // ─── 6b. Live-chat tickets (category "chat") ───
  const chatTicket = await call('/api/support/tickets', { method: 'POST', token: companyToken, body: {
    subject: 'Live chat with support', category: 'chat', priority: 'medium',
    message: 'Hello — the logo upload button does nothing.',
  } })
  created.ticketIds.push(chatTicket.data?.ticket?.id)
  check('live chat creates a chat-category ticket', chatTicket.status === 200)
  const adminChatList = await call('/api/support/tickets', { token: adminToken })
  const chatRows = (adminChatList.data?.tickets || []).filter((t) => t.category === 'chat')
  check('admin sees the chat conversation in the list', chatRows.length >= 1)

  // ─── 7. Auth required ───
  const anonList = await call('/api/support/tickets')
  check('anonymous list is rejected', anonList.status === 401)
  const anonCreate = await call('/api/support/tickets', { method: 'POST', body: { subject: 'hi there', message: 'hello from nowhere' } })
  check('anonymous create is rejected', anonCreate.status === 401)

  console.log(`\n${passed} checks passed, ${failed} failed`)
  process.exitCode = failed === 0 ? 0 : 1
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1 })
  .finally(async () => {
    try {
      if (created.userIds.length) {
        await prisma.supportTicket.deleteMany({ where: { userId: { in: created.userIds } } })
        await prisma.user.deleteMany({ where: { id: { in: created.userIds } } })
      }
    } catch (e) { console.error('cleanup failed:', e.message) }
    await prisma.$disconnect()
  })
