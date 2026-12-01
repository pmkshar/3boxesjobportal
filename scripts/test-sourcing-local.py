#!/usr/bin/env python3
"""End-to-end local test of the admin Data Sourcing module (dev server on :3001)."""
import json
import subprocess
import sys
import time
import urllib.request
import urllib.error

BASE = 'http://localhost:3001'
PASS, FAIL = [], []
RUN = str(int(time.time()) % 100000)
CONTACT_EMAIL = f'ramesh{RUN}@acmetechnologies.in'
RESUME_EMAIL = f'priya.sharma{RUN}@gmail.com'
DOCX_EMAIL = f'arun.verma.dev{RUN}@gmail.com'


def call(method, path, body=None, token=None, raw=None, headers=None):
    url = BASE + path
    data = None
    hdrs = dict(headers or {})
    if raw is not None:
        data = raw
    elif body is not None:
        data = json.dumps(body).encode()
        hdrs['Content-Type'] = 'application/json'
    if token:
        hdrs['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            return res.status, json.loads(res.read().decode() or '{}')
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or '{}')
        except Exception:
            return e.code, {}


def check(name, cond, detail=''):
    (PASS if cond else FAIL).append(name)
    print(('  PASS ' if cond else '  FAIL ') + name + ('  — ' + str(detail)[:200] if detail and not cond else ''))


# ─── Mint an admin JWT (same shape as generateAccessToken) ──────────
js = """
const { SignJWT } = require('jose');
(async () => {
  const secret = new TextEncoder().encode(process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || '3boxes-jobs-secret-key-change-in-production');
  const token = await new SignJWT({ userId: 'test-admin', email: 'test-admin@3boxesjobs.com', role: 'ADMIN', type: 'access' })
    .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('24h').setIssuer('3boxes-jobs').sign(secret);
  console.log(token);
})();
"""
token = subprocess.run(['node', '-e', js], capture_output=True, text=True, check=True).stdout.strip()
print('admin token minted, length', len(token))

# ─── Auth guard ─────────────────────────────────────────────────────
print('\n[1] Auth guard')
s, b = call('POST', '/api/admin/sourcing/extract', {'text': 'Hiring React Developer contact hr@x.com'})
check('unauthenticated request rejected', s == 401, (s, b))
s, b = call('GET', '/api/admin/sourcing/leads', token='bogus-token')
check('bad token rejected', s == 401, (s, b))

# ─── Extraction from pasted post text ──────────────────────────────
print('\n[2] Extract from pasted job post text')
post_text = f"""URGENT HIRING

We are hiring for Acme Technologies Pvt Ltd, Pune!

Position: React Developer
Experience: 2-4 years
Salary: 6-10 LPA

Roles & Responsibilities:
- Build modern web applications using React and TypeScript

Contact person: Ramesh Kumar
Contact: 9876543210 / {CONTACT_EMAIL}
Location: Pune

Interested candidates share your resume on hr@acmetechnologies.in"""
s, b = call('POST', '/api/admin/sourcing/extract', {'text': post_text, 'sourceUrl': 'https://instagram.com/p/xyz'}, token=token)
check('extract returns 200', s == 200, (s, b))
ex = b.get('extracted', {})
check('company extracted', 'Acme' in ex.get('companyName', ''), ex.get('companyName'))
check('role extracted', 'React' in ex.get('jobRoles', ''), ex.get('jobRoles'))
check('email extracted', ex.get('contactEmail') == CONTACT_EMAIL, ex.get('contactEmail'))
check('phone extracted', '9876543210' in ex.get('contactPhone', ''), ex.get('contactPhone'))
check('contact person extracted', 'Ramesh' in ex.get('contactPerson', ''), ex.get('contactPerson'))
check('experience range extracted', ex.get('experienceMin') == 2 and ex.get('experienceMax') == 4, (ex.get('experienceMin'), ex.get('experienceMax')))
check('location extracted', ex.get('location') == 'Pune', ex.get('location'))
check('salary extracted', 'LPA' in ex.get('salary', ''), ex.get('salary'))
check('platform detected as instagram', b.get('platform') == 'instagram', b.get('platform'))

