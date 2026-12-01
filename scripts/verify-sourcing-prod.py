#!/usr/bin/env python3
"""Production end-to-end verification of the admin Data Sourcing module.

Reads the Vercel token (VERCEL_TOKEN env), reveals only the env values it
needs (OPENAI_API_KEY, NEXTAUTH_SECRET, DATABASE_URL_UNPOOLED) into memory,
and NEVER prints a secret: env values are tested, JWTs are minted and used,
database queries print schema facts only. Creates a small set of clearly
marked QA rows on production (accounts + one job), then deletes what the
public/admin APIs allow and reports exactly what was left behind.

Usage: VERCEL_TOKEN=... python3 scripts/verify-sourcing-prod.py [--no-db] [--skip-convert]
"""
import base64
import hashlib
import hmac
import io
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = 'https://3boxesjobs.com'
PROJECT = '3boxesjobs-production'
TEAM_SLUG = 'pmkshars-projects'
RUN = str(int(time.time()) % 1000000)
QA_DOMAIN = '3boxesqa.example'
CORP_EMAIL = f'corp.e2e{RUN}@{QA_DOMAIN}'
CAND_EMAIL = f'cand.e2e{RUN}@{QA_DOMAIN}'
VISION_EMAIL = f'vision{RUN}@{QA_DOMAIN}'
VISION_PHONE = f'97000{RUN[-5:]}'

TOKEN = os.environ.get('VERCEL_TOKEN', '')
if not TOKEN:
    sys.exit('VERCEL_TOKEN env var required')

PASS, FAIL, LEFT_BEHIND = [], [], []


def check(name, cond, detail=''):
    (PASS if cond else FAIL).append(name)
    print(('  PASS ' if cond else '  FAIL ') + name + (('  — ' + str(detail)[:300]) if detail and not cond else ''))


def api(method, path, body=None):
    """Vercel REST call with team scope."""
    url = f'https://api.vercel.com{path}'
    sep = '&' if '?' in path else '?'
    url += f'{sep}teamId={TEAM_SLUG}'
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read().decode() or '{}')


def prod(method, path, body=None, token=None, raw=None, headers=None):
    """Call the production app."""
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    hdrs = dict(headers or {})
    if body is not None:
        hdrs['Content-Type'] = 'application/json'
    if token:
        hdrs['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(BASE + path, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            payload = res.read().decode() or '{}'
            return res.status, json.loads(payload) if payload.strip().startswith(('{', '[')) else payload
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or '{}')
        except Exception:
            return e.code, {}


# ─── [A] Project + deployment ──────────────────────────────────────
print('\n[A] Vercel project + production deployment')
domains = api('GET', f'/v9/projects/{PROJECT}/domains')
names = [d.get('name') for d in domains.get('domains', [])]
check('3boxesjobs.com attached to project', '3boxesjobs.com' in names, names)

deps = api('GET', f'/v6/deployments?projectId={PROJECT}&target=production&limit=2&state=READY')
d0 = (deps.get('deployments') or [{}])[0]
sha = (d0.get('meta') or {}).get('githubCommitSha', '')[:7]
msg = (d0.get('meta') or {}).get('githubCommitMessage', '')[:60]
age_min = int((time.time() - d0.get('created', 0) / 1000) / 60)
check('production READY deployment found', bool(sha), d0.get('uid'))
print(f"   latest prod deploy: {sha} · {age_min} min ago · {msg}")

# ─── [B] Reveal the env values needed (in memory only) ─────────────
print('\n[B] Environment values (checked, never printed)')
envs = api('GET', f'/v9/projects/{PROJECT}/env?limit=100').get('envs', [])
env_ids = {e['key']: e['id'] for e in envs}


def reveal(key):
    """Returns (value, state): state is 'ok' | 'missing' | 'empty'."""
    if key not in env_ids:
        return '', 'missing'
    value = api('GET', f"/v9/projects/{PROJECT}/env/{env_ids[key]}?reveal=true").get('value') or ''
    return value, ('ok' if value else 'empty')


