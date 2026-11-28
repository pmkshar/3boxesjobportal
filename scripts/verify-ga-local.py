#!/usr/bin/env python3
"""Local end-to-end check of the Google Analytics pipeline.

Saves syntactically valid TEST IDs (G-TESTTEST01 / GTM-TESTTEST01 — obviously fake,
used only on the local dev server), then verifies:
  1. /api/settings/public exposes them to the browser,
  2. /api/admin/analytics reports tracking.measurementId = true (banner clears).
With --tag-only: removes the Google tag ID, so the site must fall back to the Measurement ID.
Run with --clean at the end to remove the test IDs from the local database.
"""
import json
import os
import sys
import urllib.request

BASE = 'http://localhost:3000'
TEST_ID = 'G-TESTTEST01'
TEST_TAG_ID = 'GTM-TESTTEST01'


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

if '--clean' in sys.argv:
    result = call('PUT', '/api/admin/settings', {'settings': {'gaMeasurementId': '', 'gaGoogleTagId': ''}, 'clearKeys': ['gaMeasurementId', 'gaGoogleTagId']}, token)
    print('cleaned ->', json.dumps({k: result['settings'].get(k) for k in ('gaMeasurementId', 'gaGoogleTagId')}))
    sys.exit(0)

if '--tag-only' in sys.argv:
    # Remove the Google tag ID: the site must fall back to the Measurement ID.
    call('PUT', '/api/admin/settings', {'settings': {'gaGoogleTagId': ''}, 'clearKeys': ['gaGoogleTagId']}, token)
else:
    call('PUT', '/api/admin/settings', {'settings': {'gaMeasurementId': TEST_ID, 'gaGoogleTagId': TEST_TAG_ID}}, token)

public = call('GET', '/api/settings/public')
print('public API gaMeasurementId:', json.dumps(public.get('gaMeasurementId')))
print('public API gaGoogleTagId:', json.dumps(public.get('gaGoogleTagId')))
analytics = call('GET', '/api/admin/analytics?range=7', token=token)
print('analytics banner flag:', json.dumps(analytics.get('tracking')))
