/* End-to-end test of the mobile pairing chain (email path):
 * login -> create pairing code -> claim code -> use session token.
 * Mirrors exactly what the Flutter app does after the user signs in on
 * 3boxesjobs.com/link-device. */
const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')
const BASE = process.env.BASE || 'http://localhost:3000'

async function main() {
  const db = new PrismaClient()
  const password = await bcrypt.hash('PairE2E!1', 10)
  const stamp = Date.now()
  const user = await db.user.create({ data: {
    email: `pair-e2e-${stamp}@example.test`, name: 'Pair Tester', role: 'JOB_SEEKER',
    password, emailVerified: true,
  } })

  let passed = 0, failed = 0
  const check = (label, ok, extra = '') => {
    if (ok) { passed++; console.log(`PASS  ${label}`) } else { failed++; console.log(`FAIL  ${label} ${extra}`) }
  }

  // 1. App-equivalent: POST /api/auth/login  (the app's own login)
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: user.email, password: 'PairE2E!1' }),
  })
  const loginData = await login.json()
  check('login returns an app token', login.ok && !!loginData.token, `HTTP ${login.status}`)

  // 2. Website: POST /api/auth/device-pair with Bearer -> 6-char code
  const created = await fetch(`${BASE}/api/auth/device-pair`, {
    method: 'POST', headers: { Authorization: `Bearer ${loginData.token}` },
  })
  const createdData = await created.json()
  check('pairing code created (6 chars, 10-min ttl)',
    created.status === 201 && /^[A-HJ-NP-Z2-9]{6}$/.test(createdData.code || ''),
    `HTTP ${created.status} code=${createdData.code}`)

  // 3. App: GET /api/auth/device-pair?code=... -> session payload
  const claimed = await fetch(`${BASE}/api/auth/device-pair?code=${encodeURIComponent(createdData.code)}`)
  const claimedData = await claimed.json()
  check('code claims a session token', claimed.ok && !!claimedData.token, `HTTP ${claimed.status}`)
  check('claimed user matches the pairer',
    claimedData.user?.email === user.email, JSON.stringify(claimedData.user || {}).slice(0, 60))

  // 4. The claimed token works for the app's own calls (/api/auth/me
  //    returns the user object at the top level).
  const me = await fetch(`${BASE}/api/auth/me`, { headers: { Authorization: `Bearer ${claimedData.token}` } })
  const meData = await me.json()
  check('claimed token authenticates /api/auth/me', me.ok && meData.id === user.id, `HTTP ${me.status}`)

  // 5. Single-use: the same code must not work twice
  const again = await fetch(`${BASE}/api/auth/device-pair?code=${encodeURIComponent(createdData.code)}`)
  check('code is single-use (second claim rejected)', again.status >= 400, `HTTP ${again.status}`)

  // 6. Bearer of the wrong kind (no token) must not create codes
  const anon = await fetch(`${BASE}/api/auth/device-pair`, { method: 'POST' })
  check('anonymous code creation rejected', anon.status >= 400, `HTTP ${anon.status}`)

  await db.supportTicket.deleteMany({ where: { userId: user.id } }).catch(() => {})
  await db.user.delete({ where: { id: user.id } })
  await db.$disconnect()
  console.log(`\n${passed} checks passed, ${failed} failed`)
  process.exit(failed > 0 ? 1 : 0)
}
main().catch((e) => { console.error('FATAL', String(e).slice(0, 160)); process.exit(1) })
