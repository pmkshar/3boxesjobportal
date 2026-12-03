#!/usr/bin/env python3
"""Point the compiled Android app at the working API host — install-safe, v3.

The Dart AOT snapshot (libapp.so) of the shipped APK has the API base URL
compiled in as the 36-char string `https://3boxesjobportal.vercel.app` — that
host is an old deployment of this project whose API is broken ("Service
temporarily unavailable" on every call), which is why no login worked from the
app. The string cannot be replaced by the shorter `https://3boxesjobs.com`
without rewriting the Dart snapshot's string-length table, so instead it is
replaced by the SAME-LENGTH string `https://3boxesjobs.com/m/m/m/m/m/m/m` and
next.config.ts rewrites `/m/m/m/m/m/m/m/api/:path*` back onto `/api/:path*`.

Runs on top of the current rebranded APK (white icons etc. — see
patch-apk-branding-v2.py) preserving every entry's original compression type,
then the caller re-aligns and re-signs.
"""
from PIL import Image
import zipfile
import io
import os

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # repo root

SRC = 'public/3boxes-jobs-app.apk'
OUT = 'tools/3boxes-jobs-app-hostfix.apk'
OLD = b'https://3boxesjobportal.vercel.app'
BASE = b'https://3boxesjobs.com'
# Build a same-length replacement: BASE + a path of '/m' segments (a trailing
# segment may be 'mm' to hit the exact byte count). The extra segments are
# stripped again by the rewrite in next.config.ts.
need = len(OLD) - len(BASE)
assert need >= 2 and need % 1 == 0
segs = []
remaining = need
while remaining > 0:
    if remaining == 3:
        segs.append('mm'); remaining = 0
    elif remaining == 1:
        raise SystemExit('cannot pad by exactly 1 byte — pick a different rewrite prefix')
    else:
        segs.append('m'); remaining -= 2
PATH = '/' + '/'.join(segs)
NEW = BASE + PATH.encode()
assert len(OLD) == len(NEW)
print(f'rewrite source: "{PATH}/api/:path*"  (len {len(OLD)} == {len(NEW)})')

src = zipfile.ZipFile(SRC)
out = zipfile.ZipFile(OUT, 'w')
patched_files = []
total = 0
for info in src.infolist():
    name = info.filename
    if name.startswith('META-INF/') and (name.endswith(('.SF', '.RSA', '.EC', '.DSA')) or 'MANIFEST.MF' in name):
        continue  # old signatures — apksigner rebuilds them
    data = src.read(name)
    if name.endswith('libapp.so') and OLD in data:
        n = data.count(OLD)
        data = data.replace(OLD, NEW)
        total += n
        patched_files.append(f'{name} ({n} occurrence{"s" if n != 1 else ""})')
    zi = zipfile.ZipInfo(name, date_time=info.date_time)
    zi.compress_type = info.compress_type          # keep resources.arsc STORED etc.
    zi.external_attr = info.external_attr
    out.writestr(zi, data)
out.close()
src.close()

# post-conditions
chk = zipfile.ZipFile(OUT)
assert chk.getinfo('resources.arsc').compress_type == zipfile.ZIP_STORED
for lib in patched_files:
    assert OLD not in chk.read(lib.split(' ')[0]), 'old URL still present'
    assert chk.read(lib.split(' ')[0]).count(NEW) >= 1
print('patched:', ', '.join(patched_files) if patched_files else 'NONE — nothing to do')
print(f'total occurrences replaced: {total} → {OUT}')
