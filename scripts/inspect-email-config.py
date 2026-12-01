#!/usr/bin/env python3
"""Inspect the production SMTP settings + Resend verified domains.

Secrets (SMTP password, API keys) are fetched in-memory and never printed.
Prints only configuration facts needed to diagnose the 550 sender-verify failure.
"""
import json
import os
import sys
import urllib.request

PROJECT = '3boxesjobs-production'
TEAM_SLUG = 'pmkshars-projects'
TOKEN = os.environ.get('VERCEL_TOKEN', '')
if not TOKEN:
    sys.exit('VERCEL_TOKEN env var required')


def api(url, method='GET', body=None, headers=None):
    hdrs = {'Authorization': 'Bearer ' + TOKEN}
    hdrs.update(headers or {})
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.loads(res.read().decode() or '{}')


envs = api(f'https://api.vercel.com/v9/projects/{PROJECT}/env?limit=100&teamId={TEAM_SLUG}').get('envs', [])
ids = {e['key']: e['id'] for e in envs}


def reveal(key):
    if key not in ids:
        return ''
    return api(f'https://api.vercel.com/v9/projects/{PROJECT}/env/{ids[key]}?reveal=true&teamId={TEAM_SLUG}').get('value') or ''


db_url = reveal('DATABASE_URL_UNPOOLED')
if not db_url:
    sys.exit('DATABASE_URL_UNPOOLED not revealable')

# ── Production SiteSetting rows (non-secret values only) ──────────
import psycopg
with psycopg.connect(db_url, connect_timeout=30) as conn:
    rows = conn.execute("SELECT key, value FROM \"SiteSetting\"").fetchall()
print('── SiteSetting rows in production ──')
settings = {}
for k, v in rows:
    settings[k] = v
    if k in SECRET_KEYS if (SECRET_KEYS := ('smtpPassword', 'gaServiceAccountJson')) else False:
        print(f'  {k} = <hidden, len {len(v) if v else 0}>')
    else:
        print(f'  {k} = {v!r}')

# ── Resend account: verified domains ──────────────────────────────
key = reveal('RESEND_API_KEY')
print('\n── Resend account ──')
if not key:
    print('  RESEND_API_KEY empty/missing')
else:
    try:
        d = api('https://api.resend.com/domains', headers={'Authorization': 'Bearer ' + key})
        domains = d.get('data', [])
        if not domains:
            print('  NO domains verified in this Resend account')
        for dom in domains:
            print(f"  {dom.get('name')}  status={dom.get('status')}  id={dom.get('id')}")
    except urllib.error.HTTPError as e:
        print('  Resend API error:', e.code, e.read().decode()[:200])
