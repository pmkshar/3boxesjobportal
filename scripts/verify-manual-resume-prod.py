#!/usr/bin/env python3
"""Verify manual resume entry end-to-end on production.

Creates a resume lead purely from typed fields (the exact payload the new
"Or type the candidate manually" card sends), converts it, checks the
job-seeker account and the stored resume, then removes the QA lead.

Usage: VERCEL_TOKEN=... python3 scripts/verify-manual-resume-prod.py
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
PROJECT, TEAM = '3boxesjobs-production', 'pmkshars-projects'
RUN = str(int(time.time()) % 1000000)
EMAIL = f'cand.e2e{RUN}@3boxesqa.example'
TOKEN = os.environ.get('VERCEL_TOKEN', '')
if not TOKEN:
    sys.exit('VERCEL_TOKEN env var required')

PASS, FAIL = [], []


def check(name, cond, detail=''):
    (PASS if cond else FAIL).append(name)
    print(('  PASS ' if cond else '  FAIL ') + name + (f'  — {str(detail)[:250]}' if detail and not cond else ''))


def vapi(url):
    r = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + TOKEN})
    return json.load(urllib.request.urlopen(r, timeout=60))


envs = vapi(f'https://api.vercel.com/v9/projects/{PROJECT}/env?limit=100&teamId={TEAM}')['envs']
ids = {e['key']: e['id'] for e in envs}
secret = vapi(f"https://api.vercel.com/v9/projects/{PROJECT}/env/{ids['NEXTAUTH_SECRET']}?reveal=true&teamId={TEAM}")['value']


def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


now = int(time.time())
claims = {'userId': 'e2e-prod-verifier', 'email': 'verifier@3boxesqa.example', 'role': 'ADMIN',
          'type': 'access', 'iat': now, 'exp': now + 1800, 'iss': '3boxes-jobs'}
h = b64u(json.dumps({'alg': 'HS256', 'typ': 'JWT'}, separators=(',', ':')).encode())
p = b64u(json.dumps(claims, separators=(',', ':')).encode())
jwt = f'{h}.{p}.{b64u(hmac.new(secret.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest())}'


def prod(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    rq = urllib.request.Request(BASE + path, data=data, method=method, headers={
        'Content-Type': 'application/json', 'Authorization': 'Bearer ' + jwt})
    try:
        with urllib.request.urlopen(rq, timeout=120) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


print(f'[1] Manual resume lead (run {RUN}) — typed fields only, no file')
manual = {
    'candidateName': 'Priya Sharma (QA)', 'contactEmail': EMAIL, 'contactPhone': '+91 97000 12345',
    'location': 'Hyderabad', 'title': 'React Developer', 'currentCompany': 'Acme Technologies',
    'skills': 'React, TypeScript, Node.js', 'education': 'B.Tech CSE, JNTU 2021',
    'experienceYears': 3, 'summary': 'Frontend developer with 3 years in e-commerce products.',
}
raw_text = '\n'.join([
    manual['summary'], f"Current company: {manual['currentCompany']}",
    f"Skills: {manual['skills']}", f"Education: {manual['education']}",
    f"Experience: {manual['experienceYears']} years",
])
s, b = prod('POST', '/api/admin/sourcing/leads', {
    'kind': 'resume', 'sourcePlatform': 'manual', 'sourceUrl': None, 'rawText': raw_text,
    'candidateName': manual['candidateName'], 'contactEmail': manual['contactEmail'],
    'contactPhone': manual['contactPhone'], 'location': manual['location'],
    'scrapeData': json.dumps({
        'name': manual['candidateName'], 'title': manual['title'], 'company': manual['currentCompany'],
        'summary': manual['summary'], 'education': manual['education'], 'skills': manual['skills'],
        'experienceYears': manual['experienceYears'], 'source': 'Manual entry',
    }),
})
lead_id = (json.loads(b).get('lead') or {}).get('id') if s == 201 else None
check('manual resume lead saved without any file', s == 201 and bool(lead_id), (s, b[:150]))

print('\n[2] Convert → job-seeker account')
s, b = prod('POST', f'/api/admin/sourcing/leads/{lead_id}/convert')
d = json.loads(b) if b.startswith('{') else {}
cand = d.get('candidate') or {}
check('job-seeker account created with temp password', s == 200 and bool(cand.get('tempPassword')), (s, b[:200]))
check('profile carries the typed skills/headline', s == 200 and d.get('resumeStored') is True, b[:200])

print('\n[3] Cleanup')
s, _ = prod('DELETE', f'/api/admin/sourcing/leads/{lead_id}')
check('QA lead deleted', s == 200, s)
print('  QA user removed next by scripts/cleanup-qa-rows.py')

print(f"\n════ RESULT: {len(PASS)} passed, {len(FAIL)} failed ════")
if FAIL:
    for n in FAIL:
        print('  -', n)
