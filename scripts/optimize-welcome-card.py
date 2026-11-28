#!/usr/bin/env python3
"""Verifies the generated welcome card and produces an email-friendly JPEG.

The email references /images/welcome-card.jpg (~1200px wide, quality 82) so the
welcome email stays light; the PNG original is kept for retina-ish use.
"""
from PIL import Image

src = '/home/z/my-project/public/images/welcome-card.png'
dst = '/home/z/my-project/public/images/welcome-card.jpg'

im = Image.open(src)
im.load()
print('original:', im.size, im.mode)

gray = im.convert('L')
hist = gray.histogram()
non_white = 1 - hist[255] / sum(hist)
print('non-white ratio:', round(non_white, 3))

# Crop nothing; resize to max width 1200 keeping aspect, save as JPEG.
width = 1200
height = round(im.height * width / im.width)
jpeg = im.convert('RGB').resize((width, height), Image.LANCZOS)
jpeg.save(dst, 'JPEG', quality=82, optimize=True, progressive=True)

import os
print('saved:', dst, os.path.getsize(dst), 'bytes', jpeg.size)
