#!/usr/bin/env python3
"""Rebrand the APK while preserving its ZIP structure — v2, install-safe.

v1 of this patch (patch-apk-branding.py) rewrote every entry with ZIP_DEFLATED,
which compressed resources.arsc. Android 11+ rejects an APK whose resources.arsc
is deflated (targetSdk 30+ requires it STORED + 4-byte aligned) → "App not
installed". v2 copies each entry byte-for-byte with its ORIGINAL compress_type,
external_attr and date_time, so resources.arsc stays stored exactly like the
original build; only the 20 branding PNGs + the added logo.png differ.
"""
from PIL import Image
import zipfile
import os
import sys

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # repo root

SRC = 'tools/original.apk'          # pristine build from git history (71dbaa1)
OUT = 'tools/3boxes-jobs-app-v2.apk'
MARK = Image.open('public/logo-icon.png').convert('RGBA')   # clean 512 mark (tracked)
LOCKUP = Image.open('public/logo.png').convert('RGBA')      # 1482x418 (tracked)

def tile(mark, size, pct, bg=(255, 255, 255, 255)):
    canvas = Image.new('RGBA', (size, size), bg)
    inner = round(size * pct)
    m = mark.copy()
    m.thumbnail((inner, inner), Image.LANCZOS)
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas

LAUNCHER = {'res/9w.png': 48, 'res/yn.png': 72, 'res/FS.png': 96, 'res/RJ.png': 144, 'res/o-.png': 192}
ROUND    = {'res/zR.png': 48}
ADAPT_FG = {'res/QZ.png': 48, 'res/zr.png': 72, 'res/Em.png': 96, 'res/Lf.png': 144, 'res/as.png': 192}
ADAPT_BG = {'res/3z.png': 48, 'res/I2.png': 72, 'res/6h.png': 96, 'res/cV.png': 144, 'res/Gx.png': 192}

replacements = {}
for d, pct, bg in ((LAUNCHER, 0.76, (255, 255, 255, 255)),
                   (ROUND, 0.76, (255, 255, 255, 255)),
                   (ADAPT_FG, 0.55, (0, 0, 0, 0)),
                   (ADAPT_BG, None, (255, 255, 255, 255))):
    for path, size in d.items():
        replacements[path] = tile(MARK, size, pct, bg) if pct else Image.new('RGBA', (size, size), bg)

replacements['assets/flutter_assets/assets/icon.png'] = tile(MARK, 1024, 0.86, (0, 0, 0, 0))
replacements['assets/flutter_assets/assets/ic_launcher_background.png'] = Image.new('RGBA', (512, 512), (255, 255, 255, 255))
replacements['assets/flutter_assets/assets/ic_launcher_foreground.png'] = tile(MARK, 512, 0.55, (0, 0, 0, 0))

import io
_logo_buf = io.BytesIO()
LOCKUP.resize((741, 209), Image.LANCZOS).save(_logo_buf, format='PNG')
NEW_LOGO_DATA = _logo_buf.getvalue()

src = zipfile.ZipFile(SRC)
out = zipfile.ZipFile(OUT, 'w')
patched, logo_added = 0, False
for info in src.infolist():
    name = info.filename
    if name.startswith('META-INF/') and (name.endswith(('.SF', '.RSA', '.EC', '.DSA')) or 'MANIFEST.MF' in name):
        continue  # old signatures — apksigner rebuilds them
    data = src.read(name)
    zi = zipfile.ZipInfo(name, date_time=info.date_time)
    zi.compress_type = info.compress_type        # ← THE FIX: keep STORED entries stored
    zi.external_attr = info.external_attr
    if name in replacements:
        buf = io.BytesIO()
        replacements[name].save(buf, format='PNG')
        data = buf.getvalue()
        patched += 1
    out.writestr(zi, data)
    if name == 'assets/flutter_assets/assets/logo.png':
        logo_added = True
# the Dart UI loads assets/logo.png (login screen + drawer) but the original build omitted it
if not logo_added:
    zi = zipfile.ZipInfo('assets/flutter_assets/assets/logo.png', date_time=(2026, 12, 3, 0, 0, 0))
    zi.compress_type = zipfile.ZIP_DEFLATED
    zi.external_attr = 0o600 << 16
    out.writestr(zi, NEW_LOGO_DATA)
    patched += 1
out.close(); src.close()

# ── post-conditions that would have caught the v1 bug ──
chk = zipfile.ZipFile(OUT)
arsc = chk.getinfo('resources.arsc')
assert arsc.compress_type == zipfile.ZIP_STORED, f'resources.arsc must be STORED, got {arsc.compress_type}'
assert chk.getinfo('assets/flutter_assets/assets/logo.png') is not None
print(f'patched {patched} entries → {OUT}')
print('resources.arsc: STORED ✓   logo.png present ✓')
