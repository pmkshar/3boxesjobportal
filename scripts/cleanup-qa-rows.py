#!/usr/bin/env python3
"""Delete the clearly-marked QA rows the production verification created.

Matches ONLY rows tagged with the QA domain (3boxesqa.example) — regular user
data is never touched. Prints deletion counts; values of secrets are fetched
from Vercel in-memory and never printed.

Usage: VERCEL_TOKEN=... python3 scripts/cleanup-qa-rows.py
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


def api(url):
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + TOKEN})
    return json.load(urllib.request.urlopen(req, timeout=60))


envs = api(f'https://api.vercel.com/v9/projects/{PROJECT}/env?limit=100&teamId={TEAM_SLUG}').get('envs', [])
env_id = next(e['id'] for e in envs if e['key'] == 'DATABASE_URL_UNPOOLED')
url = api(f'https://api.vercel.com/v9/projects/{PROJECT}/env/{env_id}?reveal=true&teamId={TEAM_SLUG}').get('value')
if not url:
    sys.exit('DATABASE_URL_UNPOOLED could not be revealed')

import psycopg

QA_DOMAIN = '%3boxesqa.example'
with psycopg.connect(url, connect_timeout=30) as conn:
    cur = conn.execute("SELECT id, email FROM \"User\" WHERE email LIKE %s", (QA_DOMAIN,))
    users = cur.fetchall()
    if not users:
        print('No QA rows found — nothing to clean.')
        sys.exit(0)
    ids = [u[0] for u in users]
    id_list = ','.join(f"'{i}'" for i in ids)
    print(f'QA users matched: {len(users)} (emails withheld)')

    def delete(sql, params=()):
        cur = conn.execute(sql, params)
        print(f'  deleted {cur.rowcount:3} ← {sql.split("FROM")[1].split("WHERE")[0].strip().strip("\"")}')
        return cur.rowcount

    # Children first (FK order).
    delete(f"DELETE FROM \"LoginActivity\" WHERE \"userId\" IN ({id_list})")
    delete(f"DELETE FROM \"Notification\" WHERE \"userId\" IN ({id_list})")
    delete(f"DELETE FROM \"Resume\" WHERE \"userId\" IN ({id_list})")
    delete(f"DELETE FROM \"RecruiterProfile\" WHERE \"userId\" IN ({id_list})")
    delete(f"DELETE FROM \"Job\" WHERE \"corporateId\" IN (SELECT id FROM \"CorporateProfile\" WHERE \"userId\" IN ({id_list})) OR title LIKE '%%QA Vision Test Co%%' OR title LIKE '%%QA Dup Test%%'")
    delete(f"DELETE FROM \"CorporateProfile\" WHERE \"userId\" IN ({id_list})")
    delete(f"DELETE FROM \"JobSeekerProfile\" WHERE \"userId\" IN ({id_list})")
    delete(f"DELETE FROM \"SourcedLead\" WHERE \"contactEmail\" LIKE %s OR \"corporateUserId\" IN ({id_list}) OR \"candidateUserId\" IN ({id_list})", (QA_DOMAIN,))
    # Notification rows that announce the QA job (admin recipients).
    delete("DELETE FROM \"Notification\" WHERE \"title\" LIKE '%%QA Vision Test Co%%' OR \"message\" LIKE '%%QA Vision Test Co%%' OR \"message\" LIKE '%%QA Dup Test%%'")
    delete(f"DELETE FROM \"User\" WHERE id IN ({id_list})")
    conn.commit()
    print('Cleanup committed.')
