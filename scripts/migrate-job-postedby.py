#!/usr/bin/env python3
"""Add Job.postedById to the production database and backfill it.

Order matters: converted jobs get their recruiter from the SourcedLead link,
then any remaining job falls back to the company's own corporate user.
Secrets stay in memory; only counts are printed.

Usage: VERCEL_TOKEN=... python3 scripts/migrate-job-postedby.py
"""
import json
import os
import sys
import urllib.request

PROJECT = '3boxesjobs-production'
TEAM_SLUG = 'pmkshars-projects'
TOKEN = os.environ.get('VERCEL_TOKEN', '')
if not TOKEN:
    sys.exit('VERCEL_TOKEN env var required')


def api(url):
    req = urllib.request.Request(url, headers={'Authorization': 'Bearer ' + TOKEN})
    return json.load(urllib.request.urlopen(req, timeout=60))


envs = api(f'https://api.vercel.com/v9/projects/{PROJECT}/env?limit=100&teamId={TEAM_SLUG}').get('envs', [])
env_id = next(e['id'] for e in envs if e['key'] == 'DATABASE_URL_UNPOOLED')
url = api(f'https://api.vercel.com/v9/projects/{PROJECT}/env/{env_id}?reveal=true&teamId={TEAM_SLUG}').get('value')
if not url:
    sys.exit('DATABASE_URL_UNPOOLED could not be revealed')

import psycopg

with psycopg.connect(url, connect_timeout=30) as conn:
    cur = conn.execute('ALTER TABLE "Job" ADD COLUMN IF NOT EXISTS "postedById" TEXT')
    print('column postedById ensured')

    # FK constraint, created once (Postgres has no ADD CONSTRAINT IF NOT EXISTS).
    cur = conn.execute("""
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Job_postedById_fkey') THEN
                ALTER TABLE "Job" ADD CONSTRAINT "Job_postedById_fkey"
                    FOREIGN KEY ("postedById") REFERENCES "User"(id) ON DELETE SET NULL;
            END IF;
        END $$;
    """)
    print('FK constraint ensured')

    cur = conn.execute("""
        UPDATE "Job"
        SET "postedById" = sl."recruiterUserId"
        FROM "SourcedLead" sl
        WHERE sl."jobId" = "Job".id
          AND sl.status = 'converted'
          AND sl."recruiterUserId" IS NOT NULL
          AND "Job"."postedById" IS NULL
    """)
    print(f'backfilled from SourcedLead (recruiter as poster): {cur.rowcount} jobs')

    cur = conn.execute("""
        UPDATE "Job"
        SET "postedById" = cp."userId"
        FROM "CorporateProfile" cp
        WHERE cp.id = "Job"."corporateId"
          AND "Job"."postedById" IS NULL
    """)
    print(f'backfilled remaining jobs (corporate as poster): {cur.rowcount} jobs')

    total, with_poster = conn.execute(
        'SELECT COUNT(*), COUNT("postedById") FROM "Job"').fetchone()
    print(f'total jobs: {total}, with a poster: {with_poster}')
    conn.commit()
    print('committed')
