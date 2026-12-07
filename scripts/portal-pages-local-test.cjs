/**
 * Local test for the three portal fixes: candidate detail API, live reports API and the
 * unified AI Agents/Agent Team pages. Creates its own throwaway data (admin, candidate,
 * company + job + application), checks the endpoints, then removes everything.
 *
 * Run against the production build on :3000 (next start): node scripts/portal-pages-local-test.cjs
 */
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const crypto = require('crypto')

const BASE = 'http://localhost:3000'
const prisma = new PrismaClient()
const stamp = Date.now().toString(36)
const password = 'Portal' + crypto.randomInt(1000, 9999) + 'ab'
let failures = 0

function check(name, ok, detail = '') {
  if (!ok) failures += 1
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + String(detail).slice(0, 120) : ''}`)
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

async function main() {
  const hash = await bcrypt.hash(password, 10)
  const admin = await prisma.user.create({
    data: { email: `portal-admin-${stamp}@example.test`, name: 'Portal Test Admin', role: 'SUPER_ADMIN', password: hash, emailVerified: true },
  })
  const candidate = await prisma.user.create({
    data: {
      email: `portal-cand-${stamp}@example.test`, name: 'Riya Sharma', role: 'JOB_SEEKER', password: hash, emailVerified: true,
      phone: '9876500000', location: 'Pune',
      jobSeekerProfile: {
        create: {
          headline: '<p>Frontend&nbsp;developer</p>', currentRole: 'SDE-1', currentCompany: 'Acme', education: 'B.Tech&lt;/b&gt; CSE',
          expectedSalary: '8 LPA', jobType: 'remote', availability: 'immediate', linkedInUrl: 'https://linkedin.com/in/riya',
          skills: 'React, TypeScript, CSS', experienceYears: 2, aiSkillScore: 71, profileComplete: 80,
        },
      },
    },
  })
  const corporateUser = await prisma.user.create({
    data: { email: `portal-corp-${stamp}@example.test`, name: 'Acme Corp', role: 'CORPORATE', password: hash, emailVerified: true },
  })
  const profile = await prisma.corporateProfile.create({
    data: { userId: corporateUser.id, companyName: 'Acme Corp', isVerified: true },
  })
  const job = await prisma.job.create({
    data: { corporateId: profile.id, title: 'Frontend Engineer', description: 'Build the portal UI', location: 'Pune', jobType: 'remote', status: 'ACTIVE' },
  })
  await prisma.application.create({ data: { jobId: job.id, userId: candidate.id, status: 'SHORTLISTED', aiMatchScore: 82 } })

  const login = await call('/api/auth/login', { method: 'POST', body: { email: admin.email, password } })
  const token = login.data?.token
  check('administrator login succeeds', login.status === 200 && !!token, `status ${login.status}`)

  // ── Candidate detail API (what the Candidates page opens on click) ──
  const detail = await call(`/api/users/${candidate.id}`, { token })
  check('candidate detail returns the full profile (HTML-laden fields intact for the UI to strip)', detail.status === 200 && detail.data?.user?.jobSeekerProfile?.headline?.includes('Frontend') && detail.data?.user?.jobSeekerProfile?.skills?.includes('React'))
  const application = (detail.data?.user?.applications || [])[0]
  check('candidate detail lists applications with job and company', !!application && application.job?.title === 'Frontend Engineer' && application.job?.corporate?.companyName === 'Acme Corp' && application.status === 'SHORTLISTED' && application.aiMatchScore === 82)
  check('candidate detail carries counts and contact fields', detail.data?.user?._count?.applications === 1 && detail.data?.user?.phone === '9876500000' && detail.data?.user?.location === 'Pune')

  // ── Reports API: live counters + fast monthly reports ──
  const live = await call('/api/admin/reports?type=live', { token })
  check('live counters respond with today’s figures', live.status === 200 && typeof live.data?.summary?.newUsers === 'number' && typeof live.data?.summary?.applications === 'number')
  check('live counters see the freshly created candidate', live.data?.summary?.newUsers >= 1 && live.data?.summary?.applications >= 1, JSON.stringify(live.data?.summary))

  const growth = await call('/api/admin/reports?type=growth&months=3', { token })
  check('growth report returns 3 month buckets from real data', growth.status === 200 && Array.isArray(growth.data?.data) && growth.data.data.length === 3 && typeof growth.data.summary?.totalUsers === 'number')
  const currentMonth = growth.data?.data?.[growth.data.data.length - 1]
  check('growth report sees the new candidate in the current month', currentMonth?.users >= 1, `users=${currentMonth?.users}`)

  const accuracy = await call('/api/admin/reports?type=ai-accuracy', { token })
  check('ai-accuracy report returns metric rows', accuracy.status === 200 && Array.isArray(accuracy.data?.data) && accuracy.data.data.length === 5)

  const revenue = await call('/api/admin/reports?type=revenue&months=6', { token })
  check('revenue report returns month rows with real subscription totals', revenue.status === 200 && Array.isArray(revenue.data?.data) && revenue.data.data.length === 6 && typeof revenue.data.summary?.totalSubscriptionRevenue === 'number')

  const noAuth = await call('/api/admin/reports?type=live')
  check('reports API rejects unauthenticated calls', noAuth.status === 401)

  // ── The unified agents pages render with the right titles (the layout appends the site name) ──
  for (const [path, title] of [['/ai-agents', 'AI Agents · Admin'], ['/agent-team', 'AI Agents · Admin'], ['/candidates', 'Candidates · Admin'], ['/reports', 'Reports · Admin']]) {
    const page = await fetch(BASE + path)
    const html = await page.text()
    const got = (html.match(/<title>([^<]*)/) || [])[1] || ''
    check(`page ${path} renders (title "${got}")`, page.status === 200 && got.startsWith(title) && got.includes('3 Boxes Jobs'))
  }

  // ── Cleanup ──
  await prisma.application.deleteMany({ where: { userId: candidate.id } })
  await prisma.job.deleteMany({ where: { corporateId: profile.id } })
  await prisma.corporateProfile.deleteMany({ where: { userId: corporateUser.id } })
  await prisma.jobSeekerProfile.deleteMany({ where: { userId: candidate.id } })
  await prisma.auditLog.deleteMany({ where: { OR: [{ actorEmail: { startsWith: 'portal-' } }, { details: { contains: `portal-cand-${stamp}` } }] } })
  await prisma.loginActivity.deleteMany({ where: { userId: { in: [admin.id, candidate.id, corporateUser.id] } } })
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, candidate.id, corporateUser.id] } } })
}

main()
  .catch((error) => { console.error(error); failures += 1 })
  .finally(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: `-${stamp}@example.test` } } }).catch(() => {})
    await prisma.$disconnect()
    console.log(failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`)
    process.exit(failures === 0 ? 0 : 1)
  })
