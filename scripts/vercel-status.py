"""Read-only Vercel deployment status for the linked project.

The access token is read from the VERCEL_TOKEN environment variable and is never printed or written.
Usage: python3 scripts/vercel-status.py        (run from the repository root)
"""
import datetime
import json
import os
import sys
import urllib.error
import urllib.request

TOKEN = os.environ.get('VERCEL_TOKEN', '')
if not TOKEN:
    print('VERCEL_TOKEN is not set in this shell: the Vercel deployment state cannot be read')
    sys.exit(0)


def get(path):
    req = urllib.request.Request('https://api.vercel.com' + path, headers={'Authorization': 'Bearer ' + TOKEN})
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            return json.loads(response.read().decode())
    except urllib.error.HTTPError as error:
        return {'_error': error.code, '_body': error.read().decode()[:300]}
    except Exception as error:  # network failure
        return {'_error': 'request failed', '_body': str(error)[:200]}


def when(milliseconds):
    try:
        return datetime.datetime.fromtimestamp(milliseconds / 1000, datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC')
    except Exception:
        return str(milliseconds)


def show_deployments(deployments, indent='  '):
    for item in deployments or []:
        meta = item.get('meta') or {}
        flags = {k: v for k, v in item.items() if ('error' in k.lower() or 'status' in k.lower()) and v}
        print(f"{indent}- {item.get('state') or item.get('readyState')} target={item.get('target')} "
              f"commit={str(meta.get('githubCommitSha', ''))[:7]} ref={meta.get('githubCommitRef')} "
              f"author={meta.get('githubCommitAuthorLogin') or meta.get('githubCommitAuthorName')} "
              f"created={when(item.get('created'))} ready={when(item.get('ready') or 0) if item.get('ready') else '-'}")
        print(f"{indent}    message: {str(meta.get('githubCommitMessage', ''))[:110]!r}")
        print(f"{indent}    url: {item.get('url')} | flags: {json.dumps(flags)[:300]}")


project_id = ''
org = ''
try:
    linked = json.load(open('.vercel/project.json'))
    project_id = linked.get('projectId', '')
    org = linked.get('orgId', '')
except Exception:
    pass
team = ('&teamId=' + org) if org.startswith('team_') else ''

if project_id:
    project = get(f'/v9/projects/{project_id}?limit=6' + team.replace('&', '?', 1) if team else f'/v9/projects/{project_id}?limit=6')
else:
    project = None

if project is None or project.get('_error'):
    if project is not None:
        print('project lookup failed:', project)
    listing = get('/v9/projects?limit=100' + (team.replace('&', '?', 1) if team else ''))
    if listing.get('_error'):
        print('project list failed:', listing)
        sys.exit(0)
    for row in listing.get('projects', []):
        link = row.get('link') or {}
        print(f"project {row.get('name')} id={row.get('id')} link={link.get('type')}:{link.get('org')}/{link.get('repo')} "
              f"root={row.get('rootDirectory') or '/'}")
    sys.exit(0)

link = project.get('link') or {}
print(f"project {project.get('name')} id={project.get('id')} framework={project.get('framework')} "
      f"root={project.get('rootDirectory') or '/'}")
print(f"git link: {link.get('type')} {link.get('org')}/{link.get('repo')} "
      f"productionBranch={project.get('gitProductionDeployments') if 'gitProductionDeployments' in project else ''} "
      f"linkFlags={ {k: v for k, v in link.items() if 'error' in k.lower() and v} }")

deployments = get(f'/v6/deployments?projectId={project_id}&limit=8' + team)
if deployments.get('_error'):
    print('deployment list failed:', deployments)
else:
    show_deployments(deployments.get('deployments'))
