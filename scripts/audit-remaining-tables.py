#!/usr/bin/env python3
"""Read-only audit of remaining production tables that may hold seeded/scraped rows.

Logs in as superadmin (password from ADMIN_PASSWORD, never printed) and only
issues GET calls. Prints a compact summary of row counts + samples so we can
decide what is dummy/scraped vs live before building any deletion endpoint.
"""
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
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body is not None else None,
                                 headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        try:
            payload = json.load(error)
        except Exception:
            payload = {'raw': error.read()[:200].decode('utf-8', 'replace')}
        return error.code, payload


for attempt in range(4):
    status, payload = call('POST', '/api/auth/login', {
        'email': 'superadmin@3boxesjobs.com',
        'password': os.environ.get('ADMIN_PASSWORD', 'demo123'),
    })
    if status == 200 and payload.get('token'):
        token = payload['token']
        print('login OK')
        break
    print(f'login {attempt + 1}: HTTP {status}', file=sys.stderr)
    time.sleep(10)
else:
    raise SystemExit('could not log in')

results = {}

# Ads (admin listing)
s, ads = call('GET', '/api/admin/ads', token=token)
results['ads'] = {'status': s, 'payload': ads}

# Admin analytics — look at the events series and tracking
s, analytics = call('GET', '/api/admin/analytics?range=90', token=token)
results['admin_analytics'] = {'status': s, 'payload': analytics}

# Notifications for the logged-in admin
s, notif = call('GET', '/api/notifications', token=token)
results['notifications'] = {'status': s, 'payload': notif}

# Agent dashboard (emails + daily stats live there)
s, dash = call('GET', '/api/agents/dashboard', token=token)
results['agent_dashboard'] = {'status': s, 'payload': dash}

# Subscriptions plans (config or dummy?)
s, plans = call('GET', '/api/subscriptions/plans')
results['subscription_plans'] = {'status': s, 'payload': plans}

# Current subscription of admin
s, subs = call('GET', '/api/subscriptions/current', token=token)
results['subscription_current'] = {'status': s, 'payload': subs}

# Jobs: distinct companies + date range (to confirm all are scraped)
s, jobs = call('GET', '/api/jobs?limit=100&page=1')
results['jobs_p1'] = {'status': s, 'payload': jobs}

with open(f'{OUT}/audit-remaining.json', 'w') as f:
    json.dump(results, f, indent=2, default=str)

# ── Compact summary ────────────────────────────────────────────────────
ads_p = results['ads']['payload']
ads_list = ads_p.get('ads') or ads_p.get('advertisements') or []
print(f"ADS: {len(ads_list)}")
for a in ads_list[:5]:
    print(f"  - {a.get('id', '')[:14]} {str(a.get('title', ''))[:40]} active={a.get('isActive')}")

an = results['admin_analytics']['payload']
events = an.get('events', [])
print(f"ANALYTICS EVENTS: {len(events)}")
for e in events[:6]:
    print(f"  - {e.get('date', e.get('createdAt', ''))} {str(e.get('type', e.get('eventType', '')))[:24]} {str(e.get('label', ''))[:30]}")
print("TRACKING:", json.dumps(an.get('tracking', {}))[:300])

n = results['notifications']['payload']
n_list = n.get('notifications') or []
print(f"NOTIFICATIONS (admin's own): {len(n_list)}")
for x in n_list[:5]:
    print(f"  - {str(x.get('title', ''))[:40]}")

d = results['agent_dashboard']['payload']
feed = d.get('activityFeed') or []
print(f"AGENT ACTIVITY FEED: {len(feed)}")
for x in feed[:4]:
    print(f"  - {x.get('type', '')} {x.get('status', '')} {str(x.get('target', x.get('targetEmail', '')))[:30]}")
print("AGENT OVERALL:", json.dumps(d.get('overallTotals', {})))

plans_list = plans.get('data') or []
print(f"SUBSCRIPTION PLANS: {len(plans_list)} -> {[p.get('name') for p in plans_list]}")

j = jobs.get('jobs', [])
print(f"JOBS p1: {len(j)} of total {jobs.get('total')}")
from collections import Counter
cos = Counter((x.get('corporate') or {}).get('companyName', '?') for x in j)
print("  companies on p1:", dict(list(cos.items())[:6]))
dates = [x.get('postedDate', '')[:10] for x in j if x.get('postedDate')]
print("  postedDate range:", min(dates) if dates else '-', '..', max(dates) if dates else '-')
