#!/usr/bin/env python3
"""Set the SMTP_* env fallback variables on the Vercel project.

The database settings (saved via the admin panel) stay the live source of
truth; these environment variables are the fallback the app reads when a
database key is missing. Password arrives via SMTP_PASSWORD env, never printed.

Usage: VERCEL_TOKEN=... SMTP_PASSWORD='...' python3 scripts/set-smtp-env.py
"""
import json
import os
import sys
import urllib.error
import urllib.request

PROJECT = '3boxesjobs-production'
TEAM_SLUG = 'pmkshars-projects'
TOKEN = os.environ.get('VERCEL_TOKEN', '')
PWD = os.environ.get('SMTP_PASSWORD', '')
if not TOKEN or not PWD:
    sys.exit('VERCEL_TOKEN and SMTP_PASSWORD env vars required')

VARS = {
    'SMTP_HOST': 'md-in-59.webhostbox.net',
    'SMTP_PORT': '465',
    'SMTP_SECURE': 'true',
    'SMTP_USER': 'noreply@3boxesjobs.com',
    'SMTP_PASSWORD': PWD,
    'SMTP_FROM_NAME': '3 Boxes Jobs',
    'SMTP_FROM_EMAIL': 'noreply@3boxesjobs.com',
}


def api(url, method='GET', body=None):
    hdrs = {'Authorization': 'Bearer ' + TOKEN}
    data = json.dumps(body).encode() if body is not None else None
    if data:
        hdrs['Content-Type'] = 'application/json'
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    with urllib.request.urlopen(req, timeout=60) as res:
        raw = res.read().decode()
        return json.loads(raw) if raw else {}


existing = {e['key']: e['id'] for e in api(
    f'https://api.vercel.com/v9/projects/{PROJECT}/env?limit=100&teamId={TEAM_SLUG}').get('envs', [])}

for key, value in VARS.items():
    payload = {'key': key, 'value': value, 'type': 'encrypted', 'target': ['production', 'preview', 'development']}
    try:
        if key in existing:
            api(f"https://api.vercel.com/v9/projects/{PROJECT}/env/{existing[key]}?teamId={TEAM_SLUG}",
                method='DELETE')
        api(f'https://api.vercel.com/v9/projects/{PROJECT}/env?teamId={TEAM_SLUG}', method='POST', body=payload)
        print(f'  set {key}')
    except urllib.error.HTTPError as e:
        print(f'  {key} FAILED: {e.code} {e.read().decode()[:120]}')

print('done — redeploy picks them up; the DB settings are already live without a redeploy')
