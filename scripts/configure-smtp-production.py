#!/usr/bin/env python3
"""Configures production SMTP settings and sends a verification test email.

Logs in as the super admin on https://3boxesjobs.com, saves the SMTP settings
(md-in-59.webhostbox.net:465, verified working account) through the admin
settings API — the password is encrypted at rest in the SiteSetting table and
is passed via the SMTP_PASSWORD_VALUE env var so it never lands in the script,
the terminal or the repo. Then it triggers the built-in test email.
"""
import json
import os
import sys
import urllib.request

BASE = 'https://3boxesjobs.com'
ADMIN_EMAIL = 'superadmin@3boxesjobs.com'
ADMIN_PASSWORD = os.environ.get('ADMIN_PASSWORD', 'demo123')
SMTP_PASSWORD = os.environ.get('SMTP_PASSWORD_VALUE', '')

SETTINGS = {
    'smtpHost': 'md-in-59.webhostbox.net',
    'smtpPort': '465',  # implicit TLS — the app forces secure for 465
    'smtpUser': 'noreply@3boxesjobs.com',
    'smtpFromEmail': 'noreply@3boxesjobs.com',
    'smtpFromName': '3 Boxes Jobs',
    # empty string would mean "keep stored value", so only send it when provided
    **({'smtpPassword': SMTP_PASSWORD} if SMTP_PASSWORD else {}),
}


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


def main():
    login = call('POST', '/api/auth/login', {'email': ADMIN_EMAIL, 'password': ADMIN_PASSWORD})
    token = login.get('token')
    if not token:
        print('LOGIN FAILED:', json.dumps(login)[:200])
        sys.exit(1)
    print('login: ok')

    result = call('PUT', '/api/admin/settings', {'settings': SETTINGS}, token)
    email = result.get('email', {})
    print('saved settings ->', json.dumps(email))
    print('smtpPassword stored:', json.dumps({k: v for k, v in result.get('settings', {}).items() if 'smtpPassword' in k}))

    test = call('POST', '/api/admin/settings?action=test-email', {'to': 'noreply@3boxesjobs.com'}, token)
    # Response contains no secret material.
    print('test email ->', json.dumps(test))


if __name__ == '__main__':
    main()
