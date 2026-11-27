#!/usr/bin/env python3
"""Point the portal components that call the applications / interviews / offers APIs at
`apiFetch`, so the signed-in user's bearer token travels with every request.

Usage: python3 scripts/patch-api-auth.py
"""
import pathlib
import re

ROOT = pathlib.Path('/home/z/my-project/src/components/portal')
FILES = [
    'JobSearchView.tsx',
    'ApplicationsView.tsx',
    'CorporateDashboard.tsx',
    'CandidateRankingView.tsx',
    'InterviewScheduler.tsx',
    'OfferManager.tsx',
]
PATTERN = re.compile(r"""await fetch\((['"`])/api/(applications|interviews|offers)\b""")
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
