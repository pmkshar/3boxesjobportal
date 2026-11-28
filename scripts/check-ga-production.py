#!/usr/bin/env python3
"""Reports the Google-Analytics-related production settings (no secrets are returned by the API)."""
import json
import os
import urllib.request

BASE = 'https://3boxesjobs.com'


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
    with urllib.request.urlopen(req, timeout=60) as response:
        return json.load(response)


login = call('POST', '/api/auth/login', {'email': 'superadmin@3boxesjobs.com', 'password': os.environ.get('ADMIN_PASSWORD', 'demo123')})
token = login['token']

settings = call('GET', '/api/admin/settings', token=token)['settings']
for key in ['gaMeasurementId', 'gaPropertyId', 'gaServiceAccountJson', 'gaServiceAccountJsonSet', 'gaServiceAccountJsonSource', 'googleSiteVerification']:
    print(f'{key}: {json.dumps(settings.get(key))}')

analytics = call('GET', '/api/admin/analytics?range=7&google=1', token=token)
print('tracking:', json.dumps(analytics.get('tracking')))
print('google:', json.dumps(analytics.get('google')))
