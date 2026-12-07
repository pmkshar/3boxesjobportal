"""Crops a screenshot taken at a given device pixel ratio and saves a small JPEG for review.

Usage: python3 scripts/ui-shot-crop.py <src.png> <dst.jpg> <left> <top> <right> <bottom> <dpr> [width]
Coordinates are CSS pixels. With "*" as the four coordinates the whole image is used.
"""
import sys

from PIL import Image


def main() -> None:
    src, dst = sys.argv[1], sys.argv[2]
    coords = sys.argv[3:7]
    dpr = float(sys.argv[7])
    width = int(sys.argv[8]) if len(sys.argv) > 8 else 720
    image = Image.open(src).convert("RGB")
    if coords[0] == "*":
        box = (0, 0, image.width, image.height)
    else:
        left, top, right, bottom = (int(value) for value in coords)
        box = (left * dpr, top * dpr, right * dpr, bottom * dpr)
    crop = image.crop(tuple(int(value) for value in box))
    crop.thumbnail((width, width * 3))
    crop.save(dst, quality=80)
    non_white = 1 - crop.convert("L").histogram()[255] / (crop.width * crop.height)
    print(f"{dst}: {crop.size}, non-white ratio {non_white:.2f}")


if __name__ == "__main__":
    main()
