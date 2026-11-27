#!/usr/bin/env python3
"""Require a signed-in administrator on the admin-only API routes that had no auth check.

Inserts, at the top of every handler that lacks one:

    const auth = await requireAuth(<request param>, ADMIN_ROLES)
    if (auth instanceof NextResponse) return auth

Usage: python3 scripts/patch-admin-api-auth.py
"""
import pathlib
import re

API = pathlib.Path('/home/z/my-project/src/app/api')

# route file -> role constant passed to requireAuth (None = any signed-in user)
TARGETS = {
    'admin/ads/route.ts': 'ADMIN_ROLES',
    'admin/ads/[id]/route.ts': 'ADMIN_ROLES',
    'admin/reports/route.ts': 'ADMIN_ROLES',
    'admin/invite/route.ts': 'ADMIN_ROLES',
}

HANDLER = re.compile(
    r'export async function (?P<name>\w+)\(\s*(?P<param>\w+)\s*:\s*NextRequest[^)]*\)\s*\{',
    re.S,
)


def patch(path: pathlib.Path, roles) -> None:
    src = path.read_text()
    if 'lib/auth-helpers' in src:
        print(f'{path.relative_to(API)}: already patched, skipped')
        return

    lines = []

    def repl(match: re.Match) -> str:
        # Handlers that already authenticate (invite POST) keep their own logic.
        if 'verifyAdminAuth(' in src[match.end():match.end() + 400]:
            return match.group(0)
        args = match.group('param') + (f', {roles}' if roles else '')
        lines.append(match.group('name'))
        return (
            f'{match.group(0)}\n'
            f'  const auth = await requireAuth({args})\n'
            f'  if (auth instanceof NextResponse) return auth\n'
        )

    src = HANDLER.sub(repl, src)
    if not lines:
        print(f'{path.relative_to(API)}: no handler needed a check')
        return

    imported = ['requireAuth'] + ([roles] if roles else [])
    import_line = f"import {{ {', '.join(imported)} }} from '@/lib/auth-helpers'\n"
    first_import = re.search(r'^import ', src, flags=re.M)
    src = src[:first_import.start()] + import_line + src[first_import.start():]
    path.write_text(src)
    print(f'{path.relative_to(API)}: protected {", ".join(lines)}')


for route, role_constant in TARGETS.items():
    patch(API / route, role_constant)
