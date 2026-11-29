#!/usr/bin/env python3
"""Read-only inventory of the production portal data (GET requests only).

One super-admin login, then only GET calls. Raw responses are kept under
/home/z/my-project/prod-inventory/ (workspace only — contains user data);
the terminal gets a categorised summary so dummy vs. live records can be told apart.

Password comes from ADMIN_PASSWORD (never printed).
"""
import collections
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get('SITE_URL', 'https://3boxesjobs.com')
OUT = '/home/z/my-project/prod-inventory'
os.makedirs(OUT, exist_ok=True)


def call(method, path, body=None, token=None, timeout=120):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers=headers,
        method=method,
    )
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
    for attempt in range(6):
        status, payload = call('POST', '/api/auth/login', {
            'email': 'superadmin@3boxesjobs.com',
            'password': os.environ.get('ADMIN_PASSWORD', 'demo123'),
        })
        if status == 200 and payload.get('token'):
            return payload['token']
        print(f'login attempt {attempt + 1}: HTTP {status} {payload.get("error", "")[:80]}', file=sys.stderr)
        time.sleep(20)
    raise SystemExit('could not log in')


token = login()

ENDPOINTS = {
    'users': '/api/users',
    'candidates': '/api/candidates',
    'jobs': '/api/jobs?limit=500&page=1',
    'applications': '/api/applications',
    'admin_analytics': '/api/admin/analytics?range=30',
    'data_refresh': '/api/data-refresh',
    'training': '/api/training',
    'companies': '/api/admin/companies',
    'agent_scrapes': '/api/agents/scrapes',
    'agent_templates': '/api/agents/templates',
    'agent_dashboard': '/api/agents/dashboard',
    'feedback': '/api/admin/feedback',
    'settings_public': '/api/settings/public',
    'subscriptions_plans': '/api/subscriptions/plans',
    'skills': '/api/skills',
}

results = {}
for name, path in ENDPOINTS.items():
    status, payload = call('GET', path, token=token, timeout=180)
    results[name] = {'status': status, 'payload': payload}
    with open(f'{OUT}/{name}.json', 'w') as handle:
        json.dump({'status': status, 'payload': payload}, handle, indent=1)
    size = len(json.dumps(payload))
    print(f'{name:20s} HTTP {status}  {size:>8} bytes')
    time.sleep(0.4)

dataset = json.load(open('/home/z/my-project/scripts/candidate-dataset.json'))
dataset_emails = {c['email'].lower(): c for c in dataset['candidates']}

users = results['users']['payload'].get('users', [])
print('\n=== USERS:', len(users), '===')
print('keys:', sorted(users[0].keys()) if users else None)


def category(user):
    email = (user.get('email') or '').lower()
    if email in dataset_emails:
        return 'A_synthetic_candidate_dataset'
    if email.startswith('careers@'):
        return 'B_careers_sync_employer_account'
    if email.endswith('@example.com'):
        return 'C_example_com_demo_seeker'
    if email.endswith('@3boxesjobs.com'):
        return 'D_3boxesjobs_staff_and_tests'
    return 'E_other'


buckets = collections.defaultdict(list)
for user in users:
    buckets[category(user)].append(user)

for key in sorted(buckets):
    group = buckets[key]
    roles = collections.Counter(u.get('role') for u in group)
    active = collections.Counter(bool(u.get('isActive')) for u in group)
    dates = sorted(u.get('createdAt', '')[:10] for u in group if u.get('createdAt'))
    print(f'\n--- {key}: {len(group)} | roles {dict(roles)} | active {dict(active)} | created {dates[0] if dates else "?"} .. {dates[-1] if dates else "?"}')
    if key in ('D_3boxesjobs_staff_and_tests', 'E_other', 'C_example_com_demo_seeker'):
        for user in group:
            profiles = [p for p in ('jobSeekerProfile', 'corporateProfile', 'recruiterProfile') if user.get(p)]
            print('   ', user.get('role'), '|', user.get('name'), '|', user.get('email'), '| active', user.get('isActive'),
                  '| created', (user.get('createdAt') or '')[:10], '| lastLogin', (user.get('lastLoginAt') or 'never')[:10],
                  '| profiles', profiles, '| mustChangePwd', user.get('mustChangePassword'))
    else:
        for user in group[:4]:
            print('   ', user.get('role'), '|', user.get('name'), '|', user.get('email'), '| created', (user.get('createdAt') or '')[:10])

