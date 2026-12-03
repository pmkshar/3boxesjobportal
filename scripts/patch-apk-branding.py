#!/usr/bin/env python3
"""Rebrand public/3boxes-jobs-app.apk (Flutter WebView app, com.threeboxes.threeboxes_jobs).

The APK was built in July from the old brand: green launcher icon (legacy + round +
adaptive background #00C853), a green 1024px in-app icon.png, and it predates the
assets/logo.png the Dart UI now loads (login screen + navigation drawer).

The Flutter/Dart toolchain is not available in this sandbox, so Dart code cannot be
rebuilt — but every piece of branding that lives in the APK as plain PNG is patchable:

  res/*  (obfuscated names, mapped via aapt2 dump resources)
    ic_launcher          48/72/96/144/192   legacy launcher  → new mark on white tile
    ic_launcher_round    same sizes         round variant    → same image
    ic_launcher_foreground  48…192          adaptive layer   → mark ~55% on transparent
    ic_launcher_background  48…192          adaptive layer   → white tile
    flutter_assets/assets/icon.png          1024 in-app logo → new mark
    flutter_assets/assets/ic_launcher_*.png 512 in-app copies
  + assets/flutter_assets/assets/logo.png    (was missing → login/drawer logo 404)

Signature files under META-INF are dropped; apksigner rebuilds v1+v2 afterwards.
"""
from PIL import Image
import zipfile
import shutil
import os

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # repo root

SRC = 'public/3boxes-jobs-app.apk'
OUT = 'tools/3boxes-jobs-app-rebranded.apk'
MARK = Image.open('public/logo-icon.png').convert('RGBA')  # clean 512x512 mark

# ── build the replacement images ─────────────────────────────────────────────
def tile(mark: Image.Image, size: int, mark_pct: float, bg=(255, 255, 255, 255)) -> Image.Image:
    canvas = Image.new('RGBA', (size, size), bg)
    inner = round(size * mark_pct)
    m = mark.copy()
    m.thumbnail((inner, inner), Image.LANCZOS)
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas

LAUNCHER_SIZES = {'res/9w.png': 48, 'res/yn.png': 72, 'res/FS.png': 96, 'res/RJ.png': 144, 'res/o-.png': 192}
ROUND_SIZES = {'res/zR.png': 48}          # only mdpi exists in the APK for round
ADAPT_FG = {'res/QZ.png': 48, 'res/zr.png': 72, 'res/Em.png': 96, 'res/Lf.png': 144, 'res/as.png': 192}
ADAPT_BG = {'res/3z.png': 48, 'res/I2.png': 72, 'res/6h.png': 96, 'res/cV.png': 144, 'res/Gx.png': 192}

replacements = {}
for path, size in LAUNCHER_SIZES.items():
    replacements[path] = tile(MARK, size, 0.76)                    # legacy: white tile, mark 76%
for path, size in ROUND_SIZES.items():
    replacements[path] = tile(MARK, size, 0.76)
for path, size in ADAPT_FG.items():
    replacements[path] = tile(MARK, size, 0.55, bg=(0, 0, 0, 0))   # adaptive fg: transparent
for path, size in ADAPT_BG.items():
    replacements[path] = Image.new('RGBA', (size, size), (255, 255, 255, 255))

# in-app Flutter assets
replacements['assets/flutter_assets/assets/icon.png'] = tile(MARK, 1024, 0.86, bg=(0, 0, 0, 0))
replacements['assets/flutter_assets/assets/ic_launcher_background.png'] = Image.new('RGBA', (512, 512), (255, 255, 255, 255))
replacements['assets/flutter_assets/assets/ic_launcher_foreground.png'] = tile(MARK, 512, 0.55, bg=(0, 0, 0, 0))
# logo.png referenced by lib/screens/login_screen.dart + main_navigation.dart but absent from the APK
NEW_LOGO = Image.open('public/logo.png').convert('RGBA')           # 1482x418 full lockup
logo_asset = NEW_LOGO.resize((741, 209), Image.LANCZOS)
logo_asset.save('/tmp/logo-asset.png')

# ── rewrite the APK ──────────────────────────────────────────────────────────
src = zipfile.ZipFile(SRC)
skip_prefixes = ('META-INF/',)
SKIP_NAMES = set()
for n in src.namelist():
    if n.startswith('META-INF/') and (n.endswith(('.SF', '.RSA', '.EC', '.DSA')) or 'MANIFEST.MF' in n):
        SKIP_NAMES.add(n)

os.makedirs('tools', exist_ok=True)
out = zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED)
count = 0
for info in src.infolist():
    name = info.filename
    if name in SKIP_NAMES:
        continue
    data = src.read(name)
    if name in replacements:
        buf_path = '/tmp/apk-repl.png'
        replacements[name].save(buf_path)
        data = open(buf_path, 'rb').read()
        count += 1
    out.writestr(name, data)
# add the missing in-app logo
out.writestr('assets/flutter_assets/assets/logo.png', open('/tmp/logo-asset.png', 'rb').read())
count += 1
out.close()
src.close()
print(f'patched {count} entries, signature files dropped → {OUT}')
