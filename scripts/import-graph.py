#!/usr/bin/env python3
"""Import graph for src/ (who imports which component/lib, and which files are unreferenced)."""
import os
import re
import sys

ROOT = '/home/z/my-project/src'
IMPORT_RE = re.compile(r"""(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]""")
DYN_RE = re.compile(r"""import\(\s*['"]([^'"]+)['"]\s*\)""")

files = []
for base, _, names in os.walk(ROOT):
    for name in names:
        if name.endswith(('.ts', '.tsx')):
            files.append(os.path.join(base, name))
files.sort()


def resolve(spec, importer):
    if spec.startswith('@/'):
        target = os.path.join(ROOT, spec[2:])
    elif spec.startswith('.'):
        target = os.path.normpath(os.path.join(os.path.dirname(importer), spec))
    else:
        return None  # package
    if os.path.isfile(target):
        return target
    for ext in ('.ts', '.tsx', '/index.ts', '/index.tsx'):
        if os.path.isfile(target + ext):
            return target + ext
    return None


graph = {f: set() for f in files}
for f in files:
    try:
        text = open(f).read()
    except Exception as error:
        print('cannot read', f, error, file=sys.stderr)
        continue
    for spec in IMPORT_RE.findall(text) + DYN_RE.findall(text):
        target = resolve(spec, f)
        if target:
            graph[f].add(target)

imported_by = {}
for f, deps in graph.items():
    for dep in deps:
        imported_by.setdefault(dep, set()).add(f)

what = sys.argv[1] if len(sys.argv) > 1 else 'components'
if what == 'components':
    for f in files:
        if '/components/' in f and '/ui/' not in f:
            users = sorted(os.path.relpath(u, ROOT) for u in imported_by.get(f, ()))
            lines = sum(1 for _ in open(f))
            print(f'{os.path.relpath(f, ROOT):55s} {lines:5d} lines  <- {", ".join(users) if users else "UNREFERENCED"}')
elif what == 'unreferenced':
    for f in files:
        if not imported_by.get(f):
            print(os.path.relpath(f, ROOT), sum(1 for _ in open(f)), 'lines')
elif what == 'api':
    for f in files:
        if '/api/' in f:
            deps = sorted(os.path.relpath(d, ROOT) for d in graph[f] if '/lib/' in d)
            print(f'{os.path.relpath(f, ROOT):62s} -> {", ".join(os.path.basename(d) for d in deps)}')
elif what == 'uses':
    target = sys.argv[2]
    for f in files:
        if any(target in d for d in graph[f]):
            print(os.path.relpath(f, ROOT))
