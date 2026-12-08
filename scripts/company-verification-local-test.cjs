/**
 * Company verification workflow — local end-to-end test.
 *
 * Covers the compliance gate the employer portal now enforces:
 *   1. an unapproved company is blocked from candidates / applications / job posting;
 *   2. uploading GST + registration + PAN documents moves it to PENDING;
 *   3. the admin sees the documents and approves (docs + company become APPROVED);
 *   4. the gates reopen, candidate detail carries structured resume sections;
 *   5. job posting still requires verified e-mail + phone (OTP) — both verified
 *      with the _devCode fallback (delivery unconfigured locally);
 *   6. the resume/document file routes serve bytes with short-lived tokens;
 *   7. companies cannot open a candidate's resume file, admins can.
 *
 * Requires the production build listening on :3000 (next start).
 */

process.env.NODE_ENV = 'production'
const { PrismaClient } = require('@prisma/client')
const crypto = require('crypto')
const prisma = new PrismaClient()

const BASE = 'http://localhost:3000'
let passed = 0
let failed = 0
const created = { userIds: [], profileId: null, docIds: [], jobIds: [], resumeIds: [], applicationIds: [] }

function check(name, condition, detail) {
  if (condition) { passed++; console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`) }
  else { failed++; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

async function call(path, { method = 'GET', token, body, raw } = {}) {
  const headers = {}
  if (token) headers.Authorization = `Bearer ${token}`
  let payload
  if (raw) payload = raw
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body) }
  const res = await fetch(`${BASE}${path}`, { method, headers, body: payload })
  let data = null
  try { data = await res.json() } catch { data = null }
  return { status: res.status, data, headers: res.headers }
}

async function multipart(path, token, form) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  })
  let data = null
  try { data = await res.json() } catch { data = null }
  return { status: res.status, data }
}

function tinyPdf(label) {
  return Buffer.from(`%PDF-1.4\n% ${label}\n1 0 obj<</Type/Catalog>>endobj\ntrailer<<>>\n%%EOF\n`, 'utf8')
}

function blobFrom(buffer, name, type) {
  return new File([buffer], name, { type })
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
  const passwordHash = crypto.createHash('sha256').update('x').digest('hex') // value unused; direct login seeded below

  // ─── Seed ───
  const bcrypt = require('bcryptjs')
  const password = await bcrypt.hash('Companypass!1', 10)
  const admin = await prisma.user.create({ data: {
    email: `verify-admin-${stamp}@example.test`, name: 'Verify Admin', role: 'SUPER_ADMIN',
    password: password, emailVerified: true,
  } })
  created.userIds.push(admin.id)
  const companyUser = await prisma.user.create({ data: {
    email: `verify-company-${stamp}@example.test`, name: 'Test Company', role: 'CORPORATE',
    password: password, emailVerified: false, phoneVerified: false, phone: `+9198${String(stamp).slice(-8)}`,
  } })
  created.userIds.push(companyUser.id)
  const profile = await prisma.corporateProfile.create({ data: {
    userId: companyUser.id, companyName: 'Verification Test Ltd', verificationStatus: 'NOT_SUBMITTED',
  } })
  created.profileId = profile.id
  const candidate = await prisma.user.create({ data: {
    email: `verify-cand-${stamp}@example.test`, name: 'Reshma Rao', role: 'JOB_SEEKER', emailVerified: true,
    phone: '9876512345', location: 'Pune',
    jobSeekerProfile: { create: {
      headline: 'Frontend developer', currentRole: 'SDE-1', currentCompany: 'Acme',
      education: 'B.Tech CSE', skills: 'React, TypeScript', experienceYears: 2, profileComplete: 70,
    } },
  } })
  created.userIds.push(candidate.id)
  const resume = await prisma.resume.create({ data: {
    userId: candidate.id, title: 'Reshma Resume', uploadSource: true,
    education: JSON.stringify([
      { degree: 'B.Tech, Computer Science', school: 'COEP Pune', startDate: '2018', endDate: '2022' },
      { degree: 'Class XII (CBSE)', school: 'Kendriya Vidyalaya', startDate: '2016', endDate: '2018' },
    ]),
    experience: JSON.stringify([
      { role: 'Frontend Developer', company: 'Acme Pvt Ltd', startDate: 'Jan 2022', endDate: 'present', description: 'React dashboards' },
    ]),
    certifications: JSON.stringify(['AWS Cloud Practitioner']),
    fileName: 'reshma.pdf', fileType: 'PDF', fileSize: 100,
    fileData: tinyPdf('resume').toString('base64'),
  } })
  created.resumeIds.push(resume.id)
  const adminCorpUser = await prisma.user.create({ data: {
    email: `verify-corpowner-${stamp}@example.test`, name: 'Job Owner', role: 'CORPORATE', emailVerified: true,
  } })
  created.userIds.push(adminCorpUser.id)
  const ownerProfile = await prisma.corporateProfile.create({ data: { userId: adminCorpUser.id, companyName: 'Existing Company', isVerified: true, verificationStatus: 'APPROVED' } })
  const job = await prisma.job.create({ data: {
    corporateId: ownerProfile.id, title: 'Frontend Engineer', description: 'Build UI', status: 'ACTIVE', jobType: 'remote',
  } })
  created.jobIds.push(job.id)
  const application = await prisma.application.create({ data: { jobId: job.id, userId: candidate.id, status: 'APPLIED' } })
  created.applicationIds.push(application.id)

  // ─── Logins ───
  const companyLogin = await call('/api/auth/login', { method: 'POST', body: { email: companyUser.email, password: 'Companypass!1' } })
  check('company login succeeds', companyLogin.status === 200 && companyLogin.data?.token, `status ${companyLogin.status}`)
  const companyToken = companyLogin.data?.token
  const adminLogin = await call('/api/auth/login', { method: 'POST', body: { email: admin.email, password: 'Companypass!1' } })
  check('admin login succeeds', adminLogin.status === 200 && adminLogin.data?.token)
  const adminToken = adminLogin.data?.token

  // ─── 1. Gates while unapproved ───
  const candidatesBlocked = await call('/api/candidates', { token: companyToken })
  check('unapproved company blocked from candidate search', candidatesBlocked.status === 403 && candidatesBlocked.data?.code === 'COMPANY_NOT_APPROVED', `status ${candidatesBlocked.status}`)
  const applicationsBlocked = await call('/api/applications', { token: companyToken })
  check('unapproved company blocked from applications', applicationsBlocked.status === 403, `status ${applicationsBlocked.status}`)
  const interviewsBlocked = await call('/api/interviews', { token: companyToken })
  check('unapproved company blocked from interviews', interviewsBlocked.status === 403, `status ${interviewsBlocked.status}`)
  const rankBlocked = await call('/api/ai/rank-candidates', { method: 'POST', token: companyToken, body: { job: { title: 'x' }, candidates: [{ name: 'a' }] } })
  check('unapproved company blocked from AI ranking', rankBlocked.status === 403, `status ${rankBlocked.status}`)
  const jobBlocked = await call('/api/jobs', { method: 'POST', token: companyToken, body: { title: 'T', description: 'D' } })
  check('unapproved company blocked from posting a job', jobBlocked.status === 403 && jobBlocked.data?.code === 'COMPANY_NOT_APPROVED', `status ${jobBlocked.status} code ${jobBlocked.data?.code}`)
  const candidateDetailBlocked = await call(`/api/candidates?id=${candidate.id}`, { token: companyToken })
  check('unapproved company blocked from candidate detail', candidateDetailBlocked.status === 403, `status ${candidateDetailBlocked.status}`)
  const adminCandidatesOk = await call('/api/candidates', { token: adminToken })
  check('admin still sees candidate search', adminCandidatesOk.status === 200)
  const blockedPublicJobs = await call(`/api/jobs/${job.id}`)
  check('public job page still open', blockedPublicJobs.status === 200)

  // ─── 2. Upload documents ───
  const docForm = (docType) => { const f = new FormData(); f.append('docType', docType); f.append('file', blobFrom(tinyPdf(docType), `${docType}.pdf`, 'application/pdf')); return f }
  const up1 = await multipart('/api/corporate/verification', companyToken, docForm('GST_CERTIFICATE'))
  check('GST certificate uploads', up1.status === 201 && up1.data?.status === 'PENDING', `status ${up1.status}`)
  await multipart('/api/corporate/verification', companyToken, docForm('REGISTRATION_CERTIFICATE'))
  const up3 = await multipart('/api/corporate/verification', companyToken, docForm('PAN_CARD'))
  check('PAN card uploads; verification is PENDING', up3.status === 201, `status ${up3.status}`)
  const badType = await multipart('/api/corporate/verification', companyToken, docForm('WEIRD_TYPE'))
  check('unknown doc type rejected', badType.status === 400, `status ${badType.status}`)
  const badFile = await multipart('/api/corporate/verification', companyToken, (() => { const f = new FormData(); f.append('docType', 'GST_CERTIFICATE'); f.append('file', blobFrom(Buffer.from('x'), 'x.exe', 'application/octet-stream')); return f })())
  check('non-PDF/image rejected', badFile.status === 415, `status ${badFile.status}`)

  const status = await call('/api/corporate/verification', { token: companyToken })
  check('verification status shows PENDING + 3 docs', status.status === 200 && status.data?.status === 'PENDING' && status.data?.docs?.length === 3, `status ${status.data?.status} docs ${status.data?.docs?.length}`)
  check('status carries contact verification flags', status.data?.contact?.emailVerified === false && status.data?.contact?.phoneVerified === false)
  created.docIds.push(...(status.data?.docs || []).map((d) => d.id))

  // ─── 3. Admin review ───
  const adminCompanies = await call('/api/admin/companies?status=awaiting-review', { token: adminToken })
  const seededCompany = (adminCompanies.data?.companies || []).find((c) => c.id === profile.id)
  check('admin awaiting-review list contains the company with documents', adminCompanies.status === 200 && !!seededCompany && (seededCompany.documents || []).length === 3, `docs ${(seededCompany?.documents || []).length}`)

  const docFile = await call(`/api/corporate/verification/docs/${created.docIds[0]}/file`, { method: 'POST', token: companyToken })
  check('company can issue a view URL for its own document', docFile.status === 200 && !!docFile.data?.url)
  const docBytes = await fetch(`${BASE}${docFile.data.url}`)
  check('document URL serves the PDF without auth', docBytes.status === 200 && (docBytes.headers.get('content-type') || '').includes('pdf'), `status ${docBytes.status}`)

  const approve = await call('/api/admin/companies', { method: 'PUT', token: adminToken, body: { companyId: profile.id, action: 'approve', notes: 'Documents look good' } })
  check('admin approves the company', approve.status === 200 && approve.data?.company?.verificationStatus === 'APPROVED' && approve.data?.company?.isVerified === true, `status ${approve.status}`)

  const statusAfter = await call('/api/corporate/verification', { token: companyToken })
  check('company sees APPROVED + documents approved', statusAfter.data?.status === 'APPROVED' && (statusAfter.data?.docs || []).every((d) => d.status === 'APPROVED'))

  // ─── 4. Gates reopen ───
  const candidatesOpen = await call('/api/candidates', { token: companyToken })
  check('approved company can search candidates', candidatesOpen.status === 200 && (candidatesOpen.data?.candidates || []).some((c) => c.id === candidate.id), `status ${candidatesOpen.status}`)
  const applicationsOpen = await call('/api/applications', { token: companyToken })
  check('approved company sees applications again', applicationsOpen.status === 200)

  // ─── 5. Candidate detail with structured sections ───
  const detail = await call(`/api/candidates?id=${candidate.id}`, { token: companyToken })
  const detailCandidate = detail.data?.candidate
  check('approved company loads candidate detail', detail.status === 200 && detailCandidate?.id === candidate.id, `status ${detail.status}`)
  check('education renders from parsed resume entries (degree + school, no dummy data)',
    Array.isArray(detailCandidate?.resume?.education) && detailCandidate.resume.education.length === 2
    && detailCandidate.resume.education[0].degree === 'B.Tech, Computer Science'
    && detailCandidate.resume.education[0].school === 'COEP Pune')
  check('experience entries carry role, company and dates',
    detailCandidate?.resume?.experience?.[0]?.role === 'Frontend Developer' && detailCandidate.resume.experience[0].company === 'Acme Pvt Ltd')
  check('certifications parsed', (detailCandidate?.resume?.certifications || [])[0] === 'AWS Cloud Practitioner')

  // ─── 6. Job posting needs verified contacts ───
  const jobNoOtp = await call('/api/jobs', { method: 'POST', token: companyToken, body: { title: 'Test Role', description: 'Test description for the role' } })
  check('approved but OTP-unverified company still cannot post', jobNoOtp.status === 403 && jobNoOtp.data?.code === 'CONTACT_NOT_VERIFIED' && (jobNoOtp.data?.missing || []).length === 2, `status ${jobNoOtp.status} missing ${(jobNoOtp.data?.missing || []).join(',')}`)

  const otpEmail = await call('/api/corporate/verification/otp', { method: 'POST', token: companyToken, body: { channel: 'email' } })
  check('email OTP send returns the fallback code when delivery fails/unconfigured', /^\d{6}$/.test(otpEmail.data?._devCode || '') && [200, 502].includes(otpEmail.status), `status ${otpEmail.status} sent ${otpEmail.data?.sent}`)
  const verifyEmail = await call('/api/corporate/verification/otp', { method: 'PUT', token: companyToken, body: { channel: 'email', code: otpEmail.data?._devCode } })
  check('email OTP verifies', verifyEmail.status === 200 && verifyEmail.data?.emailVerified === true, `status ${verifyEmail.status}`)
  const otpPhone = await call('/api/corporate/verification/otp', { method: 'POST', token: companyToken, body: { channel: 'phone' } })
  check('phone OTP send returns the fallback code', /^\d{6}$/.test(otpPhone.data?._devCode || ''), `sent ${otpPhone.data?.sent}`)
  const verifyPhone = await call('/api/corporate/verification/otp', { method: 'PUT', token: companyToken, body: { channel: 'phone', code: otpPhone.data?._devCode } })
  check('phone OTP verifies', verifyPhone.status === 200 && verifyPhone.data?.phoneVerified === true, `status ${verifyPhone.status}`)

  const jobPosted = await call('/api/jobs', { method: 'POST', token: companyToken, body: { title: 'Verified Role', description: 'Posted after verification completed' } })
  check('verified + approved company can post a job', jobPosted.status === 201 && !!jobPosted.data?.job?.id, `status ${jobPosted.status}`)
  if (jobPosted.data?.job?.id) created.jobIds.push(jobPosted.data.job.id)

  // ─── 7. Resume file access rules ───
  const resumeByCompany = await call(`/api/resumes/${resume.id}/file`, { method: 'POST', token: companyToken })
  check('company cannot open a candidate resume file', resumeByCompany.status === 403, `status ${resumeByCompany.status}`)
  const resumeByAdmin = await call(`/api/resumes/${resume.id}/file`, { method: 'POST', token: adminToken })
  check('admin can open a candidate resume file', resumeByAdmin.status === 200 && !!resumeByAdmin.data?.url, `status ${resumeByAdmin.status}`)
  const resumeBytes = await fetch(`${BASE}${resumeByAdmin.data.url}`)
  check('resume URL serves the PDF without auth', resumeBytes.status === 200 && (resumeBytes.headers.get('content-type') || '').includes('pdf'), `status ${resumeBytes.status}`)
  const resumeByOwner = await call(`/api/resumes/${resume.id}/file`, { method: 'POST', token: (await call('/api/auth/login', { method: 'POST', body: { email: candidate.email, password: 'Companypass!1' } })).data?.token || '' })
  check('candidate without a password cannot authenticate (401/403)', [401, 403].includes(resumeByOwner.status), `status ${resumeByOwner.status}`)

  console.log(`\n${passed} checks passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
}

main()
  .catch((e) => { console.error('Test run failed:', e); process.exitCode = 1 })
  .finally(async () => {
    try {
      await prisma.companyDocument.deleteMany({ where: { corporateId: created.profileId } })
      await prisma.corporateProfile.deleteMany({ where: { id: { in: [created.profileId].filter(Boolean) } } })
      await prisma.application.deleteMany({ where: { id: { in: created.applicationIds } } })
      await prisma.job.deleteMany({ where: { id: { in: created.jobIds } } })
      await prisma.resume.deleteMany({ where: { id: { in: created.resumeIds } } })
      await prisma.jobSeekerProfile.deleteMany({ where: { userId: { in: created.userIds } } })
      await prisma.verificationToken.deleteMany({ where: { identifier: { contains: 'otp:' } } }).catch(() => {})
      await prisma.notification.deleteMany({ where: { userId: { in: created.userIds } } })
      await prisma.user.deleteMany({ where: { id: { in: created.userIds } } })
    } catch (e) {
      console.error('cleanup warning:', String(e).slice(0, 200))
    }
    await prisma.$disconnect()
  })