# ─── Save lead, edit, convert ──────────────────────────────────────
print('\n[3] Save + convert job lead')
s, b = call('POST', '/api/admin/sourcing/leads', {
    'kind': 'job', 'sourcePlatform': b.get('platform'), 'sourceUrl': 'https://instagram.com/p/xyz',
    'rawText': post_text, 'scrapeData': json.dumps(ex), **ex,
}, token=token)
check('lead saved', s == 201, (s, b))
lead_id = b.get('lead', {}).get('id')
check('lead id returned', bool(lead_id), b)

s, b = call('PATCH', f'/api/admin/sourcing/leads/{lead_id}', {'experienceMin': 2, 'experienceMax': 5}, token=token)
check('lead edit persisted', s == 200 and b.get('lead', {}).get('experienceMax') == 5, (s, b))

s, b = call('POST', f'/api/admin/sourcing/leads/{lead_id}/convert', token=token)
check('conversion succeeds', s == 200, (s, b))
corp = b.get('corporate', {})
rec = b.get('recruiter') or {}
check('corporate account created', corp.get('role') == 'CORPORATE' and bool(corp.get('userId')), corp)
check('corporate email = contact email', corp.get('email') == CONTACT_EMAIL, corp.get('email'))
check('corporate temp password returned', len(corp.get('tempPassword', '')) >= 10, corp.get('tempPassword'))
check('recruiter account created', rec.get('role') == 'RECRUITER' and bool(rec.get('userId')), rec)
check('recruiter email derived', rec.get('email') == f'ramesh{RUN}.recruiter@acmetechnologies.in', rec.get('email'))
check('job created', bool(b.get('jobId')), b.get('jobId'))
check('recruiter note present', 'recruiter' in (b.get('recruiterEmailNote') or '').lower(), b.get('recruiterEmailNote'))

s, b = call('GET', '/api/admin/sourcing/leads?kind=job', token=token)
check('lead now converted', any(l['id'] == lead_id and l['status'] == 'converted' for l in b.get('leads', [])), b)

# ─── Convert again must fail ───────────────────────────────────────
s, b = call('POST', f'/api/admin/sourcing/leads/{lead_id}/convert', token=token)
check('double conversion rejected', s == 409, (s, b))

# ─── Email path (not configured locally) ───────────────────────────
print('\n[4] Send-email path without delivery configured')
s, b = call('POST', f'/api/admin/sourcing/leads/{lead_id}/send-email', {'kind': 'company'}, token=token)
check('email refused with notConfigured', s == 409 and b.get('notConfigured') is True, (s, b))

# ─── Resume upload + conversion ────────────────────────────────────
print('\n[5] Resume upload (txt + docx) and conversion')
resume_txt = f"""Priya Sharma
Email: {RESUME_EMAIL}
Phone: +91 9812345678
Location: Hyderabad

Current Role: Software Test Engineer at Infosys
Experience: 3 years

Skills: Java, Selenium, SQL, TestNG, Jenkins
Education: B.Tech CSE, JNTU Hyderabad, 2019

Summary
Manual and automation testing of web applications, API testing with Postman."""
open('/tmp/resume_priya.txt', 'w').write(resume_txt)

subprocess.run(['pip', 'install', '--quiet', 'python-docx'], check=False)
try:
    from docx import Document
    d = Document()
    d.add_paragraph('Arun Verma')
    d.add_paragraph(f'Email: {DOCX_EMAIL}')
    d.add_paragraph('Phone: 9730012345')
    d.add_paragraph('Location: Bangalore')
    d.add_paragraph('Role: Frontend Developer')
    d.add_paragraph('Experience: 4 years experience with React and TypeScript')
    d.add_paragraph('Skills: React, Redux, TypeScript, HTML, CSS, Jest')
    d.add_paragraph('Education: B.E. Computer Science, VTU, 2018')
    d.save('/tmp/resume_arun.docx')
    docx_ok = True
except Exception as e:
    docx_ok = False
    print('  (python-docx unavailable, skipping docx case:', e, ')')

