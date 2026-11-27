"""Read-only: what GitHub records about CI/CD for given commits (statuses, check runs, deployments, webhooks).

The token is taken from the git remote URL of this repository and is never printed or written.
Usage: python3 scripts/github-deploy-status.py <sha> [<sha> ...]
"""
import json
import re
import subprocess
import sys
import urllib.error
import urllib.request

try:
    REMOTE = subprocess.check_output(['git', 'remote', 'get-url', 'origin'], stderr=subprocess.DEVNULL).decode().strip()
except Exception:
    REMOTE = ''

match = re.match(r'https://([^@]+)@github\.com/([^/]+/([^/?#]+))', REMOTE)
if not match:
    print('origin is not an https GitHub remote with credentials: nothing queried')
    sys.exit(0)
TOKEN = match.group(1).split(':', 1)[-1]
REPO = re.sub(r'\.git$', '', match.group(2))


def get(path):
    request = urllib.request.Request('https://api.github.com' + path, headers={
        'Authorization': 'Bearer ' + TOKEN, 'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'deploy-status'})
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        body = error.read().decode()
        try:
            body = json.loads(body).get('message', body)
        except Exception:
            pass
        return {'_error': error.code, '_body': str(body)[:200]}
    except Exception as error:
        return {'_error': 'request failed', '_body': str(error)[:200]}


def short(value):
    return re.sub(r'^https?://', '', str(value))[:120]


hooks = get(f'/repos/{REPO}/hooks')
if hooks.get('_error'):
    print(f"webhooks on the repository: not readable with this token ({hooks['_error']}: {hooks['_body']})")
else:
    print(f'webhooks on the repository: {len(hooks)}')
    for hook in hooks:
        config = hook.get('config') or {}
        print(f"  - id={hook.get('id')} active={hook.get('active')} events={','.join(hook.get('events') or [])[:80]} "
              f"url={short(config.get('url'))}")

for sha in sys.argv[1:]:
    print(f'--- {sha[:7]} ---')
    status = get(f'/repos/{REPO}/commits/{sha}/status')
    if status.get('_error'):
        print('  commit status:', status)
    else:
        print(f"  combined status: {status.get('state')} ({status.get('total_count')} statuses)")
        for item in status.get('statuses', []):
            print(f"    - {item.get('context')} | {item.get('state')} | {str(item.get('description'))[:120]} | "
                  f"{short(item.get('target_url'))} | {item.get('updated_at')}")
    runs = get(f'/repos/{REPO}/commits/{sha}/check-runs')
    if runs.get('_error'):
        print('  check runs:', runs)
    else:
        print(f"  check runs: {runs.get('total_count')}")
        for run in runs.get('check_runs', []):
            output = run.get('output') or {}
            print(f"    - {run.get('name')} | {run.get('status')}/{run.get('conclusion')} | "
                  f"{str(output.get('title'))[:100]} | {str(output.get('summary'))[:200]!r} | {short(run.get('details_url'))}")
    deployments = get(f'/repos/{REPO}/deployments?sha={sha}&per_page=10')
    if deployments.get('_error'):
        print('  deployments:', deployments)
    else:
        print(f'  deployments: {len(deployments)}')
        for deployment in deployments:
            states = get(f"/repos/{REPO}/deployments/{deployment.get('id')}/statuses")
            last = (states.get('statuses') or [{}])[0] if isinstance(states, dict) and not states.get('_error') else {}
            print(f"    - env={deployment.get('environment')} creator={(deployment.get('creator') or {}).get('login')} "
                  f"created={deployment.get('created_at')} state={last.get('state')} "
                  f"url={short(last.get('environment_url'))} desc={str(last.get('description'))[:100]}")
