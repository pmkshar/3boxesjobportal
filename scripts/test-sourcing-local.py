#!/usr/bin/env python3
"""End-to-end local test of the admin Data Sourcing module (dev server on :3001)."""
import json
import subprocess
import sys
import time
import urllib.request
import urllib.error

BASE = 'http://localhost:3000'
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

# ─── [9] Robust e-mail parsing (spacing + obfuscation) ──────────────
print('\n[9] Robust e-mail parsing on tricky resume texts')
SPACED_EMAIL = f'kiran.rao{RUN}@gmail.com'
OBF_EMAIL = f'meena.iyer{RUN}@yahoo.co.in'
NOEMAIL_NAME = f'Sunita Noemail {RUN}'
boundary2 = '----boxy3boxes2'
parts2 = []

def add_file2(name, filename, content, ctype):
    parts2.append(f'--{boundary2}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\nContent-Type: {ctype}\r\n\r\n'.encode() + (content if isinstance(content, bytes) else content.encode()) + b'\r\n')

resume_spaced = f"""Kiran Rao
Phone: 9988776655
Location: Mumbai
E-mail: kiran.rao{RUN} @ gmail . com
Skills: Python, SQL, Power BI
Experience: 2 years experience as Data Analyst"""
resume_obf = f"""Meena Iyer
Phone: 9900112233
Location: Chennai
Email: meena.iyer{RUN}[at]yahoo[dot]co[dot]in
Skills: Java, Spring Boot
Experience: 5 years experience as Backend Developer"""
resume_noemail = f"""{NOEMAIL_NAME}
Phone: 9876500011
Location: Pune
Skills: Manual testing, JIRA
Experience: 1 year experience as QA tester"""

add_file2('files', 'resume_kiran.txt', resume_spaced, 'text/plain')
add_file2('files', 'resume_meena.txt', resume_obf, 'text/plain')
add_file2('files', 'resume_sunita.txt', resume_noemail, 'text/plain')
parts2.append(f'--{boundary2}--\r\n'.encode())
body2 = b''.join(parts2)

s, b = call('POST', '/api/admin/sourcing/resume', raw=body2, token=token,
            headers={'Content-Type': f'multipart/form-data; boundary={boundary2}'})
check('tricky resumes upload 201', s == 201, (s, b))
results2 = b.get('results', [])
check('spaced email recovered', any(r.get('email') == SPACED_EMAIL for r in results2), results2)
check('obfuscated [at][dot] email recovered', any(r.get('email') == OBF_EMAIL for r in results2), results2)
noemail_result = next((r for r in results2 if r.get('status') == 'needs-email'), None)
check('missing email flagged as needs-email', noemail_result is not None and bool(noemail_result.get('leadId')), results2)

# ─── [10] Edit & fix a needs-email lead, then convert ───────────────
print('\n[10] Edit (PATCH) then convert a needs-email resume lead')
if noemail_result:
    fix_email = f'sunita.fixed{RUN}@gmail.com'
    s, b = call('PATCH', f"/api/admin/sourcing/leads/{noemail_result['leadId']}", {'contactEmail': fix_email, 'location': 'Pune'}, token=token)
    check('email added via PATCH', s == 200 and b.get('lead', {}).get('contactEmail') == fix_email, (s, b))
    s, b = call('POST', f"/api/admin/sourcing/leads/{noemail_result['leadId']}/convert", token=token)
    check('needs-email lead converts after edit', s == 200 and b.get('candidate', {}).get('role') == 'JOB_SEEKER', (s, b))
else:
    check('needs-email lead converts after edit', False, 'no needs-email result from [9]')

# ─── [11] Duplicate-role conversion returns a clear error ───────────
print('\n[11] Converting a lead whose contact e-mail is already a JOB_SEEKER')
dup_email = RESUME_EMAIL  # already registered as JOB_SEEKER in [5]
s, b = call('POST', '/api/admin/sourcing/leads', {
    'kind': 'job', 'sourcePlatform': 'manual', 'companyName': 'Dup Test Co',
    'jobRoles': 'Support Engineer', 'contactEmail': dup_email,
    'scrapeData': '{}', 'rawText': 'duplicate test lead',
}, token=token)
check('duplicate-test lead saved', s == 201, (s, b))
dup_lead = b.get('lead', {}).get('id')
s, b = call('POST', f'/api/admin/sourcing/leads/{dup_lead}/convert', token=token)
check('conversion rejected with 409', s == 409, (s, b))
check('error names the existing role', 'JOB_SEEKER' in (b.get('error') or ''), b.get('error'))

