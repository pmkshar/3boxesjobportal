#!/usr/bin/env python3
"""Delete the seed jobs that belong to the demo company '3 Boxes Technologies'.

Backup-first: every job row is saved to prod-inventory/backup-demo-jobs-<date>.json
before deletion, then each is removed via DELETE /api/jobs/{id} with the admin token,
and the live counts are re-checked.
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
DEMO_COMPANY = '3 Boxes Technologies'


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


def main():
    for attempt in range(4):
        status, payload = call('POST', '/api/auth/login', {
            'email': 'superadmin@3boxesjobs.com',
            'password': os.environ.get('ADMIN_PASSWORD', 'demo123'),
        })
        if status == 200 and payload.get('token'):
            token = payload['token']
            print('login OK')
            break
        time.sleep(15)
    else:
        raise SystemExit('could not log in')

    # 1. Fresh fetch of all jobs; find the demo company's rows
    demo_jobs = []
    page = 1
    while True:
        s, payload = call('GET', f'/api/jobs?page={page}&limit=100')
        if s != 200:
            raise SystemExit(f'GET /api/jobs -> {s}')
        jobs = payload.get('jobs', [])
        demo_jobs += [j for j in jobs if (j.get('corporate') or {}).get('companyName') == DEMO_COMPANY]
        if page >= payload.get('totalPages', 1) or not jobs:
            break
        page += 1
    print(f"demo-company jobs found: {len(demo_jobs)}")
    for j in demo_jobs:
        print(f"  - {j['id']}  {j['title'][:60]}")

    if not demo_jobs:
        print('nothing to delete')
        return

    # 2. Backup
    stamp = datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')
    backup_path = f'{OUT}/backup-demo-jobs-{stamp}.json'
    with open(backup_path, 'w') as f:
        json.dump({'company': DEMO_COMPANY, 'jobs': demo_jobs}, f, indent=2, default=str)
    print(f'BACKUP saved: {backup_path}')

    # 3. Delete each
    for j in demo_jobs:
        s, payload = call('DELETE', f"/api/jobs/{j['id']}", token=token)
        print(f"  DELETE {j['id']}: HTTP {s} {payload if s != 200 else 'OK'}")

    # 4. Verify
    s, refresh = call('GET', '/api/data-refresh')
    print('POST-CLEAN STATS:', json.dumps(refresh.get('stats', {})))


if __name__ == '__main__':
    main()
