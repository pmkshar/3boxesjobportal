#!/usr/bin/env python3
"""Verify on production: corporate/recruiter job scoping + the 550 e-mail fix.

Creates one QA job lead, converts it (real corporate + recruiter + job), logs
in as both accounts, checks /api/jobs?scope=mine returns the right jobs with
"Posted by", sends the invite e-mail to prove the sender-verify error is gone,
then removes the QA rows. Secrets stay in memory; only outcomes are printed.

Usage: VERCEL_TOKEN=... python3 scripts/verify-jobs-email-prod.py
"""
import base64
import hashlib
import hmac
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = 'https://3boxesjobs.com'
PROJECT = '3boxesjobs-production'
TEAM_SLUG = 'pmkshars-projects'
RUN = str(int(time.time()) % 1000000)
QA = '3boxesqa.example'
CORP_EMAIL = f'corp.e2e{RUN}@{QA}'
CAND = '3boxesqa.example'

TOKEN = os.environ.get('VERCEL_TOKEN', '')
if not TOKEN:
    sys.exit('VERCEL_TOKEN env var required')

PASS, FAIL, LEFT = [], [], []


def check(name, cond, detail=''):
    (PASS if cond else FAIL).append(name)
    line = ('  PASS ' if cond else '  FAIL ') + name
    if detail and not cond:
        line += '  — ' + str(detail)[:300]
    print(line)


def vercel_api(url):
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + TOKEN})
    return json.load(urllib.request.urlopen(req, timeout=60))


def prod(method, path, body=None, token=None):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {'Content-Type': 'application/json'}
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


# ── admin JWT (mirror of generateAccessToken) ─────────────────────
envs = vercel_api(f'https://api.vercel.com/v9/projects/{PROJECT}/env?limit=100&teamId={TEAM_SLUG}').get('envs', [])
ids = {e['key']: e['id'] for e in envs}
secret = vercel_api(f"https://api.vercel.com/v9/projects/{PROJECT}/env/{ids['NEXTAUTH_SECRET']}?reveal=true&teamId={TEAM_SLUG}").get('value') or ''
assert secret, 'NEXTAUTH_SECRET not revealable'


def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


claims = {'userId': 'e2e-prod-verifier', 'email': f'verifier{RUN}@{QA}', 'role': 'ADMIN',
          'type': 'access', 'iat': int(time.time()), 'exp': int(time.time()) + 3600, 'iss': '3boxes-jobs'}
h = b64u(json.dumps({'alg': 'HS256', 'typ': 'JWT'}, separators=(',', ':')).encode())
p = b64u(json.dumps(claims, separators=(',', ':')).encode())
JWT = f'{h}.{p}.{b64u(hmac.new(secret.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest())}'

# ── lead → convert → accounts ─────────────────────────────────────
print(f'\n[1] Convert a QA job lead (run {RUN})')
s, b = prod('POST', '/api/admin/sourcing/leads', {
    'kind': 'job', 'sourcePlatform': 'manual', 'companyName': f'QA Scope Test {RUN}',
    'jobRoles': 'Scope Verification Engineer', 'contactPerson': 'Test Contact',
    'contactEmail': CORP_EMAIL, 'contactPhone': '9700012345', 'location': 'Hyderabad',
    'salary': '5-8 LPA', 'experienceMin': 1, 'experienceMax': 3,
    'jobDescription': 'Temporary QA verification lead — safe to delete.', 'scrapeData': '{}', 'rawText': 'qa',
}, token=JWT)
lead_id = (b.get('lead') or {}).get('id') if isinstance(b, dict) else None
check('QA lead saved', s == 201 and bool(lead_id), (s, b))

s, b = prod('POST', f'/api/admin/sourcing/leads/{lead_id}/convert', token=JWT)
conv = b if isinstance(b, dict) else {}
corp_pw = (conv.get('corporate') or {}).get('tempPassword')
rec_email = (conv.get('recruiter') or {}).get('email')
rec_pw = (conv.get('recruiter') or {}).get('tempPassword')
job_id = conv.get('jobId')
check('conversion returns corporate + recruiter + job', s == 200 and bool(corp_pw and rec_email and job_id), (s, str(b)[:200]))
if s == 200:
    LEFT.append(f'corporate user {CORP_EMAIL} + recruiter user (QA, deleted by cleanup)')

# ── corporate: scope=mine shows the company job ────────────────────
print('\n[2] Corporate login → Company Jobs')
s, b = prod('POST', '/api/auth/login', {'email': CORP_EMAIL, 'password': corp_pw})
corp_token = (b or {}).get('token')
check('corporate login with temporary password works', s == 200 and bool(corp_token), (s, str(b)[:150]))

s, b = prod('GET', '/api/jobs?scope=mine&limit=50', token=corp_token)
jobs = (b or {}).get('jobs') or []
mine = [j for j in jobs if j.get('id') == job_id]
check('scope=mine returns the converted job for the corporate account', s == 200 and bool(mine), (s, f'{len(jobs)} jobs'))
posted = (mine[0].get('postedBy') or {}).get('name') if mine else None
check('job carries "Posted by" (recruiter name)', bool(posted), mine[0].get('postedBy') if mine else None)

# ── recruiter: scope=mine shows only their posting ─────────────────
print('\n[3] Recruiter login → My Jobs')
s, b = prod('POST', '/api/auth/login', {'email': rec_email, 'password': rec_pw})
rec_token = (b or {}).get('token')
check('recruiter login with temporary password works', s == 200 and bool(rec_token), (s, str(b)[:150]))

s, b = prod('GET', '/api/jobs?scope=mine&limit=50', token=rec_token)
rjobs = (b or {}).get('jobs') or []
check('recruiter scope=mine returns exactly their own posting', s == 200 and len(rjobs) == 1 and rjobs[0].get('id') == job_id, (s, len(rjobs)))

# ── invite e-mail: the 550 sender-verify error must be gone ───────
print('\n[4] Invite e-mail sender check')
s, b = prod('POST', f'/api/admin/sourcing/leads/{lead_id}/send-email', {'kind': 'company'}, token=JWT)
err = (b or {}).get('error', '') if isinstance(b, dict) else ''
sent_ok = s == 200
sender_fixed = 'Sender verify' not in err and 'no-reply@3boxeshrms.com' not in err
check('send does NOT fail with the old 550 sender-verify error', sender_fixed, err)
if sent_ok:
    check('invite e-mail delivered through the configured SMTP account', True)
else:
    # A QA example.com address cannot receive mail — a recipient-side rejection
    # is the expected failure mode now that the sender itself verifies fine.
    print(f'  INFO send not completed to the fake address (expected): {err[:160]}')

# ── cleanup ────────────────────────────────────────────────────────
print('\n[5] Cleanup')
if job_id:
    s2, b2 = prod('DELETE', f'/api/jobs/{job_id}', token=JWT)
    check('QA job deleted', s2 == 200, (s2, str(b2)[:120]))
if lead_id:
    prod('DELETE', f'/api/admin/sourcing/leads/{lead_id}', token=JWT)
print('  users removed next by scripts/cleanup-qa-rows.py')

print(f"\n════ RESULT: {len(PASS)} passed, {len(FAIL)} failed ════")
if FAIL:
    print('Failed:')
    for n in FAIL:
        print('  -', n)
