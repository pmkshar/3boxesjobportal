/**
 * Real-browser test of the reported flows (Playwright, headless Chromium):
 *   1. Admin logs in through the UI; no onboarding overlay blocks the console.
 *   2. Candidates: card Edit opens the INLINE details page (no popup) in edit
 *      mode; email/skills/headline changed via real inputs; Save keeps the
 *      page in place showing the saved values; View Profile reopens fresh
 *      with the same values; database rows match.
 *   3. Company verification: three companies are listed — two with accounts
 *      and one ORPHANED profile (imported row whose user no longer exists).
 *      Deleting one company must remove exactly that company and keep the
 *      other two rendered and in the database (the "all companies got
 *      deleted" report).
 *   4. Every admin section renders without page errors.
 */
const { chromium } = require('playwright')
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')

const BASE = 'http://localhost:3000'
const stamp = Date.now()
const CAND_EMAIL = `browser-cand-${stamp}@example.test`
const CO1_EMAIL = `browser-co1-${stamp}@example.test`
const CO2_EMAIL = `browser-co2-${stamp}@example.test`
const CO1_NAME = `Alpha Co ${stamp}`
const CO2_NAME = `Beta Co ${stamp}`
const ORPHAN_NAME = `Orphan Co ${stamp}`
const PASSWORD = 'Browserpass!1'
const NEW_EMAIL = `updated-${stamp}@example.test`
const NEW_SKILLS = 'Browser Testing, Playwright, QA'
const NEW_HEADLINE = 'Edited via real browser test'

let passed = 0
let failed = 0
const consoleErrors = []
function check(label, ok, extra = '') {
  if (ok) { passed++; console.log(`PASS  ${label}`) }
  else { failed++; console.log(`FAIL  ${label} ${extra}`) }
}

const SECTIONS = ['admin', 'profile', 'users', 'candidates', 'company-verification', 'roles',
  'interview', 'cms', 'ads', 'reports', 'invite', 'sourcing', 'job-posts', 'google-analytics',
  'agent-team', 'content', 'analytics', 'notifications', 'support', 'settings']

