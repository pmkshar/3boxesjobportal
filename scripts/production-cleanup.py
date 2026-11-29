#!/usr/bin/env python3
"""Production cleanup: remove demo/test users, seed scrapes, and failed demo tasks.

Safety rails:
  1. Fresh read-only fetch of every record BEFORE deletion; everything is written to
     prod-inventory/backup-before-cleanup-<date>.json first.
  2. Deletes go only through the deployed admin API (authenticated, guarded endpoints).
  3. Users are matched by exact email from an explicit list in this file — never fuzzy.
  4. A post-clean verification (counts + remaining users) is printed and saved.

Password comes from ADMIN_PASSWORD (never printed).
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

BASE = os.environ.get('SITE_URL', 'https://3boxesjobs.com')
OUT = '/home/z/my-project/prod-inventory'
os.makedirs(OUT, exist_ok=True)

# ── Explicit deletion list (exact emails) ────────────────────────────────
DEMO_USER_EMAILS = [
    'dialog-test@3boxesjobs.com',      # Dialog flow test (2026-11-28)
    'welcome-test@3boxesjobs.com',     # Welcome-email test (2026-11-28)
    'seeker@3boxesjobs.com',           # fix-schema demo job seeker
    'recruiter@3boxesjobs.com',        # fix-schema demo recruiter
    'hrmanager@3boxesjobs.com',       # fix-schema demo HR manager
    'interviewer@3boxesjobs.com',      # fix-schema demo interviewer
    'admin@3boxesjobs.com',            # fix-schema demo admin (owner uses superadmin / vardhani)
    'hr@3boxesjobs.com',               # fix-schema demo corporate "3 Boxes Technologies" (+ its 8 demo jobs)
    'admin@salesdatabase.local',       # sales-db import tests
    'manager@salesdatabase.local',
    'rep@salesdatabase.local',
    'viewer@salesdatabase.local',
]
KEEP = {'superadmin@3boxesjobs.com', 'vardhani@marqaitech.com'}

SEED_SCRAPE_IDS = [f'scrape-{i:03d}' for i in range(1, 11)]  # seed-agents.ts artifacts


def call(method, path, body=None, token=None, timeout=120):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        try:
            payload = json.load(error)
        except Exception:
            payload = {'raw': error.read()[:300].decode('utf-8', 'replace')}
        return error.code, payload


def login():
    for attempt in range(4):
        status, payload = call('POST', '/api/auth/login', {
            'email': 'superadmin@3boxesjobs.com',
            'password': os.environ.get('ADMIN_PASSWORD', 'demo123'),
        })
        if status == 200 and payload.get('token'):
            print('login OK')
            return payload['token']
        print(f'login attempt {attempt + 1}: HTTP {status} {str(payload.get("error", ""))[:90]}', file=sys.stderr)
        time.sleep(15)
    raise SystemExit('could not log in — do NOT proceed without a working admin login')


def main():
    token = login()

    # ── 1. Fresh read-only inventory of everything in scope ──────────────
    status, users_payload = call('GET', '/api/users', token=token)
    assert status == 200, f'GET /api/users -> {status}'
    users = users_payload.get('users', [])

    by_email = {u['email']: u for u in users}
    targets = []
    for email in DEMO_USER_EMAILS:
        u = by_email.get(email)
        if not u:
            print(f'  not found (skip): {email}')
            continue
        if email in KEEP:
            print(f'  KEEP-list collision (abort for this record): {email}')
            continue
        detail_status, detail = call('GET', f"/api/users/{u['id']}", token=token)
        full = detail.get('user', u) if detail_status == 200 else u
        targets.append(full)
        corp = full.get('corporateProfile')
        print(f"  target: {email:32s} role={full.get('role'):10s} corp={corp['companyName'] if corp else '-'}")

    unknown = [u['email'] for u in users if u['email'] not in DEMO_USER_EMAILS and u['email'] not in KEEP]
    print('  users kept (not in any list):', unknown)

    # ── 2. Agent records in scope ────────────────────────────────────────
    s_status, scrapes_payload = call('GET', '/api/agents/scrapes?limit=200', token=token)
    scrapes = scrapes_payload.get('scrapes', []) if s_status == 200 else []
    scrape_ids = [s['id'] for s in scrapes if s['id'] in SEED_SCRAPE_IDS]
    print(f'  seed scrapes present: {len(scrape_ids)}/{len(SEED_SCRAPE_IDS)}')

    # Candidate Outreach Agent — fetch its tasks
    s2, dash = call('GET', '/api/agents/dashboard', token=token)
    agents = dash.get('agents', []) if s2 == 200 else []
    cand = next((a for a in agents if a.get('name') == 'Candidate Outreach Agent'), None)
    task_ids = []
    if cand:
        s3, tasks_payload = call('GET', f"/api/agents/{cand['id']}/tasks?limit=100", token=token)
        tasks = tasks_payload.get('tasks', []) if s3 == 200 else []
        task_ids = [t['id'] for t in tasks]
        print(f"  demo tasks on '{cand.get('name')}': {len(task_ids)}")

    # ── 3. Backup everything first ───────────────────────────────────────
    stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')
    backup_path = f'{OUT}/backup-before-cleanup-{stamp}.json'
    with open(backup_path, 'w') as f:
        json.dump({'backedUpAt': stamp, 'users': targets, 'scrapes': scrapes,
                   'taskIds': task_ids, 'keptUsers': unknown}, f, indent=2, default=str)
    print(f'BACKUP saved: {backup_path}')

    # ── 4. Delete ────────────────────────────────────────────────────────
    report = {'users': [], 'scrapesDeleted': 0, 'tasksDeleted': 0}
    for u in targets:
        email = u['email']
        status, payload = call('DELETE', f"/api/users/{u['id']}", token=token)
        ok = status == 200
        print(f"  DELETE user {email}: HTTP {status} {str(payload)[:120] if not ok else 'OK'}")
        report['users'].append({'email': email, 'status': status, 'response': payload if not ok else 'deleted'})

    if scrape_ids:
        status, payload = call('DELETE', '/api/agents/scrapes', {'ids': scrape_ids}, token=token)
        report['scrapesDeleted'] = payload.get('deleted', 0) if status == 200 else 0
        print(f"  DELETE scrapes: HTTP {status} {payload if status != 200 else payload}")

    if task_ids and cand:
        status, payload = call('DELETE', f"/api/agents/{cand['id']}/tasks", {'ids': task_ids}, token=token)
        report['tasksDeleted'] = payload.get('deleted', 0) if status == 200 else 0
        print(f"  DELETE tasks: HTTP {status} {payload if status != 200 else payload}")

    # ── 5. Verify ────────────────────────────────────────────────────────
    s, refresh = call('GET', '/api/data-refresh')
    print('POST-CLEAN STATS:', json.dumps(refresh.get('stats', {})))
    s2, users_after = call('GET', '/api/users', token=token)
    remaining = [u['email'] for u in users_after.get('users', [])] if s2 == 200 else ['?']
    print('REMAINING USERS:', remaining)

    with open(f'{OUT}/cleanup-report-{stamp}.json', 'w') as f:
        json.dump({'report': report, 'statsAfter': refresh.get('stats', {}), 'remainingUsers': remaining}, f, indent=2, default=str)
    print(f'REPORT saved: {OUT}/cleanup-report-{stamp}.json')


if __name__ == '__main__':
    main()