# multipart body
boundary = '----boxy3boxes'
parts = []

def add_file(name, filename, content, ctype):
    parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\nContent-Type: {ctype}\r\n\r\n'.encode() + (content if isinstance(content, bytes) else content.encode()) + b'\r\n')

add_file('files', 'resume_priya.txt', resume_txt, 'text/plain')
if docx_ok:
    add_file('files', 'resume_arun.docx', open('/tmp/resume_arun.docx', 'rb').read(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
parts.append(f'--{boundary}--\r\n'.encode())
body = b''.join(parts)

s, b = call('POST', '/api/admin/sourcing/resume', raw=body, token=token,
            headers={'Content-Type': f'multipart/form-data; boundary={boundary}'})
check('resume upload returns 201', s == 201, (s, b))
results = b.get('results', [])
check('txt resume parsed', any(r.get('email') == RESUME_EMAIL for r in results), results)
if docx_ok:
    check('docx resume parsed', any(r.get('email') == DOCX_EMAIL for r in results), results)

# convert the first resume lead
priya_lead = next((r.get('leadId') for r in results if r.get('email') == RESUME_EMAIL), None)
check('priya lead id present', bool(priya_lead), results)
s, b = call('POST', f'/api/admin/sourcing/leads/{priya_lead}/convert', token=token)
check('resume conversion succeeds', s == 200, (s, b))
cand = b.get('candidate', {})
check('jobseeker account created', cand.get('role') == 'JOB_SEEKER' and bool(cand.get('userId')), cand)
check('candidate password returned', len(cand.get('tempPassword', '')) >= 10, cand.get('tempPassword'))

# ─── Verify DB rows directly ───────────────────────────────────────
print('\n[6] Database rows')
import sqlite3
conn = sqlite3.connect('/home/z/my-project/db/custom.db')
users = conn.execute(
    f"SELECT email, role, mustChangePassword FROM User WHERE email IN ('{CONTACT_EMAIL}','ramesh{RUN}.recruiter@acmetechnologies.in','{RESUME_EMAIL}')"
).fetchall()
lead_rows = conn.execute(
    f"SELECT status, corporateUserId IS NOT NULL, recruiterUserId IS NOT NULL, candidateUserId IS NOT NULL, jobId IS NOT NULL FROM SourcedLead WHERE kind='job' AND contactEmail='{CONTACT_EMAIL}' ORDER BY createdAt DESC LIMIT 1"
).fetchall()
resume_rows = conn.execute(
    f"SELECT status, candidateUserId IS NOT NULL FROM SourcedLead WHERE kind='resume' AND contactEmail='{RESUME_EMAIL}' ORDER BY createdAt DESC LIMIT 1"
).fetchall()
jobs = conn.execute(
    f"SELECT title, status, contactEmail, contactPhone FROM Job WHERE contactEmail='{CONTACT_EMAIL}'"
).fetchall()
recruiter_profile = conn.execute(
    f"SELECT corporateId IS NOT NULL FROM RecruiterProfile rp JOIN User u ON u.id=rp.userId WHERE u.email='ramesh{RUN}.recruiter@acmetechnologies.in'"
).fetchall()
for r in users + lead_rows + resume_rows + jobs + recruiter_profile:
    print('   ', r)
check('corporate user created (mustChangePassword)', any(r[0] == CONTACT_EMAIL and r[1] == 'CORPORATE' and r[2] == 1 for r in users), users)
check('recruiter user created (mustChangePassword)', any(r[0] == f'ramesh{RUN}.recruiter@acmetechnologies.in' and r[1] == 'RECRUITER' and r[2] == 1 for r in users), users)
check('jobseeker user created (mustChangePassword)', any(r[0] == RESUME_EMAIL and r[1] == 'JOB_SEEKER' and r[2] == 1 for r in users), users)
check('job lead row fully linked', lead_rows and lead_rows[0][0] == 'converted' and lead_rows[0][1] == 1 and lead_rows[0][2] == 1 and lead_rows[0][4] == 1, lead_rows)
check('resume lead row linked', resume_rows and all(resume_rows[0]), resume_rows)
check('job row ACTIVE with contact details', any(r[1] == 'ACTIVE' and r[2] and r[3] for r in jobs), jobs)
check('recruiter linked to corporate profile', recruiter_profile and recruiter_profile[0][0] == 1, recruiter_profile)
resumes = conn.execute(
    f"SELECT fileName, rawText IS NOT NULL FROM Resume JOIN User u ON u.id=Resume.userId WHERE u.email='{RESUME_EMAIL}'"
).fetchall()
check('resume file record stored for candidate', len(resumes) >= 1, resumes)
conn.close()

# ─── Page render ───────────────────────────────────────────────────
print('\n[7] Admin page render')
req = urllib.request.Request(BASE + '/sourcing')
with urllib.request.urlopen(req, timeout=120) as res:
    html = res.read().decode()
check('/sourcing renders (200)', res.status == 200, res.status)
# The dashboard is client-rendered behind the RoleGuard, so the static HTML only
# carries the shell — the nav wiring itself is verified in the source files.
nav_wired = (
    "'sourcing'" in open('/home/z/my-project/src/lib/routes.ts').read()
    and "case 'sourcing': return <DataSourcingView />" in open('/home/z/my-project/src/components/portal/AdminDashboard.tsx').read()
)
check('sourcing view wired into admin nav', nav_wired, '')

# ─── [8] URL scrape with JSON-LD JobPosting (served locally) ────────
print('\n[8] URL scrape of a JSON-LD JobPosting page')
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

page_html = """<!DOCTYPE html><html><head><title>Acme hiring</title>
<meta property="og:site_name" content="Acme Technologies"/>
<script type="application/ld+json">{"@context":"https://schema.org/","@type":"JobPosting",
"title":"Senior Backend Engineer","hiringOrganization":{"@type":"Organization","name":"Acme Technologies",
"contactPoint":{"@type":"ContactPoint","name":"Suresh Iyer","email":"suresh@acmetechnologies.in","telephone":"+91 9123456780"}},
"jobLocation":{"address":{"addressLocality":"Chennai","addressCountry":"IN"}},
"baseSalary":{"value":{"minValue":800000,"maxValue":1400000,"unitText":"YEAR"}},
"experienceRequirements":{"monthsOfExperience":36},
"description":"Build payment services with Node.js and PostgreSQL."}</script>
</head><body><p>Apply now with your resume.</p></body></html>"""

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html')
        self.end_headers()
        self.wfile.write(page_html.encode())
    def log_message(self, *args): pass

srv = HTTPServer(('127.0.0.1', 8077), Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
try:
    s, b = call('POST', '/api/admin/sourcing/fetch', {'url': 'http://127.0.0.1:8077/acme'}, token=token)
    check('fetch URL returns 200', s == 200, (s, b))
    ex2 = b.get('extracted', {})
    check('method json-ld', b.get('method') == 'json-ld', b.get('method'))
    check('JSON-LD role extracted', ex2.get('jobRoles') == 'Senior Backend Engineer', ex2.get('jobRoles'))
    check('JSON-LD company extracted', ex2.get('companyName') == 'Acme Technologies', ex2.get('companyName'))
    check('JSON-LD contact person', ex2.get('contactPerson') == 'Suresh Iyer', ex2.get('contactPerson'))
    check('JSON-LD email', ex2.get('contactEmail') == 'suresh@acmetechnologies.in', ex2.get('contactEmail'))
    check('JSON-LD phone', '9123456780' in ex2.get('contactPhone', ''), ex2.get('contactPhone'))
    check('JSON-LD location', 'Chennai' in ex2.get('location', ''), ex2.get('location'))
    check('JSON-LD experience', ex2.get('experienceMin') == 3, (ex2.get('experienceMin'), ex2.get('experienceMax')))
    check('JSON-LD salary', '800000' in ex2.get('salary', ''), ex2.get('salary'))
finally:
    srv.shutdown()

print(f"\n════ RESULT: {len(PASS)} passed, {len(FAIL)} failed ════")
if FAIL:
    print('FAILED:', FAIL)
    sys.exit(1)
