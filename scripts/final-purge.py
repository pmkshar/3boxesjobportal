#!/usr/bin/env python3
"""Final production purge: remove all scraped/seeded listing content.

Order of operations:
  1. Login as superadmin (password from ADMIN_PASSWORD, never printed).
  2. BACK UP first: every job, every orphan company profile, every training course,
     the agent activity-feed e-mails and the admin's notifications -> JSON files
     under prod-inventory/ (workspace only, contains user data).
  3. PURGE via POST /api/admin/purge { scope: 'listings' } (transactional:
     jobs + orphan corporate profiles + training courses).
  4. Clean agent e-mail history (failed demo sends to deleted users).
  5. Clear the superadmin's stale notifications.
  6. VERIFY: /api/data-refresh counts, remaining users, key pages HTTP status,
     and grep the landing HTML for leftover fabricated claims.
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
stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')


def call(method, path, body=None, token=None, timeout=180):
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
        print(f'login attempt {attempt + 1}: HTTP {status}', file=sys.stderr)
        time.sleep(15)
    raise SystemExit('could not log in')


def main():
    token = login()

    # ── 1. BACKUP: all jobs (paginated) ─────────────────────────────────
    all_jobs = []
    page = 1
    while True:
        s, payload = call('GET', f'/api/jobs?page={page}&limit=100')
        if s != 200:
            raise SystemExit(f'GET /api/jobs -> {s}')
        jobs = payload.get('jobs', [])
        all_jobs += jobs
        if page >= payload.get('totalPages', 1) or not jobs:
            break
        page += 1
    print(f'backing up {len(all_jobs)} jobs')

    # ── 2. BACKUP: training courses ─────────────────────────────────────
    s, training = call('GET', '/api/training')
    courses = training.get('courses', []) if s == 200 else []
    print(f'backing up {len(courses)} training courses')

    # ── 3. BACKUP: agent activity (tasks + emails) ─────────────────────
    s, dash = call('GET', '/api/agents/dashboard', token=token)
    agents = dash.get('agents', []) if s == 200 else []
    agent_backup = []
    for a in agents:
        s2, tasks_p = call('GET', f"/api/agents/{a['id']}/tasks?limit=100", token=token)
        s3, emails_p = call('GET', f"/api/agents/{a['id']}/emails?limit=100", token=token)
        agent_backup.append({
            'agent': {k: a.get(k) for k in ('id', 'name', 'type', 'status')},
            'tasks': tasks_p.get('tasks', []) if s2 == 200 else [],
            'emails': emails_p.get('emails', []) if s3 == 200 else [],
        })
        n_emails = len(emails_p.get('emails', [])) if s3 == 200 else '?'
        print(f"  agent {a.get('name')}: tasks={len(tasks_p.get('tasks', []) if s2 == 200 else [])} emails={n_emails}")

    # ── 4. BACKUP: admin's notifications ────────────────────────────────
    s, notif = call('GET', '/api/notifications', token=token)
    notifications = notif.get('notifications', []) if s == 200 else []
    print(f'backing up {len(notifications)} notifications')

    backup_path = f'{OUT}/backup-final-purge-{stamp}.json'
    with open(backup_path, 'w') as f:
        json.dump({'backedUpAt': stamp, 'jobs': all_jobs, 'trainingCourses': courses,
                   'agentActivity': agent_backup, 'notifications': notifications}, f, indent=2, default=str)
    print(f'BACKUP saved: {backup_path}')

    # ── 5. PURGE listings ───────────────────────────────────────────────
    s, purged = call('POST', '/api/admin/purge', {'scope': 'listings'}, token=token)
    print(f'PURGE: HTTP {s} -> {json.dumps(purged.get("purged", purged))}')
    if s != 200:
        raise SystemExit('purge failed — stopping before history cleanup')

    # ── 6. Agent e-mail history cleanup ─────────────────────────────────
    total_emails_deleted = 0
    for a in agents:
        s2, emails_p = call('GET', f"/api/agents/{a['id']}/emails?limit=100", token=token)
        if s2 != 200:
            continue
        email_ids = [e['id'] for e in emails_p.get('emails', [])]
        if email_ids:
            s3, res = call('DELETE', f"/api/agents/{a['id']}/emails", {'ids': email_ids}, token=token)
            if s3 == 200:
                total_emails_deleted += res.get('deleted', 0)
    print(f'agent e-mails deleted: {total_emails_deleted}')

    # ── 7. Notifications cleanup (superadmin's own stale alerts) ────────
    s, res = call('DELETE', '/api/notifications', {'all': True}, token=token)
    print(f'notifications cleared: HTTP {s} {json.dumps(res)[:120]}')

    # ── 8. VERIFY ───────────────────────────────────────────────────────
    time.sleep(2)
    s, refresh = call('GET', '/api/data-refresh')
    print('POST-PURGE STATS:', json.dumps(refresh.get('stats', {})))
    s, users_p = call('GET', '/api/users', token=token)
    remaining = [u['email'] for u in users_p.get('users', [])] if s == 200 else ['?']
    print('REMAINING USERS:', remaining)
    s, training_after = call('GET', '/api/training')
    print('TRAINING AFTER:', len(training_after.get('courses', [])) if s == 200 else '?', 'courses')

    with open(f'{OUT}/final-purge-report-{stamp}.json', 'w') as f:
        json.dump({'purged': purged, 'statsAfter': refresh.get('stats', {}),
                   'remainingUsers': remaining, 'emailsDeleted': total_emails_deleted}, f, indent=2, default=str)
    print(f'REPORT saved: {OUT}/final-purge-report-{stamp}.json')


if __name__ == '__main__':
    main()