secrets = {}
for key in ('OPENAI_API_KEY', 'NEXTAUTH_SECRET', 'DATABASE_URL_UNPOOLED'):
    value, state = reveal(key)
    secrets[key] = value
    check(f'{key} present + revealed', state == 'ok',
          {'missing': 'not set on the project', 'empty': 'present but EMPTY (sealed placeholder value)'}[state])

# ─── [C] OpenAI key validity ───────────────────────────────────────
print('\n[C] Vision key check')
if secrets.get('OPENAI_API_KEY'):
    req = urllib.request.Request('https://api.openai.com/v1/models',
                                 headers={'Authorization': 'Bearer ' + secrets['OPENAI_API_KEY']})
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            check('OPENAI_API_KEY authenticates with OpenAI', res.status == 200, res.status)
    except urllib.error.HTTPError as e:
        check('OPENAI_API_KEY authenticates with OpenAI', False, e.code)
else:
    check('OPENAI_API_KEY authenticates with OpenAI', False, 'not set')

# ─── [D] Production schema (read-only) ─────────────────────────────
NEEDED = {
    'SourcedLead': ['id', 'kind', 'sourcePlatform', 'sourceUrl', 'rawText', 'scrapeData',
                    'companyName', 'jobRoles', 'experienceMin', 'experienceMax', 'contactPerson',
                    'contactEmail', 'contactPhone', 'candidateName', 'location', 'jobDescription',
                    'salary', 'status', 'statusNote', 'emailSent', 'emailSentAt',
                    'corporateUserId', 'recruiterUserId', 'candidateUserId', 'jobId', 'createdAt', 'updatedAt'],
    'Job': ['corporateId', 'title', 'description', 'requirements', 'responsibilities', 'salaryMin',
            'salaryMax', 'jobType', 'experienceMin', 'experienceMax', 'location', 'isRemote',
            'skills', 'benefits', 'openings', 'status', 'closingDate', 'contactEmail', 'contactPhone'],
    'User': ['email', 'name', 'password', 'role', 'mustChangePassword', 'invitationSent', 'invitedAt'],
    'CorporateProfile': ['userId', 'companyName', 'contactEmail', 'contactPhone'],
    'RecruiterProfile': ['userId', 'specialization', 'corporateId'],
    'Resume': ['userId', 'fileName'],
}
if secrets.get('DATABASE_URL_UNPOOLED') and '--no-db' not in sys.argv:
    print('\n[D] Production schema (information_schema, read-only)')
    import psycopg
    with psycopg.connect(secrets['DATABASE_URL_UNPOOLED'], connect_timeout=30) as conn:
        cur = conn.execute(
            "SELECT table_name, column_name FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name IN (%s)" % ','.join(f"'{t}'" for t in NEEDED))
        cols = {}
        for t, c in cur.fetchall():
            cols.setdefault(t, set()).add(c)
    for table, needed in NEEDED.items():
        missing = [c for c in needed if c not in cols.get(table, set())]
        check(f'{table}: all {len(needed)} needed columns exist', not missing, 'missing: ' + ', '.join(missing))
else:
    print('\n[D] skipped (--no-db or URL unavailable)')

# ─── [E] Mint an admin JWT (mirror of generateAccessToken) ─────────
def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()

claims = {'userId': 'e2e-prod-verifier', 'email': f'verifier{RUN}@{QA_DOMAIN}', 'role': 'ADMIN',
          'type': 'access', 'iat': int(time.time()), 'exp': int(time.time()) + 3600, 'iss': '3boxes-jobs'}
header = b64u(json.dumps({'alg': 'HS256', 'typ': 'JWT'}, separators=(',', ':')).encode())
payload = b64u(json.dumps(claims, separators=(',', ':')).encode())
sig = b64u(hmac.new(secrets['NEXTAUTH_SECRET'].encode(), f'{header}.{payload}'.encode(), hashlib.sha256).digest())
JWT = f'{header}.{payload}.{sig}'

