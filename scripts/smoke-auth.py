#!/usr/bin/env python3
"""Local verification of the protected APIs against the production build on port 3100.

Creates two users in the scratch SQLite database through the register API, promotes one to
SUPER_ADMIN, signs both in and calls the notification, settings and analytics endpoints.
"""

import json
import re
import sqlite3
import urllib.error
import urllib.request

BASE = 'http://localhost:3100'
ADMIN = ('smoke-admin@example.com', 'SmokePass123!')
SEEKER = ('smoke-seeker@example.com', 'SmokePass123!')
FAILS = []


def call(method, path, body=None, token=None, timeout=90):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(BASE + path, data=data, method=method)
    if data is not None:
        request.add_header('Content-Type', 'application/json')
    if token:
        request.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode('utf-8', 'replace')
    except Exception as error:  # connection refused, timeout, …
        return 0, repr(error)


def find_token(value):
    if isinstance(value, dict):
        for item in value.values():
            found = find_token(item)
            if found:
                return found
    elif isinstance(value, str) and re.fullmatch(r'[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', value):
        return value
    return None


def show(method, path, body=None, token=None, expect=200, must_contain=None):
    status, text = call(method, path, body, token)
    good = status == expect and (must_contain is None or must_contain in text)
    if not good:
        FAILS.append(f'{method} {path} -> {status} (expected {expect})')
    print(f'{"ok  " if good else "FAIL"} {status} {method} {path} (expected {expect}) :: {text[:100]!r}')
    return text


def register(email, password):
    for body in ({'name': 'Smoke Test', 'email': email, 'password': password, 'role': 'JOB_SEEKER'},
                 {'name': 'Smoke Test', 'email': email, 'password': password}):
        status, text = call('POST', '/api/auth/register', body)
        if status in (200, 201):
            return True
    print('register', email, status, text[:120])
    return False


def sign_in(email, password):
    status, text = call('POST', '/api/auth/login', {'email': email, 'password': password})
    return find_token(json.loads(text)) if status == 200 else None


register(*ADMIN)
register(*SEEKER)
try:
    connection = sqlite3.connect('prisma/smoke.db')
    cursor = connection.execute("UPDATE User SET role = 'SUPER_ADMIN' WHERE email = ?", (ADMIN[0],))
    connection.commit()
    print('promoted rows:', cursor.rowcount)
    connection.close()
except Exception as error:
    print('could not promote the admin user:', repr(error))

admin = sign_in(*ADMIN)
seeker = sign_in(*SEEKER)
print('admin token:', bool(admin), '| seeker token:', bool(seeker))
if not admin:
    FAILS.append('no admin token — protected APIs could not be checked')

if admin:
    print('--- administrator: settings ---')
    show('PUT', '/api/admin/settings', {'settings': {'smtpFromEmail': 'noreply@3boxeshrms.com', 'smtpFromName': '3 Boxes Jobs'}}, token=admin)
    show('GET', '/api/admin/settings', token=admin, must_contain='noreply@3boxeshrms.com')
    show('PUT', '/api/admin/settings', {'settings': {'smtpFromEmail': 'not-an-email'}}, token=admin, expect=400)
    show('POST', '/api/admin/settings?action=test-email', {'to': ADMIN[0]}, token=admin, must_contain='"sent":false')

    print('--- administrator: analytics ---')
    text = show('GET', '/api/admin/analytics?range=30', token=admin, must_contain='"totals"')
    try:
        print('   totals:', json.loads(text).get('totals'))
    except ValueError:
        pass
    show('GET', '/api/admin/analytics?range=7&google=1', token=admin, must_contain='not_configured')
    show('GET', '/api/admin/analytics?range=5', token=admin, must_contain='"range":30')

    print('--- administrator: lists ---')
    show('GET', '/api/applications', token=admin)
    show('GET', '/api/interviews', token=admin)
    show('GET', '/api/offers', token=admin)
    show('GET', '/api/users', token=admin)
    show('GET', '/api/admin/companies', token=admin)

    print('--- announcements and alerts ---')
    show('POST', '/api/notifications/announce',
         {'title': 'Smoke test announcement', 'message': 'Checking the notification centre.', 'audience': 'all', 'type': 'info', 'link': '/find-jobs'},
         token=admin, must_contain='"success":true')
    show('POST', '/api/notifications/announce', {'title': 'Bad link', 'message': 'x', 'link': 'https://evil.example'}, token=admin, expect=400)
    show('GET', '/api/notifications', token=admin, must_contain='Smoke test announcement')
    show('PUT', '/api/notifications', {'all': True}, token=admin, must_contain='"success":true')
    show('GET', '/api/notifications?unreadOnly=true', token=admin, must_contain='"unreadCount":0')
    show('PUT', '/api/notifications', {'id': 'missing'}, token=admin, expect=404)

if seeker:
    print('--- job seeker ---')
    show('GET', '/api/notifications', token=seeker, must_contain='Smoke test announcement')
    show('GET', '/api/notifications/preferences', token=seeker, must_contain='"emailNotifications":true')
    show('PUT', '/api/notifications/preferences', {'preferences': {'weeklyDigest': False}}, token=seeker, must_contain='"weeklyDigest":false')
    show('PUT', '/api/notifications/preferences', {'preferences': {'nope': True}}, token=seeker, expect=400)
    show('GET', '/api/interviews', token=seeker, must_contain='"interviews"')
    show('GET', '/api/offers', token=seeker, must_contain='"offers"')
    show('GET', '/api/applications', token=seeker)
    show('GET', '/api/admin/analytics', token=seeker, expect=403)
    show('GET', '/api/admin/settings', token=seeker, expect=403)
    show('POST', '/api/notifications/announce', {'title': 'Not allowed', 'message': 'x'}, token=seeker, expect=403)

print('--- result ---')
print('ALL CHECKS PASSED' if not FAILS else 'FAILED CHECKS: ' + ' | '.join(FAILS))
