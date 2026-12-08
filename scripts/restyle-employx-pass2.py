#!/usr/bin/env python3
"""Restyle pass 2 — remaining dark-sidebar classes + theme tokens.

- Sidebar logout/mobile rows that kept light text variants -> navy on white.
- Content texts that used the light muted tone on light backgrounds -> #7F839A.
- theme.tsx: sidebar tokens -> white sidebar, #F0F3F6 hover, #4d7cff active.
"""

import pathlib

ROOT = pathlib.Path('/home/z/my-project/src')

REPLACEMENTS = [
    # Logout rows (desktop + mobile overlays)
    ("text-[#A3B8D0] hover:bg-[var(--theme-sidebar-hover)] hover:text-red-400",
     "text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#B42318]"),
    ("text-[#A3B8D0] hover:text-red-400",
     "text-[#0E0E23]/75 hover:text-[#B42318]"),
    # Mobile overlay bottom links
    ("text-[#A3B8D0] hover:text-white",
     "text-[#0E0E23]/75 hover:text-[#0E0E23]"),
    # Small-caps section labels in the mobile drawer
    ("text-[#A3B8D0] text-[10px] uppercase tracking-wider font-semibold",
     "text-[#A1A4B5] text-[10px] uppercase tracking-wider font-semibold"),
    # Light-muted body texts that sit on light backgrounds
    ("text-[#A3B8D0]", "text-[#7F839A]"),
]

changed = 0
for path in ROOT.rglob('*.tsx'):
    text = original = path.read_text()
    for old, new in REPLACEMENTS:
        text = text.replace(old, new)
    if text != original:
        path.write_text(text)
        changed += 1
print(f"{changed} files updated")

# theme.tsx sidebar tokens -> white sidebar
theme = pathlib.Path(ROOT / 'lib' / 'theme.tsx')
text = theme.read_text()
text = text.replace("sidebar: '#0E0E23'", "sidebar: '#FFFFFF'")
text = text.replace("sidebarHover: '#0d3355'", "sidebarHover: '#F0F3F6'")
theme.write_text(text)
print("theme.tsx sidebar tokens set to white/#F0F3F6/#4d7cff-active")

# sanity
import subprocess
out = subprocess.run(['grep', '-rn', 'A3B8D0\\|6B8AB8', str(ROOT)], capture_output=True, text=True)
print("leftover light-muted:", out.stdout.strip() or '(none)')