async function main() {
  // ── Seed: admin, candidate, two real companies, one orphaned profile ──
  const prisma = new PrismaClient()
  const password = await bcrypt.hash(PASSWORD, 10)
  const admin = await prisma.user.create({ data: {
    email: `browser-admin-${stamp}@example.test`, name: 'Browser Admin', role: 'SUPER_ADMIN',
    password, emailVerified: true,
    avatar: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  } })
  const candidate = await prisma.user.create({ data: {
    email: CAND_EMAIL, name: 'Bela Browser', role: 'JOB_SEEKER',
    password, emailVerified: true, phone: '+91 90000 55555', location: 'Old Town',
    jobSeekerProfile: { create: { headline: 'Unedited headline', experienceYears: 2, skills: 'Old Skill', education: 'B.Com from Old Town College', expectedSalary: '12000' } },
  } })
  const photoUser = await prisma.user.create({ data: {
    email: `browser-photo-${stamp}@example.test`, name: 'Ravi Photo', role: 'JOB_SEEKER',
    password, emailVerified: true,
    avatar: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  } })
  await prisma.supportTicket.create({ data: {
    ref: `BRW-${stamp}`, userId: photoUser.id, subject: 'Avatar ticket', category: 'account',
  } })
  const co1User = await prisma.user.create({ data: {
    email: CO1_EMAIL, name: 'Alpha Owner', role: 'CORPORATE',
    password, emailVerified: true,
    corporateProfile: { create: { companyName: CO1_NAME, industry: 'Testing', location: 'Alpha City', verificationStatus: 'PENDING', isVerified: false } },
  } })
  const co2User = await prisma.user.create({ data: {
    email: CO2_EMAIL, name: 'Beta Owner', role: 'CORPORATE',
    password, emailVerified: true,
    corporateProfile: { create: { companyName: CO2_NAME, industry: 'Testing', location: 'Beta City', verificationStatus: 'PENDING', isVerified: false } },
  } })
  // Orphan: dataset-import style profile whose user row does not exist.
  // FKs are disabled for exactly one statement, mirroring how imported data
  // ends up on production.
  const orphanOwner = await prisma.user.create({ data: {
    email: `browser-orphan-${stamp}@example.test`, name: 'Orphan Owner', role: 'CORPORATE',
    password, emailVerified: true,
    corporateProfile: { create: { companyName: ORPHAN_NAME, industry: 'Testing', location: 'Import City', verificationStatus: 'PENDING', isVerified: false } },
  } })
  const orphan = await prisma.corporateProfile.findUniqueOrThrow({ where: { userId: orphanOwner.id } })
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys=OFF')
  await prisma.user.delete({ where: { id: orphanOwner.id } })
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys=ON')

  const browser = await chromium.launch()
  const page = await browser.newPage()
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 160)) })
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${String(err).slice(0, 160)}`))

  // 1. Real UI login
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.fill('input[type="email"]', admin.email)
  await page.fill('input[type="password"]', PASSWORD)
  await page.locator('button', { hasText: 'Sign In' }).first().click()
  await page.waitForURL(/admin|candidates|dashboard/, { timeout: 25000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const onboardingOverlay = await page.locator('div.fixed.inset-0.z-\\[100\\]').isVisible().catch(() => false)
  check('no blocking onboarding overlay after admin login', !onboardingOverlay)

  // 1b. Profile pic visible OUTSIDE the dashboard (the "pic only in dashboard" report)
  await page.goto(`${BASE}/candidates`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  await page.locator('img[alt="Browser Admin"]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
  check('sidebar shows the profile pic on a non-dashboard section',
    await page.locator('img[alt="Browser Admin"]').first().isVisible().catch(() => false))
  await page.goto(`${BASE}/profile`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  await page.locator('img[alt="Browser Admin"]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
  check('profile section shows the profile photo',
    await page.locator('img[alt="Browser Admin"]').first().isVisible().catch(() => false))
  // Reuse the desktop session — the auth store persists in localStorage, so
  // copy it into the mobile context (a second login would trip the per-IP
  // login rate limiter).
  const localStorageDump = await page.evaluate(() => JSON.parse(JSON.stringify(localStorage)))
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await mobileCtx.addInitScript((storage) => {
    for (const [key, value] of Object.entries(storage)) window.localStorage.setItem(key, String(value))
  }, localStorageDump)
  const mobilePage = await mobileCtx.newPage()
  await mobilePage.goto(`${BASE}/candidates`, { waitUntil: 'domcontentloaded' })
  await mobilePage.waitForTimeout(1500)
  await mobilePage.locator('button', { hasText: 'More' }).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
  await mobilePage.locator('button', { hasText: 'More' }).first().click({ force: true })
  await mobilePage.waitForTimeout(600)
  // Scope to the drawer container: the desktop sidebar's img is also in the DOM
  // but CSS-hidden at this width.
  check('mobile drawer shows the profile pic',
    await mobilePage.locator('div.absolute.left-0 img[alt="Browser Admin"]').first().isVisible().catch(() => false))
  await page.goto(`${BASE}/users`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  await page.locator('img[alt="Ravi Photo"]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
  check('users table shows each user\'s photo',
    await page.locator('img[alt="Ravi Photo"]').first().isVisible().catch(() => false))
  await page.goto(`${BASE}/support`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  await page.locator('img[alt="Ravi Photo"]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {})
  check('support tickets show the requester\'s photo',
    await page.locator('img[alt="Ravi Photo"]').first().isVisible().catch(() => false))
  await page.goto(`${BASE}/candidates`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  // Sidebar identity row + navbar dropdown trigger both carry the photo.
  const adminImgs = await page.locator('img[alt="Browser Admin"]').count()
  check('navbar shows the profile pic (sidebar + navbar trigger)', adminImgs >= 2, `count=${adminImgs}`)
  await mobileCtx.close()

  // 2. Candidates — INLINE details page with edit mode
  await page.goto(`${BASE}/candidates`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const card = page.locator('div.bg-white.rounded-xl.border', { hasText: 'Bela Browser' }).first()
  check('candidates list shows the seeded candidate card', await card.isVisible().catch(() => false))
  await card.locator('button', { hasText: 'Edit' }).click()
  await page.waitForTimeout(1200)
  check('Edit opens the inline details page (no popup dialog)',
    await page.locator('button', { hasText: 'Back to candidates' }).isVisible().catch(() => false)
    && !(await page.locator('[role="dialog"]').first().isVisible().catch(() => false)))
  await page.locator('div:has(> label:text-is("Email")) > input').first().fill(NEW_EMAIL)
  await page.locator('div:has(> label:text-is("Headline")) > input').first().fill(NEW_HEADLINE)
  await page.locator('div:has(> label:has-text("Key skills")) textarea').first().fill(NEW_SKILLS)
  // The reported bug: deleting the education text and saving left the old
  // value in place because the API treated '' as "not sent".
  await page.locator('div:has(> label:has-text("Education")) textarea').first().fill('')
  await page.locator('button', { hasText: 'Save details' }).click()
  await page.waitForTimeout(2500)
  const toastText = await page.locator('[data-sonner-toast]').allInnerTexts().catch(() => [])
  check('save shows a success toast', toastText.some((t) => t.includes('were saved')), JSON.stringify(toastText).slice(0, 120))
  const pageAfterSave = await page.locator('text=Back to candidates').isVisible().catch(() => false)
  const savedVisible = await page.locator(`text=${NEW_SKILLS}`).first().isVisible().catch(() => false)
  check('page stays inline after save and shows the saved skills', pageAfterSave && savedVisible)
  const eduStillThere = await page.locator('text=B.Com from Old Town College').first().isVisible().catch(() => false)
  check('deleted education is gone from the page after save', pageAfterSave && !eduStillThere)

  // View Profile reopens fresh with the saved values
  await page.locator('button', { hasText: 'Back to candidates' }).click()
  await page.waitForTimeout(1000)
  await card.locator('button', { hasText: 'View Profile' }).click()
  await page.waitForTimeout(1500)
  check('View Profile opens the inline page (view mode)',
    await page.locator('button', { hasText: 'Edit details' }).isVisible().catch(() => false))
  check('view mode shows the saved email',
    await page.locator(`text=${NEW_EMAIL}`).first().isVisible().catch(() => false))
  check('view mode shows the saved headline',
    await page.locator(`text=${NEW_HEADLINE}`).first().isVisible().catch(() => false))
  await page.locator('button', { hasText: 'Back to candidates' }).click()
  await page.waitForTimeout(800)

  const dbProfile = await prisma.jobSeekerProfile.findUnique({ where: { userId: candidate.id } })
  const dbUser = await prisma.user.findUnique({ where: { id: candidate.id } })
  check('DB: profile fields persisted', dbProfile?.skills === NEW_SKILLS && dbProfile?.headline === NEW_HEADLINE)
  check('DB: deleted education cleared', dbProfile?.education === '', `got "${dbProfile?.education}"`)
  check('DB: email persisted', dbUser?.email === NEW_EMAIL, `got "${dbUser?.email}"`)

  // 3. Company verification — three companies, delete one, others survive
  await page.goto(`${BASE}/company-verification`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const coH1 = page.locator('h3', { hasText: CO1_NAME }).first()
  const coH2 = page.locator('h3', { hasText: CO2_NAME }).first()
  const coH3 = page.locator('h3', { hasText: ORPHAN_NAME }).first()
  check('verification list shows company 1', await coH1.isVisible().catch(() => false))
  check('verification list shows company 2', await coH2.isVisible().catch(() => false))
  check('verification list renders the ORPHANED company without crashing',
    await coH3.isVisible().catch(() => false) && await page.locator('text=No linked account').first().isVisible().catch(() => false))

  const coCard1 = coH1.locator('xpath=ancestor::div[contains(@class,"hover:shadow-md")]')
  await coCard1.locator('button[title="Delete the company account"]').click()
  await page.waitForTimeout(600)
  await page.locator('[role="dialog"] button', { hasText: 'Delete permanently' }).click()
  await page.waitForTimeout(2500)
  const deleteToast = await page.locator('[data-sonner-toast]').allInnerTexts().catch(() => [])
  check('delete toast reports the exact scope', deleteToast.some((t) => t.includes('companies remain')), JSON.stringify(deleteToast).slice(0, 140))
  check('company 1 disappeared from the list', !(await coH1.isVisible().catch(() => false)))
  check('company 2 STILL renders after the delete', await coH2.isVisible().catch(() => false))
  check('orphaned company STILL renders after the delete', await coH3.isVisible().catch(() => false))
  const dbCo1 = await prisma.user.findUnique({ where: { id: co1User.id } })
  const dbCo2 = await prisma.user.findUnique({ where: { id: co2User.id } })
  const dbOrphan = await prisma.corporateProfile.findUnique({ where: { id: orphan.id } })
  check('DB: only the deleted company account is gone', dbCo1 === null && dbCo2 !== null)
  check('DB: orphaned profile untouched', dbOrphan !== null)

  await browser.close()

  // 4. Sweep every admin section for render + page errors
  const browser2 = await chromium.launch()
  const page2 = await browser2.newPage()
  const sweepErrors = []
  page2.on('pageerror', (err) => sweepErrors.push(`pageerror: ${String(err).slice(0, 120)}`))
  const sectionResults = []
  for (const section of SECTIONS) {
    const resp = await page2.goto(`${BASE}/${section}`, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page2.waitForTimeout(1200)
    sectionResults.push(`${section}=${resp?.status()}`)
  }
  check('all 20 admin sections return HTTP 200', sectionResults.every((r) => r.endsWith('=200')), sectionResults.join(' '))
  check('no page errors during the section sweep', sweepErrors.length === 0, sweepErrors.slice(0, 3).join(' | '))
  await browser2.close()

  const relevantErrors = consoleErrors.filter((e) => !e.includes('favicon') && !e.includes('404')
    && !e.includes('500 (Internal Server Error)') && !e.includes('oauth-session')
    && !e.includes('Failed to load resource'))
  check('no console errors during the main flows', relevantErrors.length === 0, relevantErrors.slice(0, 3).join(' | '))

  // ── Cleanup ──
  await prisma.supportTicket.deleteMany({ where: { ref: `BRW-${stamp}` } })
  await prisma.corporateProfile.deleteMany({ where: { id: { in: [orphan.id] } } })
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, candidate.id, photoUser.id, co1User.id, co2User.id, orphanOwner.id] } } })
  await prisma.$disconnect()
  console.log(`\n${passed} checks passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

main().catch(async (err) => {
  console.error('FATAL', err.message)
  process.exit(1)
})