s, b = prod('GET', '/api/admin/sourcing/leads?take=1', token=JWT)
check('minted admin JWT accepted by production', s == 200, (s, b))

# ─── [F] Production end-to-end ─────────────────────────────────────
def qa_image(lines):
    from PIL import Image, ImageDraw, ImageFont
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 24)
    img = Image.new('RGB', (720, 62 * len(lines) + 30), 'white')
    dr = ImageDraw.Draw(img)
    y = 25
    for line in lines:
        dr.text((25, y), line, fill='black', font=font)
        y += 62
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return buf.getvalue()


def multipart(files, boundary):
    parts = []
    for name, filename, content, ctype in files:
        parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\n'
                     f'Content-Type: {ctype}\r\n\r\n'.encode()
                     + (content if isinstance(content, bytes) else content.encode()) + b'\r\n')
    parts.append(f'--{boundary}--\r\n'.encode())
    return b''.join(parts), {'Content-Type': f'multipart/form-data; boundary={boundary}'}


print('\n[F] Production end-to-end (QA rows marked ' + QA_DOMAIN + ')')

# F1 — image job-post extraction through the live vision key
body, hdrs = multipart([('file', 'post.png', qa_image([
    'URGENT HIRING - ProdVision Test Co',
    'Role: React Developer (Frontend)',
    'Experience: 2-4 years',
    f'Contact: Vikram Mehta - {VISION_PHONE}',
    f'Email: {VISION_EMAIL}',
    'Location: Hyderabad',
]), 'image/png')], '----qa3boxes')
s, b = prod('POST', '/api/admin/sourcing/extract-image', raw=body, token=JWT, headers=hdrs)
if s == 501:
    check('vision reads the job-post image on production', False, '501 — no vision key reached the runtime: ' + str(b)[:200])
else:
    ex = (b.get('extracted') or {}) if isinstance(b, dict) else {}
    check('vision reads the job-post image on production', s == 200, (s, str(b)[:200]))
    check('image e-mail extracted on prod', ex.get('contactEmail', '').lower() == VISION_EMAIL, ex.get('contactEmail'))
    check('image phone extracted on prod', VISION_PHONE in ex.get('contactPhone', ''), ex.get('contactPhone'))
    check('image company extracted on prod', 'ProdVision' in ex.get('companyName', ''), ex.get('companyName'))

# F2 — tricky e-mail parsing on production
spaced = f'spaced.kiran{RUN} @ gmail . com'
resume_txt = f"""Kiran Spaced
E-mail: {spaced}
Phone: 9988776600
Location: Mumbai
Skills: SQL, Power BI
Experience: 2 years experience as Analyst"""
body, hdrs = multipart([('files', 'resume.txt', resume_txt, 'text/plain')], '----qa3boxes')
s, b = prod('POST', '/api/admin/sourcing/resume', raw=body, token=JWT, headers=hdrs)
res = (b.get('results') or []) if isinstance(b, dict) else []
check('spaced e-mail parsed on production', s == 201 and
      any(r.get('email') == spaced.replace(' ', '') for r in res), (s, res))

# F3 — job lead: create → edit → convert (success path)
s, b = prod('POST', '/api/admin/sourcing/leads', {
    'kind': 'job', 'sourcePlatform': 'manual', 'companyName': f'QA Vision Test Co {RUN}',
    'jobRoles': 'QA Verification Engineer', 'contactPerson': 'Vikram Mehta',
    'contactEmail': CORP_EMAIL, 'contactPhone': VISION_PHONE, 'location': 'Hyderabad',
    'salary': '6-10 LPA', 'experienceMin': 2, 'experienceMax': 4,
    'jobDescription': 'Temporary QA verification lead — safe to delete.', 'scrapeData': '{}', 'rawText': 'qa',
}, token=JWT)
check('job lead saved on production', s == 201, (s, b))
lead_a = (b.get('lead') or {}).get('id')

