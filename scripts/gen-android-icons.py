#!/usr/bin/env python3
"""Regenerate the Android launcher icons directly: white adaptive background,
the logo as the adaptive foreground / legacy icon, every density. This replaces
flutter_launcher_icons, which left the old green (#00c853) backgrounds in place.
"""
from PIL import Image
import os

RES = '/home/z/my-project/mobile-app/android/app/src/main/res'
ICON = '/home/z/my-project/mobile-app/assets/icon.png'
DENSITIES = {  # density → adaptive/legacy launcher canvas px (108dp / 48dp basis)
    'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96,
    'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192,
}
ADAPTIVE_CANVAS = {d: n * 4 for d, n in DENSITIES.items()}  # 108dp at density (×4 vs 48dp? no: 108/48 ≈ 2.25 — use 108dp scale)

src = Image.open(ICON).convert('RGBA')
print('source icon:', src.size)

def fit(canvas_px, cover=1.0):
    """Return RGBA canvas: white bg (or transparent) + logo centered at cover fraction."""
    img = Image.new('RGBA', (canvas_px, canvas_px), (255, 255, 255, 255))
    target = int(canvas_px * cover)
    s = src.copy()
    s.thumbnail((target, target), Image.LANCZOS)
    x = (canvas_px - s.width) // 2
    y = (canvas_px - s.height) // 2
    img.alpha_composite(s, (x, y))
    return img

for d, legacy in DENSITIES.items():
    folder = os.path.join(RES, d)
    os.makedirs(folder, exist_ok=True)
    # Adaptive: background = solid white 108dp canvas; foreground = logo inside the
    # 66% safe zone (outer 2×2 grid), transparent around it.
    ac = int(legacy * 108 / 48)
    bg = Image.new('RGBA', (ac, ac), (255, 255, 255, 255))
    bg.convert('RGB').save(os.path.join(folder, 'ic_launcher_background.png'))
    fg = Image.new('RGBA', (ac, ac), (0, 0, 0, 0))
    s = src.copy()
    safe = int(ac * 0.62)
    s.thumbnail((safe, safe), Image.LANCZOS)
    fg.alpha_composite(s, ((ac - s.width) // 2, (ac - s.height) // 2))
    fg.save(os.path.join(folder, 'ic_launcher_foreground.png'))
    # Legacy: white circle-ish square + logo at ~78%
    fit(legacy, 0.78).save(os.path.join(folder, 'ic_launcher.png'))
    fit(legacy, 0.78).save(os.path.join(folder, 'ic_launcher_round.png'))
    print(f'{d}: adaptive {ac}px, legacy {legacy}px ✓')

# verify
from PIL import Image as I2
for d in DENSITIES:
    bg = I2.open(os.path.join(RES, d, 'ic_launcher_background.png')).convert('RGB')
    px = bg.getpixel((2, 2))
    assert px == (255, 255, 255), f'{d} background not white: {px}'
print('ALL BACKGROUNDS WHITE ✓')
