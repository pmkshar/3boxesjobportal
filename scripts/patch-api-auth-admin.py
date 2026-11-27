#!/usr/bin/env python3
"""Point the admin application's components at `apiFetch`, so the signed-in administrator's
bearer token travels with requests to admin-only APIs.

Usage: python3 scripts/patch-api-auth-admin.py
"""
import pathlib
import re

ROOT = pathlib.Path('/home/z/my-project/src/components/portal')
FILES = [
    'AdminDashboard.tsx',
    'InviteView.tsx',
    'AdManagerView.tsx',
    'AdminReportsView.tsx',
    'CompanyVerificationView.tsx',
    'InterviewScheduler.tsx',
]
PATTERN = re.compile(
    r"""await fetch\((['"`])/api/(admin/[a-z-]+|users|data-refresh|seed-production|notifications/[a-z-]+)\b"""
)
IMPORT = "import { apiFetch } from '@/lib/api-client'\n"

total = 0
for name in FILES:
    path = ROOT / name
    src = path.read_text()
    if 'lib/api-client' not in src:
        first_import = re.search(r'^import ', src, flags=re.M)
        if not first_import:
            raise SystemExit(f'{name}: no import line found')
        src = src[:first_import.start()] + IMPORT + src[first_import.start():]
    src, count = PATTERN.subn(r'await apiFetch(\1/api/\2', src)
    path.write_text(src)
    total += count
    print(f'{name}: {count} call(s) updated')

print(f'OK: {total} calls now send the bearer token')
