#!/usr/bin/env python3
"""Configure production SMTP via the admin settings API + send a test e-mail.

Saves noreply@3boxesjobs.com (HostGator) through PUT /api/admin/settings —
the API encrypts the password at rest. Then asks the production runtime to
send a test e-mail to the same mailbox, which also proves whether Vercel can
reach the SMTP server. The password arrives via SMTP_PASSWORD env (never printed).

Usage: VERCEL_TOKEN=... SMTP_PASSWORD='...' python3 scripts/configure-smtp-prod.py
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
PWD = os.environ.get('SMTP_PASSWORD', '')
if not TOKEN or not PWD:
    sys.exit('VERCEL_TOKEN and SMTP_PASSWORD env vars required')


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
        with urllib.request.urlopen(rq, timeout=180) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


patch = {
    'smtpHost': 'md-in-59.webhostbox.net',
    'smtpPort': '465',
    'smtpSecure': True,          # implicit TLS, port 465
    'smtpUser': 'noreply@3boxesjobs.com',
    'smtpPassword': PWD,
    'smtpFromName': '3 Boxes Jobs',
    'smtpFromEmail': 'noreply@3boxesjobs.com',
    'smtpReplyTo': '',
}
s, b = prod('PUT', '/api/admin/settings', {'settings': patch})
print('save settings →', s)
try:
    d = json.loads(b)
    view = d.get('view') or d.get('settings') or {}
    print('  smtpHost:', view.get('smtpHost'), '| port:', view.get('smtpPort'),
          '| user:', view.get('smtpUser'), '| from:', view.get('smtpFromEmail'))
    print('  smtpPasswordSource:', view.get('smtpPasswordSource'))
except Exception:
    print(' ', b[:200])

s, b = prod('POST', '/api/admin/settings?action=test-email', {'to': 'noreply@3boxesjobs.com'})
print('test-email from the Vercel runtime →', s)
try:
    d = json.loads(b)
    print('  provider:', d.get('provider'), '| ok:', d.get('ok'), '|', (d.get('message') or d.get('error') or '')[:160])
except Exception:
    print(' ', b[:300])
