#!/usr/bin/env python3
"""Offline summary of the saved production inventory (prod-inventory/*.json).

No network access: reads the JSON that scripts/inspect-production-data.py saved.
"""
import collections
import json

OUT = '/home/z/my-project/prod-inventory'


def load(name):
    try:
        with open(f'{OUT}/{name}.json') as handle:
            return json.load(handle)
    except FileNotFoundError:
        return {'status': None, 'payload': None}


names = ['users', 'candidates', 'jobs', 'applications', 'admin_analytics', 'data_refresh', 'training',
         'companies', 'agent_scrapes', 'agent_templates', 'agent_dashboard', 'feedback',
         'settings_public', 'subscriptions_plans', 'skills']
for name in names:
    doc = load(name)
    print(f'{name:20s} HTTP {doc["status"]}  {len(json.dumps(doc["payload"])):>8} bytes  type={type(doc["payload"]).__name__}'
          f'  keys={list(doc["payload"].keys())[:14] if isinstance(doc["payload"], dict) else len(doc["payload"])}')

with open('/home/z/my-project/scripts/candidate-dataset.json') as handle:
    dataset = json.load(handle)
dataset_emails = {c['email'].lower(): c for c in dataset['candidates']}

users = load('users')['payload'].get('users', [])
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

candidates = load('candidates')['payload'].get('candidates', [])
in_dataset = sum(1 for c in candidates if (c.get('email') or '').lower() in dataset_emails)
print('\n=== CANDIDATES:', len(candidates), '| from synthetic dataset:', in_dataset, '| other:', len(candidates) - in_dataset)
if candidates:
    print('keys:', sorted(candidates[0].keys()))
for candidate in candidates:
    if (candidate.get('email') or '').lower() not in dataset_emails:
        print('    other candidate:', candidate.get('name'), candidate.get('email'), (candidate.get('createdAt') or '')[:10])

jobs_doc = load('jobs')['payload']
jobs = jobs_doc.get('jobs', [])
print('\n=== JOBS: total', jobs_doc.get('total'), 'returned', len(jobs), '| keys', [k for k in jobs_doc.keys() if k != 'jobs'])
if jobs:
    print('keys:', sorted(jobs[0].keys()))
    by_company = collections.Counter((j.get('corporate') or {}).get('companyName') for j in jobs)
    print('distinct companies:', len(by_company))
    print('top companies:', by_company.most_common(8))
    print('status:', dict(collections.Counter(j.get('status') for j in jobs)))
    print('jobType:', dict(collections.Counter(j.get('jobType') for j in jobs)))
    posted = sorted((j.get('postedDate') or '')[:10] for j in jobs if j.get('postedDate'))
    print('postedDate range:', posted[0] if posted else None, '..', posted[-1] if posted else None)
    print('created range:', min((j.get('createdAt') or '')[:10] for j in jobs), '..', max((j.get('createdAt') or '')[:10] for j in jobs))
    print('with applyUrl:', sum(1 for j in jobs if j.get('applyUrl')), '| with contactEmail:', sum(1 for j in jobs if j.get('contactEmail')),
          '| openings values:', dict(collections.Counter(j.get('openings') for j in jobs)))
    print('aiMatchScore values:', dict(collections.Counter(j.get('aiMatchScore') for j in jobs)))
    with open('/home/z/my-project/scripts/live-data-dataset.json') as handle:
        live_companies = {c['name'] for c in json.load(handle)['companies']}
    not_in_dataset = [name for name in by_company if name not in live_companies]
    print('companies with jobs but NOT in live dataset:', not_in_dataset)

apps = load('applications')['payload'].get('applications', [])
print('\n=== APPLICATIONS:', len(apps))
if apps:
    print('status:', dict(collections.Counter(a.get('status') for a in apps)))
    for app in apps[:20]:
        print('   ', (app.get('user') or {}).get('email'), '->', (app.get('job') or {}).get('title'), '@', ((app.get('job') or {}).get('corporate') or {}).get('companyName'), app.get('status'), (app.get('appliedDate') or '')[:10])

print('\n=== TRAINING:', json.dumps(load('training')['payload'])[:600])
print('\n=== DATA-REFRESH:', json.dumps(load('data_refresh')['payload']))
print('\n=== ADMIN ANALYTICS:', json.dumps(load('admin_analytics')['payload'])[:1500])
print('\n=== COMPANIES:', json.dumps(load('companies')['payload'])[:600])
print('\n=== AGENT SCRAPES:', json.dumps(load('agent_scrapes')['payload'])[:600])
print('\n=== AGENT TEMPLATES:', json.dumps(load('agent_templates')['payload'])[:600])
print('\n=== AGENT DASHBOARD:', json.dumps(load('agent_dashboard')['payload'])[:1200])
print('\n=== SETTINGS PUBLIC:', json.dumps(load('settings_public')['payload']))
print('\n=== FEEDBACK:', json.dumps(load('feedback')['payload'])[:800])
print('\n=== SUBSCRIPTION PLANS:', json.dumps(load('subscriptions_plans')['payload'])[:1500])
print('\n=== SKILLS:', json.dumps(load('skills')['payload'])[:400])
