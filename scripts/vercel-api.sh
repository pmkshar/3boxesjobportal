#!/usr/bin/env bash
# Usage: VERCEL_TOKEN=... scripts/vercel-api.sh <method> <path> [json-body-file]
# Thin wrapper around the Vercel REST API. The token is read from the
# VERCEL_TOKEN environment variable and is never written to disk or echoed.
set -euo pipefail

METHOD="${1:?method required}"
PATH_Q="${2:?path required}"
BODY_FILE="${3:-}"

AUTH="Authorization: Bearer ${VERCEL_TOKEN:?VERCEL_TOKEN env var required}"

# Resolve team scope (the deployments live under the "pmkshars-projects" scope).
TEAM_SLUG="${VERCEL_TEAM_SLUG:-pmkshars-projects}"
TEAM_JSON="$(curl -s --max-time 30 -H "$AUTH" "https://api.vercel.com/v2/teams")"
TEAM_ID="$(printf '%s' "$TEAM_JSON" | python3 -c "
import json,sys
try:
    d=json.load(sys.stdin)
    for t in d.get('teams',[]):
        if t.get('slug')=='$TEAM_SLUG': print(t.get('id')); break
except Exception: pass
")"
if [ -n "$TEAM_ID" ]; then
  SEP='&'; case "$PATH_Q" in *\?*) ;; *) SEP='?';; esac
  PATH_Q="${PATH_Q}${SEP}teamId=${TEAM_ID}"
fi

if [ -n "$BODY_FILE" ]; then
  curl -s --max-time 120 -X "$METHOD" -H "$AUTH" -H "Content-Type: application/json" --data-binary "@${BODY_FILE}" "https://api.vercel.com${PATH_Q}"
else
  curl -s --max-time 120 -X "$METHOD" -H "$AUTH" "https://api.vercel.com${PATH_Q}"
fi
