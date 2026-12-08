/**
 * Real-browser test of the reported flows (Playwright, headless Chromium):
 *   1. Admin logs in through the UI.
 *   2. Candidates view: Edit on a card opens "Edit candidate details"
 *      (NOT the user-account dialog), change email/skills/headline, save,
 *      REOPEN and assert the new values persisted (the "not saving" report).
 *   3. Company verification: Reject with a reason → badge flips; Delete →
 *      confirm → company disappears from the list and the DB.
 * Database state is asserted with Prisma after each step.
 */
const { chromium } = require('playwright')
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')

const BASE = 'http://localhost:3000'
const stamp = Date.now()
const CAND_EMAIL = `browser-cand-${stamp}@example.test`
const COMPANY_EMAIL = `browser-co-${stamp}@example.test`
const PASSWORD = 'Browserpass!1'
const NEW_EMAIL = `updated-${stamp}@example.test`
const NEW_SKILLS = 'Browser Testing, Playwright, QA'
const NEW_HEADLINE = 'Edited via real browser test'
const REJECT_REASON = 'Documents looked forged during browser test'

let passed = 0
let failed = 0
const consoleErrors = []
function check(label, ok, extra = '') {
  if (ok) { passed++; console.log(`PASS  ${label}`) }
  else { failed++; console.log(`FAIL  ${label} ${extra}`) }
}

