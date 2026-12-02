#!/usr/bin/env python3
"""Rebuild every square logo asset from a clean crop of the new brand mark.

public/logo-icon.png turned out to be a botched square export of the full
lockup — the "B" mark clipped at the left and the wordmark chopped mid-letter
("3BO…"). Every square icon that was derived from it (favicon.ico, icons/*,
maskable, apple-touch) inherits that broken, "old logo" look.

This script:
  1. crops the standalone mark out of public/logo.png (the correct 1482x418
     lockup) by finding the first wide transparent gap after the mark,
  2. rebuilds public/logo-icon.png as a proper square mark with even padding,
  3. regenerates favicon.ico, icons/favicon-32x32.png, all manifest icons
     (72…512), the maskable pair (white tile, 76% safe zone) and
     icons/apple-touch-icon.png (white tile — iOS backgrounds),
  4. refreshes public/logo.svg with the fixed mark.

Contact-sheet visual check comes right after; run scripts/verify before deploy.
"""
from PIL import Image
import base64
import io
import os

os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # repo root

full = Image.open('public/logo.png').convert('RGBA')  # 1482x418, transparent bg
W, H = full.size

# ── 1. find the mark: first wide transparent column-gap after it ──
alpha = full.split()[3]
THRESH = 8
col_has_ink = [any(alpha.getpixel((x, y)) > THRESH for y in range(0, H, 4)) for x in range(W)]
gap_start = None
run = 0
for x in range(W):
    if not col_has_ink[x]:
        run += 1
        if run > 24 and x - run > 40:  # a real gap, well past the left edge
            gap_start = x - run + 1
            break
    else:
        run = 0
assert gap_start, 'no gap found — unexpected logo.png layout'
mark_region = full.crop((0, 0, gap_start, H))

# tight bbox of the mark itself (ignore faint glow: higher threshold)
bbox = mark_region.split()[3].point(lambda a: 255 if a > 40 else 0).getbbox()
mark = mark_region.crop(bbox)
print(f'mark cropped from logo.png: {mark.size} (region ended at x={gap_start})')

# ── 2. proper square logo-icon.png: mark centered, ~6% padding ──
def square(img: Image.Image, size: int, pad_pct: float) -> Image.Image:
    inner = round(size * (1 - 2 * pad_pct))
    m = img.copy()
    m.thumbnail((inner, inner), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas

logo_icon = square(mark, 512, 0.06)
logo_icon.save('public/logo-icon.png')
print('rebuilt public/logo-icon.png (512x512, mark centered)')

# ── 3. all the square assets ──
logo_icon.save('public/favicon.ico', format='ICO', sizes=[(16, 16), (32, 32), (48, 48)])
logo_icon.resize((32, 32), Image.LANCZOS).save('public/icons/favicon-32x32.png')
print('rebuilt favicon.ico + icons/favicon-32x32.png')

for size in [72, 96, 128, 144, 152, 192, 384, 512]:
    square(mark, size, 0.06).save(f'public/icons/icon-{size}x{size}.png')
print('rebuilt manifest icons 72…512')

# maskable: mark must stay inside the central ~80% safe zone; white tile
for size in [192, 512]:
    tile = Image.new('RGBA', (size, size), (255, 255, 255, 255))
    inner = round(size * 0.76)
    m = mark.copy()
    m.thumbnail((inner, inner), Image.LANCZOS)
    tile.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    tile.save(f'public/icons/maskable-icon-{size}x{size}.png')
print('rebuilt maskable icons 192+512 (white tile, 76% safe zone)')

# apple-touch-icon: iOS tiles opaque-white so the home screen never shows black
square(mark, 180, 0.10)
apple = Image.new('RGBA', (180, 180), (255, 255, 255, 255))
m = mark.copy()
m.thumbnail((144, 144), Image.LANCZOS)
apple.alpha_composite(m, ((180 - m.width) // 2, (180 - m.height) // 2))
apple.convert('RGB').save('public/icons/apple-touch-icon.png')
print('rebuilt icons/apple-touch-icon.png (white tile)')

# ── 4. logo.svg refresh with the fixed mark ──
small = logo_icon.resize((256, 256), Image.LANCZOS)
buf = io.BytesIO()
small.save(buf, format='PNG', optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode()
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">'
       f'<image width="256" height="256" href="data:image/png;base64,{b64}"/></svg>')
with open('public/logo.svg', 'w') as f:
    f.write(svg)
print('rebuilt public/logo.svg')

# ── 5. contact sheet for the visual check ──
sheet = Image.new('RGBA', (830, 220), (240, 243, 248, 255))
sheet.alpha_composite(logo_icon.resize((192, 192), Image.LANCZOS), (10, 14))
fav = logo_icon.resize((192, 192), Image.NEAREST)
sheet.alpha_composite(Image.open('public/icons/maskable-icon-192x192.png').convert('RGBA'), (212, 14))
sheet.alpha_composite(Image.open('public/icons/icon-192x192.png').convert('RGBA'), (414, 14))
sheet.alpha_composite(Image.open('public/icons/apple-touch-icon.png').convert('RGBA').resize((192, 192), Image.LANCZOS), (616, 14))
sheet.convert('RGB').save('/tmp/render/logo-sheet-2.png')
print('contact sheet → /tmp/render/logo-sheet-2.png')
