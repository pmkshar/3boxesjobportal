#!/usr/bin/env bash
# Starts the production build on port 3100 and checks that the key addresses answer as expected.
# Uses a scratch SQLite database (never the production database).
set -u
cd "$(dirname "$0")/.."
export DATABASE_URL="file:./smoke.db"
PORT=3100

npx next start -p "$PORT" > /tmp/smoke-server.log 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null' EXIT

for _ in $(seq 1 60); do
  curl -s -o /dev/null "http://localhost:$PORT/login" && break
  sleep 1
done

check() { # method path expected-status
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -X "$1" "http://localhost:$PORT$2")
  if [ "$code" = "$3" ]; then echo "ok    $code $2"; else echo "FAIL  $code $2 (expected $3)"; fi
}

check GET / 200
check GET /login 200
check GET /register 200
check GET /admin 200
check GET /admin/analytics 200
check GET /admin/email 200
check GET /admin/notifications 200
check GET /admin/unknown-section 404
check GET /candidate 200
check GET /candidate/schedule 200
check GET /candidate/jobs 200
check GET /employer 200
check GET /employer/offers 200
check GET /recruiter 200
check GET /recruiter/search 200
check GET /find-jobs 200
check GET /corporate 200
check GET /training 200
check GET /ai-features 200
check GET /sitemap.xml 200
check GET /robots.txt 200
check GET /og-image.png 200
check GET /jobs/does-not-exist 404
check GET /api/settings/public 200
check GET /api/jobs?limit=2 200
check GET /api/notifications 401
check GET /api/notifications/preferences 401
check POST /api/notifications/announce 401
check GET /api/applications 401
check GET /api/interviews 401
check GET /api/offers 401
check GET /api/users 401
check GET /api/admin/settings 401
check GET /api/admin/analytics 401
check GET /api/admin/companies 401

echo "--- robots.txt ---"
curl -s "http://localhost:$PORT/robots.txt" | head -14
echo "--- sitemap (first urls) ---"
curl -s "http://localhost:$PORT/sitemap.xml" | grep -o '<loc>[^<]*</loc>' | head -9
echo "--- server errors (if any) ---"
grep -i "error\|unhandled" /tmp/smoke-server.log | head -10
