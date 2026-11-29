#!/usr/bin/env python3
"""Production verification of the welcome-email + software-feedback release.

1. POST /api/admin/fix-schema — creates the SoftwareFeedback table (+ unique index)
2. GET  /images/welcome-card.jpg (HTTP 200 check happens in bash)
3. GET  /api/feedback as superadmin — popup will show for them (given: false)
4. POST /api/users — one test user; reports whether the welcome email really went out
"""
import json
import os
import urllib.request

BASE = 'https://3boxesjobs.com'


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
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.load(response)


login = call('POST', '/api/auth/login', {'email': 'superadmin@3boxesjobs.com', 'password': os.environ.get('ADMIN_PASSWORD', 'demo123')})
token = login['token']

fix = call('POST', '/api/admin/fix-schema', {}, token, timeout=300)
created = fix.get('tablesCreated') or []
print('fix-schema: tables created ->', json.dumps(created))
print('fix-schema: SoftwareFeedback step ->',
      json.dumps([s for s in (fix.get('steps') or []) if 'SoftwareFeedback' in str(s.get('step', ''))]))

status = call('GET', '/api/feedback?cb=1', token)
print('feedback status (superadmin):', json.dumps(status))

user = call('POST', '/api/users', {
    'name': 'Welcome Email Test', 'email': 'welcome-test@3boxesjobs.com', 'role': 'JOB_SEEKER',
}, token)
print('created test user ->', json.dumps({
    'email': user.get('user', {}).get('email'),
    'tempPassword': user.get('tempPassword'),
    'welcomeEmail': user.get('welcomeEmail'),
}))

listing = call('GET', '/api/admin/feedback?cb=1', token)
print('admin feedback summary ->', json.dumps(listing.get('summary')))
