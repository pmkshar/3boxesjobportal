#!/usr/bin/env python3
"""Regenerate every stale logo asset from the new brand mark (public/logo-icon.png).

The rebrand replaced logo.png / logo-icon.png / icons/* (Nov 29) but left the
July-era favicon.ico, maskable icons, favicon-32x32, logo.svg and
logo-white-bg.png behind — so tabs, PWA installs and some screens still showed
the old logo. This script rebuilds all of them from the new mark:

  - public/favicon.ico                      16/32/48 multi-size ICO
  - public/icons/favicon-32x32.png          32x32
  - public/icons/maskable-icon-*.png        white tile + mark at 76% (maskable safe zone)
  - public/logo-white-bg.png                full logo flattened on white
  - public/logo.svg                         self-contained SVG (embedded new mark)
"""
from PIL import Image
import base64
import io

SRC = 'public/logo-icon.png'   # 512x512 RGBA, transparent corners — the new mark
FULL = 'public/logo.png'       # 1482x418 full lockup — the new logo
OUT_ICONS = [
    ('public/favicon.ico', None),               # ICO with sizes=[(16,16),(32,32),(48,48)]
    ('public/icons/favicon-32x32.png', (32, 32)),
    ('public/icons/maskable-icon-192x192.png', (192, 192)),
    ('public/icons/maskable-icon-512x512.png', (512, 512)),
]

mark = Image.open(SRC).convert('RGBA')

for path, size in OUT_ICONS:
    if 'maskable' in path:
        # PWA maskable: the OS crops any shape (circle/squircle/rounded) out of the
        # full square — the mark must stay inside the central ~80% safe zone.
        # White tile matches the site header where the mark normally sits.
        tile = Image.new('RGBA', size, (255, 255, 255, 255))
        inner = round(size[0] * 0.76)
        m = mark.resize((inner, inner), Image.LANCZOS)
        tile.alpha_composite(m, ((size[0] - inner) // 2, (size[1] - inner) // 2))
        tile.save(path)
    elif path.endswith('.ico'):
        mark.save(path, format='ICO', sizes=[(16, 16), (32, 32), (48, 48)])
    else:
        mark.resize(size, Image.LANCZOS).save(path)
    print('regenerated', path)

# logo-white-bg.png — full new lockup on an opaque white canvas (same filename,
# so anything still pointing at it now shows the new brand).
full = Image.open(FULL).convert('RGBA')
bg = Image.new('RGBA', full.size, (255, 255, 255, 255))
bg.alpha_composite(full)
bg.convert('RGB').save('public/logo-white-bg.png')
print('regenerated public/logo-white-bg.png', bg.size)

# logo.svg — self-contained vector wrapper around the new mark (256px embed,
# keeps the file small). Zero code references, but stale files invite stale screens.
small = mark.resize((256, 256), Image.LANCZOS)
buf = io.BytesIO()
small.save(buf, format='PNG', optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode()
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">'
       f'<image width="256" height="256" href="data:image/png;base64,{b64}"/></svg>')
with open('public/logo.svg', 'w') as f:
    f.write(svg)
print('regenerated public/logo.svg (embeds the new mark,', len(b64) // 1024, 'KB)')