# ─── [12] Image job-post extraction through the vision model ────────
print('\n[12] Image job-post extraction (vision)')
try:
    from PIL import Image, ImageDraw, ImageFont
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 26)
    img = Image.new('RGB', (760, 560), 'white')
    dr = ImageDraw.Draw(img)
    lines = [
        'URGENT HIRING - Vision Technologies',
        'Role: React Developer (Frontend)',
        'Experience: 2-4 years',
        'Salary: 6-10 LPA',
        'Location: Hyderabad',
        f'Contact: Vikram Mehta - 9701122334',
        f'Email: vikram{RUN}@visiontech.in',
        'Walk-in drives every Saturday.',
    ]
    y = 30
    for line in lines:
        dr.text((30, y), line, fill='black', font=font)
        y += 62
    img.save('/tmp/job_post.png')
    buf = open('/tmp/job_post.png', 'rb').read()
    boundary3 = '----boxy3boxes3'
    body3 = (f'--{boundary3}\r\nContent-Disposition: form-data; name="file"; filename="job_post.png"\r\n'
             f'Content-Type: image/png\r\n\r\n').encode() + buf + f'\r\n--{boundary3}--\r\n'.encode()
    s, b = call('POST', '/api/admin/sourcing/extract-image', raw=body3, token=token,
                headers={'Content-Type': f'multipart/form-data; boundary={boundary3}'})
    if s == 501:
        print('  (vision not configured — skipping image checks)')
        check('image route explains missing vision setup', 'vision' in (b.get('error') or '').lower() or bool(b.get('hint')), b)
    else:
        check('image extract returns 200', s == 200, (s, b))
        exi = b.get('extracted', {})
        check('image method reported', b.get('method') == 'image-vision', b.get('method'))
        check('image email read', exi.get('contactEmail') == f'vikram{RUN}@visiontech.in', exi.get('contactEmail'))
        check('image phone read', '9701122334' in exi.get('contactPhone', ''), exi.get('contactPhone'))
        check('image company read', 'Vision' in exi.get('companyName', ''), exi.get('companyName'))
        check('image location read', 'Hyderabad' in exi.get('location', ''), exi.get('location'))
        check('image experience read', exi.get('experienceMin') == 2 and exi.get('experienceMax') == 4, (exi.get('experienceMin'), exi.get('experienceMax')))
except Exception as e:
    check('image job-post extraction', False, f'PIL/vision test error: {e}')

# ─── [13] Image resume upload through the vision model ──────────────
print('\n[13] Image resume upload (vision)')
try:
    from PIL import Image, ImageDraw, ImageFont
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 26)
    img = Image.new('RGB', (760, 480), 'white')
    dr = ImageDraw.Draw(img)
    lines = [
        'RAVI KUMAR',
        f'Email: ravi.kumar{RUN}@gmail.com',
        'Phone: 9812345670',
        'Location: Bengaluru',
        'Role: DevOps Engineer',
        'Experience: 4 years experience',
        'Skills: AWS, Docker, Kubernetes, Terraform',
    ]
    y = 30
    for line in lines:
        dr.text((30, y), line, fill='black', font=font)
        y += 62
    img.save('/tmp/resume_ravi.png')
    buf = open('/tmp/resume_ravi.png', 'rb').read()
    boundary4 = '----boxy3boxes4'
    body4 = (f'--{boundary4}\r\nContent-Disposition: form-data; name="files"; filename="resume_ravi.png"\r\n'
             f'Content-Type: image/png\r\n\r\n').encode() + buf + f'\r\n--{boundary4}--\r\n'.encode()
    s, b = call('POST', '/api/admin/sourcing/resume', raw=body4, token=token,
                headers={'Content-Type': f'multipart/form-data; boundary={boundary4}'})
    if s == 201:
        results4 = b.get('results', [])
        check('image resume parsed with e-mail', any(r.get('email') == f'ravi.kumar{RUN}@gmail.com' for r in results4), results4)
    else:
        first_err = (b.get('results') or [{}])[0].get('error', '')
        if 'vision' in first_err.lower():
            print('  (vision not configured — skipping image resume check)')
        else:
            check('image resume upload', False, (s, b))
except Exception as e:
    check('image resume upload', False, f'PIL/vision test error: {e}')

print(f"\n════ RESULT: {len(PASS)} passed, {len(FAIL)} failed ════")
if FAIL:
    print('FAILED:', FAIL)
    sys.exit(1)