candidates = results['candidates']['payload'].get('candidates', [])
in_dataset = sum(1 for c in candidates if (c.get('email') or '').lower() in dataset_emails)
print('\n=== CANDIDATES:', len(candidates), '| from synthetic dataset:', in_dataset, '| other:', len(candidates) - in_dataset)
for candidate in candidates:
    if (candidate.get('email') or '').lower() not in dataset_emails:
        print('    other candidate:', candidate.get('name'), candidate.get('email'), (candidate.get('createdAt') or '')[:10])

jobs = results['jobs']['payload'].get('jobs', [])
print('\n=== JOBS:', results['jobs']['payload'].get('total'), 'returned', len(jobs))
if jobs:
    print('keys:', sorted(jobs[0].keys()))
    by_company = collections.Counter((j.get('corporate') or {}).get('companyName') for j in jobs)
    print('distinct companies:', len(by_company))
    print('top companies:', by_company.most_common(8))
    print('status:', dict(collections.Counter(j.get('status') for j in jobs)))
    print('jobType:', dict(collections.Counter(j.get('jobType') for j in jobs)))
    posted = sorted((j.get('postedDate') or '')[:10] for j in jobs if j.get('postedDate'))
    print('postedDate range:', posted[0] if posted else None, '..', posted[-1] if posted else None)
    print('with applyUrl:', sum(1 for j in jobs if j.get('applyUrl')), '| with contactEmail:', sum(1 for j in jobs if j.get('contactEmail')),
          '| openings values:', dict(collections.Counter(j.get('openings') for j in jobs)))
    live_companies = {c['name'] for c in json.load(open('/home/z/my-project/scripts/live-data-dataset.json'))['companies']}
    not_in_dataset = [name for name in by_company if name not in live_companies]
    print('companies with jobs but NOT in live dataset:', not_in_dataset)

apps = results['applications']['payload'].get('applications', [])
print('\n=== APPLICATIONS:', len(apps))
if apps:
    print('status:', dict(collections.Counter(a.get('status') for a in apps)))
    for app in apps[:10]:
        print('   ', (app.get('user') or {}).get('email'), '->', (app.get('job') or {}).get('title'), '@', ((app.get('job') or {}).get('corporate') or {}).get('companyName'), app.get('status'), (app.get('appliedDate') or '')[:10])

print('\n=== TRAINING (what /api/training returns):', json.dumps(results['training']['payload'])[:400])
print('\n=== DATA-REFRESH:', json.dumps(results['data_refresh']['payload']))
print('\n=== ADMIN ANALYTICS keys:', list((results['admin_analytics']['payload'] or {}).keys())[:20])
print(json.dumps(results['admin_analytics']['payload'])[:900])
print('\n=== COMPANIES:', len(results['companies']['payload'].get('companies', results['companies']['payload'] if isinstance(results['companies']['payload'], list) else [])),
      '| keys', list(results['companies']['payload'].keys())[:12] if isinstance(results['companies']['payload'], dict) else 'list')
print('\n=== AGENT SCRAPES:', json.dumps(results['agent_scrapes']['payload'])[:300])
print('\n=== AGENT DASHBOARD:', json.dumps(results['agent_dashboard']['payload'])[:500])
print('\n=== SETTINGS PUBLIC:', json.dumps(results['settings_public']['payload'])[:700])
print('\n=== FEEDBACK:', json.dumps(results['feedback']['payload'])[:400])
