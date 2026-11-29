#!/bin/bash
# Generate JobBox-style flat vector illustrations for the 3 Boxes homepage.
set -e
OUT=/home/z/my-project/public/illustrations
mkdir -p "$OUT"

STYLE="flat vector illustration, corporate cartoon style, clean minimal geometric shapes, soft shadows, consistent color palette of dark navy blue 05264e and bright blue 3c65f5 with teal and white, no text, no letters, no words, no numbers, high quality"

gen() {  # gen <file> <size> <prompt>
  if [ -s "$OUT/$1" ]; then echo "skip $1 (exists)"; return; fi
  echo "generating $1 ..."
  z-ai image -p "$3, $STYLE" -o "$OUT/$1" -s "$2" && echo "done $1" || echo "FAILED $1"
}

gen hero.png 1152x864 "Two office colleagues collaborating at a modern desk with a large computer monitor, one person seated on an office chair typing, another standing and presenting a big document sheet, potted plant and desk lamp nearby, very light blue-gray background"

gen job-1.png 1344x768 "Person working at a desk with two computer monitors showing colorful charts and graphs, solid teal background"
gen job-2.png 1344x768 "Laptop on a desk with code editor windows and a coffee cup and plant, solid soft lavender periwinkle background"
gen job-3.png 1344x768 "Designer at a desk with graphics tablet, color swatches and sketches pinned on the wall, solid light teal mint background"
gen job-4.png 1344x768 "Two colleagues discussing sticky notes on a whiteboard in a meeting, solid warm cream background"
gen job-5.png 1344x768 "Laptop with an analytics dashboard of bar charts and rising growth arrows around it, solid dark navy blue background"
gen job-6.png 1344x768 "Smartphone and laptop with gears and app icons floating around, mobile app development scene, solid coral red background"

ls -la "$OUT"
