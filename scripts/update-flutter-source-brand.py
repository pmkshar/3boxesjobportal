#!/usr/bin/env python3
"""Update the Flutter source (mobile-app/ + its twin mobile_app/) to the new brand.

The shipped APK was patched binary-side (see patch-apk-branding.py), but the Dart
source still carries the old green brand and a green 1024px assets/icon.png — the
next real Flutter build would regress to the old logo. This script:

  1. rewrites assets/icon.png (1024, transparent mark), assets/logo.png (new full
     lockup), assets/ic_launcher_background.png (white), ic_launcher_foreground.png
     (mark 55%) in mobile-app,
  2. swaps the old palette everywhere in Dart:  #014217→#05264E (primary navy),
     #CC014217→#CC05264E, #04A331→#3A63F1 (logo blue),
  3. pubspec: adaptive_icon_background '#014217'→'#FFFFFF' and version 2.0.0+2→
     2.3.0+4 (above the shipped APK's versionCode 3, so future builds install
     as updates),
  4. applies the same color swaps + version bump to the mobile_app/ twin.
"""
from PIL import Image
import os
import re

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # repo root

MARK = Image.open('public/logo-icon.png').convert('RGBA')      # clean 512 mark
LOCKUP = Image.open('public/logo.png').convert('RGBA')         # 1482x418 lockup

def tile(mark, size, pct, bg):
    canvas = Image.new('RGBA', (size, size), bg)
    inner = round(size * pct)
    m = mark.copy()
    m.thumbnail((inner, inner), Image.LANCZOS)
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas

def png(img, path):
    img.save(path)
    print('  asset →', path)

# ── 1. mobile-app assets ──
print('mobile-app/assets:')
png(MARK, 'mobile-app/assets/icon.png')                                        # 512 mark (transparent)
png(LOCKUP, 'mobile-app/assets/logo.png')                                      # new lockup
png(Image.new('RGBA', (512, 512), (255, 255, 255, 255)), 'mobile-app/assets/ic_launcher_background.png')
png(tile(MARK, 512, 0.55, (0, 0, 0, 0)), 'mobile-app/assets/ic_launcher_foreground.png')

COLOR_MAP = {'014217': '05264E', '04A331': '3A63F1'}   # matches 0xFF014217 / #CC014217 / #014217 alike
def swap_colors(path):
    text = open(path, encoding='utf-8').read()
    orig = text
    for old, new in COLOR_MAP.items():
        text = text.replace(old, new)
    if text != orig:
        open(path, 'w', encoding='utf-8').write(text)
        return True
    return False

changed = 0
for root_dir in ('mobile-app/lib', 'mobile_app/lib'):
    for dirpath, _, files in os.walk(root_dir):
        for f in files:
            if f.endswith('.dart'):
                if swap_colors(os.path.join(dirpath, f)):
                    changed += 1
print(f'Dart color swaps applied in {changed} files')

# ── 2. pubspec updates ──
for pubspec in ('mobile-app/pubspec.yaml', 'mobile_app/pubspec.yaml'):
    text = open(pubspec, encoding='utf-8').read()
    text = text.replace("version: 2.0.0+2", "version: 2.3.0+4")
    text = re.sub(r'(adaptive_icon_background:\s*)"#014217"', r'\1"#FFFFFF"', text)
    open(pubspec, 'w', encoding='utf-8').write(text)
    print('pubspec updated →', pubspec)

# mobile_app twin assets, if it has the same file layout
for rel in ('icon.png', 'logo.png', 'ic_launcher_background.png', 'ic_launcher_foreground.png'):
    dst = f'mobile_app/assets/{rel}'
    if os.path.exists(dst):
        src_img = {'icon.png': MARK, 'logo.png': LOCKUP,
                   'ic_launcher_background.png': Image.new('RGBA', (512, 512), (255, 255, 255, 255)),
                   'ic_launcher_foreground.png': tile(MARK, 512, 0.55, (0, 0, 0, 0))}[rel]
        src_img.save(dst)
        print('  twin asset →', dst)
