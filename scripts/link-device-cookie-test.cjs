/* End-to-end test of the link-device page for an already signed-in website
 * user (the Google-login pairing path):
 *   1. Sign in via NextAuth credentials (same session the website's Google
 *      button creates after OAuth).
 *   2. Open /link-device — the pairing code must appear WITHOUT any second
 *      sign-in (this was the reported break: the code card could never
 *      render because the client never stored the auth token).
 *   3. Claim the code exactly like the app does and use the session. */
const { chromium } = require('playwright')
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const BASE = 'http://localhost:3000'

async function main() {
  const db = new PrismaClient()
  const password = await bcrypt.hash('LinkDev!1', 10)
  const stamp = Date.now()
  const user = await db.user.create({ data: {
    email: `linkdev-${stamp}@example.test`, name: 'Link Tester', role: 'JOB_SEEKER',
    password, emailVerified: true,
  } })

  let passed = 0, failed = 0
  const check = (label, ok, extra = '') => {
    if (ok) { passed++; console.log(`PASS  ${label}`) } else { failed++; console.log(`FAIL  ${label} ${extra}`) }
  }

  const browser = await chromium.launch()
  const ctx = await browser.newContext()
  const page = await ctx.newPage()

  // 1. NextAuth credentials sign-in (bridges to the same account table).
  const csrfRes = await page.request.get(`${BASE}/api/auth/csrf`)
  const { csrfToken } = await csrfRes.json()
  const signin = await page.request.post(`${BASE}/api/auth/callback/credentials`, {
    form: { csrfToken, email: user.email, password: 'LinkDev!1', json: true },
  })
  check('NextAuth credentials sign-in works', signin.ok(), `HTTP ${signin.status()}`)

  // 2. Open /link-device with the session — code must show with no second login.
  await page.goto(`${BASE}/link-device`, { waitUntil: 'domcontentloaded' })
  const codeBox = page.locator('span.text-4xl')
  await codeBox.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
  const code = (await codeBox.textContent().catch(() => '')) || ''
  check('pairing code appears without re-signing in', /^[A-HJ-NP-Z2-9]{6}$/.test(code.trim()), `got "${code.trim()}"`)
  check('code card greets the signed-in user',
    await page.locator('text=Type this code in the app').isVisible().catch(() => false))

  // 3. Claim it exactly like the app does, then use the session.
  const claimed = await (await fetch(`${BASE}/api/auth/device-pair?code=${encodeURIComponent(code.trim())}`)).json()
  check('app can claim the code', !!claimed.token, JSON.stringify(claimed).slice(0, 60))
  const me = await (await fetch(`${BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${claimed.token}` } })).json()
  check('claimed session is the same account', me.id === user.id, `got ${me.email || me.id}`)

  // 4. A signed-out browser must still see the sign-in card, not a code.
  const anon = await browser.newContext()
  const anonPage = await anon.newPage()
  await anonPage.goto(`${BASE}/link-device`, { waitUntil: 'domcontentloaded' })
  await anonPage.waitForTimeout(4000)
  check('signed-out visitors see the sign-in card',
    await anonPage.locator('input[type="password"]').isVisible().catch(() => false)
    && !(await anonPage.locator('span.text-4xl').isVisible().catch(() => false)))

  await browser.close()
  await db.user.delete({ where: { id: user.id } })
  await db.$disconnect()
  console.log(`\n${passed} checks passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}
main().catch((e) => { console.error('FATAL', String(e).slice(0, 160)); process.exit(1) })