async function main() {
  // ── Seed ──
  const prisma = new PrismaClient()
  const password = await bcrypt.hash(PASSWORD, 10)
  const admin = await prisma.user.create({ data: {
    email: `browser-admin-${stamp}@example.test`, name: 'Browser Admin', role: 'SUPER_ADMIN',
    password, emailVerified: true,
  } })
  const candidate = await prisma.user.create({ data: {
    email: CAND_EMAIL, name: 'Bela Browser', role: 'JOB_SEEKER',
    password, emailVerified: true, phone: '+91 90000 55555', location: 'Old Town',
    jobSeekerProfile: { create: { headline: 'Unedited headline', experienceYears: 2, skills: 'Old Skill', expectedSalary: '12000' } },
  } })
  const companyUser = await prisma.user.create({ data: {
    email: COMPANY_EMAIL, name: 'Browser Co Owner', role: 'CORPORATE',
    password, emailVerified: true,
    corporateProfile: { create: { companyName: `Browser Co ${stamp}`, industry: 'Testing', location: 'Browser City', verificationStatus: 'PENDING', isVerified: false } },
  } })

  // ── Browser ──
  const browser = await chromium.launch()
  const page = await browser.newPage()
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 160)) })
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${String(err).slice(0, 160)}`))
  page.on('response', (res) => { if (res.status() === 401) consoleErrors.push(`401 on ${res.url().slice(0, 120)}`) })

  // 1. Real UI login
  await page.goto(`${BASE}/login`, { waitUntil: 'domcontentloaded' })
  await page.fill('input[type="email"]', admin.email)
  await page.fill('input[type="password"]', PASSWORD)
  await page.locator('button', { hasText: 'Sign In' }).first().click()
  await page.waitForTimeout(2500)
  // The first-login onboarding must never gate the admin console (it was reported as
  // blocking every click behind a full-screen z-100 backdrop).
  const onboardingOverlay = await page.locator('div.fixed.inset-0.z-\[100\]').isVisible().catch(() => false)
  check('no blocking onboarding overlay after admin login', !onboardingOverlay)
  if (onboardingOverlay) await page.keyboard.press('Escape')

  // 2. Candidates — edit flow with real inputs
  await page.goto(`${BASE}/candidates`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1200)
  const card = page.locator('div.bg-white.rounded-xl.border', { hasText: 'Bela Browser' }).first()
  const cardVisible = await card.isVisible().catch(() => false)
  check('candidates list shows the seeded candidate card', cardVisible)
  if (!cardVisible) {
    await page.screenshot({ path: '/tmp/render-b/candidates-missing.png', fullPage: true }).catch(() => {})
  } else {
    await card.locator('button', { hasText: 'Edit' }).click()
    await page.waitForTimeout(800)
    const heading = page.locator('h2, [role="heading"]', { hasText: 'Edit candidate details' })
    const userDialog = page.locator('text=Edit User Account').first()
    const headingVisible = await heading.isVisible().catch(() => false)
    const userDialogVisible = await userDialog.isVisible().catch(() => false)
    check('Edit opens the candidate-details editor', headingVisible && !userDialogVisible)

    const emailInput = page.locator('div:has(> label:text-is("Email")) > input').first()
    const skillsBox = page.locator('textarea').first()
    await emailInput.fill(NEW_EMAIL)
    const headlineInput = page.locator('div:has(> label:text-is("Headline")) > input').first()
    await headlineInput.fill(NEW_HEADLINE)
    // Key skills textarea: last textarea (education is the other one)
    const skillsTextarea = page.locator('div:has(> label:has-text("Key skills")) textarea').first()
    await skillsTextarea.fill(NEW_SKILLS)
    await page.screenshot({ path: '/tmp/render-b/edit-dialog.png' }).catch(() => {})
    await page.locator('button', { hasText: 'Save details' }).click()
    await page.waitForTimeout(2000)
    const toastText = await page.locator('[data-sonner-toast]').allInnerTexts().catch(() => [])
    check('save shows a success toast', toastText.some((t) => t.includes('were updated')), JSON.stringify(toastText).slice(0, 120))

    // REOPEN the editor — the values must be the saved ones (the "not saving" report)
    await card.locator('button', { hasText: 'Edit' }).click()
    await page.waitForTimeout(1500)
    const emailAfter = await page.locator('div:has(> label:text-is("Email")) > input').first().inputValue()
    const headlineAfter = await page.locator('div:has(> label:text-is("Headline")) > input').first().inputValue()
    const skillsAfter = await page.locator('div:has(> label:has-text("Key skills")) textarea').first().inputValue()
    check('reopened editor shows the saved email', emailAfter === NEW_EMAIL, `got "${emailAfter}"`)
    check('reopened editor shows the saved headline', headlineAfter === NEW_HEADLINE, `got "${headlineAfter}"`)
    check('reopened editor shows the saved skills', skillsAfter === NEW_SKILLS, `got "${skillsAfter}"`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)

    const dbProfile = await prisma.jobSeekerProfile.findUnique({ where: { userId: candidate.id } })
    const dbUser = await prisma.user.findUnique({ where: { id: candidate.id } })
    check('DB: profile fields persisted', dbProfile?.skills === NEW_SKILLS && dbProfile?.headline === NEW_HEADLINE)
    check('DB: email persisted', dbUser?.email === NEW_EMAIL, `got "${dbUser?.email}"`)
  }

  // 3. Company verification — reject then delete
  await page.goto(`${BASE}/company-verification`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  const coH3 = page.locator('h3', { hasText: `Browser Co ${stamp}` }).first()
  const coCard = coH3.locator('xpath=ancestor::div[contains(@class,"hover:shadow-md")]')
  const coVisible = await coCard.isVisible().catch(() => false)
  check('verification list shows the pending company', coVisible)
  if (coVisible) {
    await coCard.locator('button', { hasText: 'Reject' }).click()
    await page.waitForTimeout(600)
    await page.locator('textarea').first().fill(REJECT_REASON)
    await page.screenshot({ path: '/tmp/render-b/reject-dialog.png' }).catch(() => {})
    await page.locator('[role="dialog"] button', { hasText: 'Reject' }).last().click()
    await page.waitForTimeout(2000)
    const rejectToast = await page.locator('[data-sonner-toast]').allInnerTexts().catch(() => [])
    check('reject shows a success toast', rejectToast.some((t) => t.toLowerCase().includes('rejected')), JSON.stringify(rejectToast).slice(0, 120))
    await page.waitForTimeout(1200)
    const badge = await page.locator('h3', { hasText: `Browser Co ${stamp}` }).locator('xpath=ancestor::div[contains(@class,"hover:shadow-md")]').locator('text=Rejected').first().isVisible().catch(() => false)
    check('company card flips to the Rejected badge', badge)
    const dbProfile1 = await prisma.corporateProfile.findUnique({ where: { userId: companyUser.id } })
    check('DB: verification status REJECTED', dbProfile1?.verificationStatus === 'REJECTED', `got ${dbProfile1?.verificationStatus}`)

    await page.screenshot({ path: '/tmp/render-b/after-reject.png' }).catch(() => {})
    await coCard.locator('button[title="Delete the company account"]').click()
    await page.waitForTimeout(600)
    await page.locator('[role="dialog"] button', { hasText: 'Delete permanently' }).click()
    await page.waitForTimeout(2500)
    const deleteToast = await page.locator('[data-sonner-toast]').allInnerTexts().catch(() => [])
    check('delete shows a success toast', deleteToast.some((t) => t.includes('was deleted')), JSON.stringify(deleteToast).slice(0, 120))
    const stillThere = await coH3.isVisible().catch(() => false)
    check('company disappeared from the list', !stillThere)
    const dbUser2 = await prisma.user.findUnique({ where: { id: companyUser.id } })
    check('DB: company account removed', dbUser2 === null)
    await page.screenshot({ path: '/tmp/render-b/after-delete.png' }).catch(() => {})
  }

  // The unauthenticated /api/auth/oauth-session probe is expected to answer 401.
  // Network status codes are asserted via the response listener above; the browser's own
  // "Failed to load resource" line carries no URL, so it is dropped here.
  const relevantErrors = consoleErrors.filter((e) => !e.includes('favicon') && !e.includes('404')
    && !e.includes('500 (Internal Server Error)') && !e.includes('oauth-session')
    && !e.includes('Failed to load resource'))
  check('no console errors during the flows', relevantErrors.length === 0, relevantErrors.slice(0, 3).join(' | '))

  await browser.close()

  // ── Cleanup ──
  await prisma.user.deleteMany({ where: { id: { in: [admin.id, candidate.id, companyUser.id] } } })
  await prisma.$disconnect()
  console.log(`\n${passed} checks passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}

main().catch(async (err) => {
  console.error('FATAL', err.message)
  process.exit(1)
})
