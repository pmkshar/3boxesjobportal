#!/usr/bin/env python3
"""Send one sourcing invite through the production app and print the outcome.

Uses the newest QA lead (3boxesqa.example); converts it first if still pending.
Run after changing the SMTP port in site settings to see whether the new port
is reachable from Vercel.

Usage: VERCEL_TOKEN=... python3 scripts/test-send-email-587.py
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
TOKEN = os.environ.get('VERCEL_TOKEN', '')
if not TOKEN:
    sys.exit('VERCEL_TOKEN env var required')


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


def prod(method, path, body=None, tok=None):
    data = json.dumps(body).encode() if body is not None else None
    hd = {'Content-Type': 'application/json'}
    if tok:
        hd['Authorization'] = 'Bearer ' + tok
    rq = urllib.request.Request(BASE + path, data=data, headers=hd, method=method)
    try:
        with urllib.request.urlopen(rq, timeout=120) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


s, b = prod('GET', '/api/admin/sourcing/leads?take=10', tok=jwt)
leads = json.loads(b).get('leads', [])
qa = [l for l in leads if '3boxesqa.example' in (l.get('contactEmail') or '')]
if not qa:
    run = int(time.time()) % 1000000
    s, b = prod('POST', '/api/admin/sourcing/leads', {
        'kind': 'job', 'sourcePlatform': 'manual', 'companyName': f'QA SMTP Test {run}',
        'jobRoles': 'SMTP Reachability Tester', 'contactPerson': 'Test Contact',
        'contactEmail': f'corp.e2e{run}@3boxesqa.example', 'contactPhone': '9700012345',
        'location': 'Hyderabad', 'salary': '5-8 LPA', 'experienceMin': 1, 'experienceMax': 3,
        'jobDescription': 'Temporary QA lead — safe to delete.', 'scrapeData': '{}', 'rawText': 'qa',
    }, tok=jwt)
    if s != 201:
        sys.exit(f'lead creation failed: {s} {b[:150]}')
    qa = [{'id': json.loads(b)['lead']['id'], 'status': 'pending', 'companyName': f'QA SMTP Test {run}'}]
lead = qa[0]
print('using lead:', lead['id'], '| status:', lead['status'], '| company:', (lead.get('companyName') or '')[:40])
if lead['status'] != 'converted':
    s, b = prod('POST', f"/api/admin/sourcing/leads/{lead['id']}/convert", tok=jwt)
    print('convert:', s, b[:150])

s, b = prod('POST', f"/api/admin/sourcing/leads/{lead['id']}/send-email", {'kind': 'company'}, tok=jwt)
print('send-email → HTTP', s)
try:
    d = json.loads(b)
    if d.get('ok'):
        print('DELIVERED:', d.get('message', '')[:150])
    else:
        print('FAILED:', (d.get('error') or '')[:350])
except Exception:
    print(b[:350])
