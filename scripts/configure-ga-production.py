#!/usr/bin/env python3
"""Saves the Google Analytics settings on production.

Usage:
  python3 scripts/configure-ga-production.py                    # save the real IDs
  python3 scripts/configure-ga-production.py --verify           # read back (no changes)

The Measurement ID goes into the existing field; the Google tag / GTM ID is
saved once code support for it is deployed (this script adds it to the patch
only when the server accepts the key — older deployments ignore unknown keys).
"""
import json
import os
import sys
import urllib.request

BASE = 'https://3boxesjobs.com'
MEASUREMENT_ID = 'G-EJ9XJS1EX3'
GOOGLE_TAG_ID = 'GTM-KHBVZKJH'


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

if '--verify' in sys.argv:
    settings = call('GET', '/api/admin/settings', token=token)['settings']
    analytics = call('GET', '/api/admin/analytics?range=7&google=1', token=token)
    for key in ['gaMeasurementId', 'gaGoogleTagId', 'gaPropertyId', 'gaServiceAccountJsonSet']:
        print(f'{key}: {json.dumps(settings.get(key))}')
    print('tracking:', json.dumps(analytics.get('tracking')))
    print('google:', json.dumps(analytics.get('google')))
    sys.exit(0)

patch = {'gaMeasurementId': MEASUREMENT_ID}
if '--with-tag' in sys.argv:
    patch['gaGoogleTagId'] = GOOGLE_TAG_ID
result = call('PUT', '/api/admin/settings', {'settings': patch}, token)
print('saved gaMeasurementId ->', json.dumps(result['settings'].get('gaMeasurementId')))
if '--with-tag' in sys.argv:
    print('saved gaGoogleTagId ->', json.dumps(result.get('settings', {}).get('gaGoogleTagId', '(key not yet deployed — ignored)')))
print('tracking now ->', json.dumps(result.get('email', {})))
analytics = call('GET', '/api/admin/analytics?range=7', token=token)
print('analytics banner flag ->', json.dumps(analytics.get('tracking')))
