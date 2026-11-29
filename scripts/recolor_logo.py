#!/usr/bin/env python3
"""Recolor the 3 Boxes Jobs logo to the JobBox navy/blue palette and trim whitespace."""
import numpy as np
from PIL import Image

NAVY = np.array([5, 38, 78], dtype=float)       # #05264e
BLUE = np.array([60, 101, 245], dtype=float)    # #3c65f5
DEEP = np.array([44, 79, 196], dtype=float)     # #2c4fc4


def recolor_rgba(arr):
    """arr: HxWx4 uint8. greens -> navy..blue, yellows/oranges -> blue."""
    rgb = arr[..., :3].astype(float)
    a = arr[..., 3:]
    hsv = np.array(Image.fromarray(arr[..., :3].astype('uint8'), 'RGB').convert('HSV'), dtype=float)
    H, S, V = hsv[..., 0] * 360 / 255.0, hsv[..., 1] / 255.0, hsv[..., 2] / 255.0

    neutral = (S < 0.12) | (V < 0.08)
    green_m = (H >= 65) & (H <= 190) & ~neutral
    warm_m = ((H < 65) | (H > 330)) & ~neutral

    out = rgb.copy()
    # greens: dark green -> navy, bright green -> blue (keep shading via V)
    t = np.clip((V - 0.15) / 0.7, 0, 1)[..., None]
    shade = 0.55 + 0.45 * V[..., None]
    green_out = (NAVY + (BLUE - NAVY) * t) * shade
    # warm: orange/yellow -> deep..bright blue
    t2 = np.clip((V - 0.2) / 0.75, 0, 1)[..., None]
    warm_out = DEEP + (BLUE - DEEP) * t2

    out[green_m] = np.clip(green_out[green_m], 0, 255)
    out[warm_m] = np.clip(warm_out[warm_m], 0, 255)
    return np.dstack([out.astype('uint8'), a])


def trim(im, pad=14):
    bbox = im.getchannel('A').getbbox()
    if not bbox:
        return im
    l, t, r, b = bbox
    return im.crop((max(0, l - pad), max(0, t - pad), min(im.width, r + pad), min(im.height, b + pad)))


def main():
    p = '/home/z/my-project/public/'
    src = Image.open(p + 'logo.png').convert('RGBA')
    logo = Image.fromarray(recolor_rgba(np.array(src)), 'RGBA')
    logo.save(p + 'logo-3d-full.png')
    trimmed = trim(logo)
    trimmed.save(p + 'logo.png')
    print('logo:', src.size, '-> trimmed', trimmed.size)
    trimmed.resize((600, max(1, round(600 * trimmed.height / trimmed.width))), Image.LANCZOS).save(p + 'logo-small.png')

    for f in ['icon-512.png', 'logo-icon.png', 'icon-192.png']:
        try:
            ic = Image.open(p + f).convert('RGBA')
            Image.fromarray(recolor_rgba(np.array(ic)), 'RGBA').save(p + f)
            print('recolored', f, ic.size)
        except Exception as e:
            print('skip', f, e)

    import glob
    for f in glob.glob(p + 'icons/icon-*.png') + glob.glob(p + 'icons/apple-touch-icon.png'):
        try:
            ic = Image.open(f).convert('RGBA')
            Image.fromarray(recolor_rgba(np.array(ic)), 'RGBA').save(f)
            print('recolored', f, ic.size)
        except Exception as e:
            print('skip', f, e)


if __name__ == '__main__':
    main()