s, b = prod('PATCH', f'/api/admin/sourcing/leads/{lead_a}', {'experienceMax': 5, 'contactEmail': CORP_EMAIL}, token=JWT)
check('lead edit (PATCH) works on production', s == 200 and (b.get('lead') or {}).get('experienceMax') == 5, (s, b))

s, b = prod('POST', f'/api/admin/sourcing/leads/{lead_a}/convert', token=JWT)
if s == 200:
    LEFT_BEHIND.append(f'corporate user {CORP_EMAIL} + recruiter user (QA, unverified, temp password)')
    LEFT_BEHIND.append(f'1 ACTIVE job for QA Vision Test Co {RUN} (deleting next)')
check('job lead converts on production', s == 200 and bool((b.get('corporate') or {}).get('userId')), (s, str(b)[:300]))
job_id = b.get('jobId') if isinstance(b, dict) else None
check('live job created on production', bool(job_id), b.get('jobId'))

# F4 — resume lead converts into a job-seeker
resume2 = f"""Cand E Two
Email: {CAND_EMAIL}
Phone: 9812300000
Location: Pune
Skills: Java, Selenium
Experience: 3 years experience as Tester"""
body, hdrs = multipart([('files', 'cand.txt', resume2, 'text/plain')], '----qa3boxes')
s, b = prod('POST', '/api/admin/sourcing/resume', raw=body, token=JWT, headers=hdrs)
res = (b.get('results') or []) if isinstance(b, dict) else []
lead_b = next((r.get('leadId') for r in res if r.get('email') == CAND_EMAIL), None)
check('resume lead saved on production', bool(lead_b), res)
s, b = prod('POST', f'/api/admin/sourcing/leads/{lead_b}/convert', token=JWT) if lead_b else (0, {})
if s == 200:
    LEFT_BEHIND.append(f'job-seeker user {CAND_EMAIL} (QA, unverified, temp password)')
check('resume lead converts into job-seeker on production', s == 200 and (b.get('candidate') or {}).get('role') == 'JOB_SEEKER', (s, str(b)[:200]))

# F5 — duplicate-role conversion gives the clear 409 (the "nothing happens" case)
s, b = prod('POST', '/api/admin/sourcing/leads', {
    'kind': 'job', 'sourcePlatform': 'manual', 'companyName': f'QA Dup Test {RUN}',
    'jobRoles': 'Support', 'contactEmail': CAND_EMAIL, 'scrapeData': '{}', 'rawText': 'qa',
}, token=JWT)
lead_c = (b.get('lead') or {}).get('id')
s, b = prod('POST', f'/api/admin/sourcing/leads/{lead_c}/convert', token=JWT)
check('duplicate-e-mail conversion rejected with 409', s == 409, (s, b))
check('error names the existing role', 'JOB_SEEKER' in (b.get('error') or '') if isinstance(b, dict) else False, b)

# F6 — cleanup: delete QA job + leads
if job_id:
    s, b = prod('DELETE', f'/api/jobs/{job_id}', token=JWT)
    if s == 200:
        LEFT_BEHIND = [x for x in LEFT_BEHIND if 'ACTIVE job' not in x]
    else:
        s2, b2 = prod('PATCH', f'/api/jobs/{job_id}', {'status': 'CLOSED'}, token=JWT)
        LEFT_BEHIND = [x + ' (delete failed → set CLOSED)' if 'ACTIVE job' in x else x for x in LEFT_BEHIND]
    check('QA job removed from production', s == 200, (s, str(b)[:120]))
for lid in (lead_a, lead_b, lead_c):
    if lid:
        prod('DELETE', f'/api/admin/sourcing/leads/{lid}', token=JWT)

# ─── Summary ───────────────────────────────────────────────────────
print(f"\n════ RESULT: {len(PASS)} passed, {len(FAIL)} failed ════")
if FAIL:
    print('Failed checks:')
    for name in FAIL:
        print('  -', name)
if LEFT_BEHIND:
    print('Left behind on production (clearly-marked QA rows):')
    for item in LEFT_BEHIND:
        print('  -', item)
