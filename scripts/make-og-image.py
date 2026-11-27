#!/usr/bin/env python3
"""Draws the Open Graph share image (1200x630) used by every public page -> public/og-image.png."""

import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[1]
WIDTH, HEIGHT = 1200, 630
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
REGULAR = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


image = Image.new('RGB', (WIDTH, HEIGHT), '#014217')
draw = ImageDraw.Draw(image)
for y in range(HEIGHT):  # vertical gradient: dark green -> lighter green
    t = y / (HEIGHT - 1)
    draw.line([(0, y), (WIDTH, y)], fill=(round(1 + 5 * t), round(66 + 36 * t), round(23 + 14 * t)))

draw.rectangle([0, 0, 18, HEIGHT], fill='#f26405')
draw.text((84, 150), '3 Boxes Jobs', font=font(BOLD, 104), fill='#ffffff')
draw.text((88, 296), "India's AI-Powered Job Portal", font=font(REGULAR, 44), fill='#e6f2ea')
draw.text((88, 384), 'Jobs across India  ·  AI matching  ·  Resume builder  ·  Mock interviews',
          font=font(REGULAR, 28), fill='#bfd9c9')
draw.text((88, 520), '3boxesjobs.com', font=font(BOLD, 34), fill='#f26405')

out = ROOT / 'public' / 'og-image.png'
image.save(out, optimize=True)

check = Image.open(out).convert('L')
histogram = check.histogram()
print(out, check.size, 'non-white ratio', round(1 - histogram[255] / sum(histogram), 4))
