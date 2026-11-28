#!/usr/bin/env python3
"""Local end-to-end verification of welcome emails + software feedback.

1. Points local SMTP at the catcher (127.0.0.1:2525)
2. Creates users via POST /api/users (admin) and POST /api/auth/register (self)
3. Checks the welcome emails landed in /tmp/mailcatcher
4. Exercises the feedback API: status -> answer (No + comment) -> admin listing
"""
import json
import os
import sys
import time
import urllib.request

BASE = 'http://localhost:3000'
MAIL_DIR = '/tmp/mailcatcher'


def call(method, path, body=None, token=None):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers=headers,
        method=method,
    )
    with urllib.request.urlopen(req, timeout=90) as response:
        return json.load(response)


login = call('POST', '/api/auth/login', {'email': 'superadmin@3boxesjobs.com', 'password': os.environ.get('ADMIN_PASSWORD', 'demo123')})
token = login['token']

# 1. Local SMTP -> catcher
call('PUT', '/api/admin/settings', {'settings': {
    'smtpHost': '127.0.0.1', 'smtpPort': '2525', 'smtpUser': '', 'smtpPassword': '',
    'smtpFromName': '3 Boxes Jobs', 'smtpFromEmail': 'noreply@3boxesjobs.com',
}}, token)
print('SMTP settings -> local catcher OK')

# 2. Admin-created users (each must trigger a welcome email with the temp password)
stamp = str(int(time.time()))
created = {}
for role, name in [('JOB_SEEKER', 'Ananya Sharma'), ('CORPORATE', 'Ravi Kapoor')]:
    result = call('POST', '/api/users', {
        'name': name, 'email': f'{role.lower()}-{stamp}@example.com', 'role': role,
        'companyName': 'Kapoor Industries' if role == 'CORPORATE' else None,
    }, token)
    created[role] = result
    print(f'POST /api/users ({role}) -> {result.get("user", {}).get("email")} tempPwd={bool(result.get("tempPassword"))} '
          f'welcomeEmail={result.get("welcomeEmail")}')

# 3. Self-registration (own password, welcome email without credentials box)
register_password = 'Welcome@2026strong'
registered = call('POST', '/api/auth/register', {
    'name': 'Priya Menon', 'email': f'recruiter-{stamp}@example.com',
    'password': register_password, 'role': 'RECRUITER',
})
print('register ->', json.dumps({k: registered.get(k) for k in ('user', 'error')}))

# 4. Welcome emails in the catcher
time.sleep(3)
emails = sorted(os.listdir(MAIL_DIR)) if os.path.isdir(MAIL_DIR) else []
print('captured emails:', emails)
for name in emails:
    with open(os.path.join(MAIL_DIR, name), encoding='utf-8') as f:
        content = f.read()
    to = content.splitlines()[1]
    has_card = '/images/welcome-card.jpg' in content
    has_pwd = 'Temporary Password' in content
    print(f'  {name}: to={to} card={has_card} tempPwdBox={has_pwd}')

# 5. Feedback API: the self-registered user answers "No" with a comment
login2 = call('POST', '/api/auth/login', {'email': registered['user']['email'], 'password': register_password})
user_token = login2['token']
status = call('GET', '/api/feedback?cb=1', token=user_token)
print('feedback status before ->', json.dumps(status))
saved = call('POST', '/api/feedback', {'liked': False, 'comment': 'The job search filters are hard to find on mobile.'}, user_token)
print('feedback saved ->', json.dumps(saved))
status = call('GET', '/api/feedback?cb=2', token=user_token)
print('feedback status after ->', json.dumps(status))

# 6. Admin listing
listing = call('GET', '/api/admin/feedback?cb=1', token=token)
print('admin feedback summary ->', json.dumps(listing.get('summary')))
for row in listing.get('feedback', [])[:3]:
    user = row.get('user') or {}
    print(f"  - {user.get('name')} ({user.get('role')}): liked={row.get('liked')} comment={bool(row.get('comment'))}")

if '--keep' not in sys.argv:
    print('(users kept in the local DB for the browser test)')
