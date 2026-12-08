#!/usr/bin/env python3
"""Restyle pass 1 — EmployX look (implemented natively; the commercial template is
used only as a visual reference for palette/metrics, no template code is copied).

Step A: sidebar items in the four dashboards — white sidebar, navy text, soft-blue
        active pill (the --theme-sidebar tokens become white in globals.css).
Step B: global hardcoded-hex sweep to the EmployX palette:
        navy #05264e -> #0E0E23, blue #3c65f5 -> #4d7cff, muted #66789C -> #7F839A,
        borders #E4E8EC -> #E4E7F0, stripes #F9FAFB/#F5F7FC -> #F6F9FB,
        canvases #F0F2F5 -> #EAEDF7, tint #EFF2FB -> #E9EFFE, medium #E0E6F7 -> #DFE6FA,
        light-muted #6B8AB8 -> #A1A4B5.
"""

import pathlib

ROOT = pathlib.Path('/home/z/my-project/src')

DASHBOARDS = ['AdminDashboard', 'CorporateDashboard', 'JobSeekerDashboard', 'RecruiterDashboard']

SIDEBAR_REPLACEMENTS = [
    # Active pill: soft primary tint + primary text (template customtab style)
    ("bg-[var(--theme-sidebar-hover)] text-white font-medium",
     "bg-[var(--theme-primary-light)] text-[var(--theme-primary-hover)] font-semibold"),
    # Idle items: navy text on white, light-gray hover
    ("text-[#A3B8D0] hover:bg-[var(--theme-sidebar-hover)] hover:text-white",
     "text-[#0E0E23]/75 hover:bg-[var(--theme-sidebar-hover)] hover:text-[#0E0E23]"),
    # Sidebar headings / labels that assumed a dark background
    ('<span className="text-white font-bold text-sm">{getRoleLabel(user?.role)} Panel</span>',
     '<span className="text-[#0E0E23] font-bold text-sm">{getRoleLabel(user?.role)} Panel</span>'),
    ('<span className="text-white font-bold">{getRoleLabel(user?.role)} Panel</span>',
     '<span className="text-[#0E0E23] font-bold">{getRoleLabel(user?.role)} Panel</span>'),
    ('<span className="text-[10px] text-[#6B8AB8] mt-0.5 ml-7 truncate">{user?.email}</span>',
     '<span className="text-[10px] text-[#A1A4B5] mt-0.5 ml-7 truncate">{user?.email}</span>'),
    ('<p className="text-[10px] text-[#6B8AB8] mt-1 leading-tight">Complete your company profile to attract top talent</p>',
     '<p className="text-[10px] text-[#A1A4B5] mt-1 leading-tight">Complete your company profile to attract top talent</p>'),
    ('<p className="text-xs text-[#A3B8D0] font-medium">Profile Completed</p>',
     '<p className="text-xs text-[#A1A4B5] font-medium">Profile Completed</p>'),
    ('<span className="absolute inset-0 flex items-center justify-center text-white text-sm font-bold">{profileComplete}%</span>',
     '<span className="absolute inset-0 flex items-center justify-center text-[#0E0E23] text-sm font-bold">{profileComplete}%</span>'),
    ('<button onClick={() => setMobileMenuOpen(false)} className="text-[#A3B8D0]"><X className="h-5 w-5" /></button>',
     '<button onClick={() => setMobileMenuOpen(false)} className="text-[#0E0E23]/60"><X className="h-5 w-5" /></button>'),
]

GLOBAL_SWEEP = [
    ("#05264E", "#0E0E23"),
    ("#05264e", "#0E0E23"),
    ("#3C65F5", "#4d7cff"),
    ("#3c65f5", "#4d7cff"),
    ("#66789C", "#7F839A"),
    ("#66789c", "#7F839A"),
    ("#E4E8EC", "#E4E7F0"),
    ("#F9FAFB", "#F6F9FB"),
    ("#F5F7FC", "#F6F9FB"),
    ("#F0F2F5", "#EAEDF7"),
    ("#EFF2FB", "#E9EFFE"),
    ("#E0E6F7", "#DFE6FA"),
    ("#6B8AB8", "#A1A4B5"),
]

changed = {}
for path in ROOT.rglob('*.tsx'):
    text = original = path.read_text()
    if path.stem in DASHBOARDS:
        for old, new in SIDEBAR_REPLACEMENTS:
            text = text.replace(old, new)
        # Desktop aside gets a hairline border on the white background
        text = text.replace(
            "bg-[var(--theme-sidebar)] min-h-[calc(100vh-4rem)] transition-all duration-300 relative border-r-0",
            "bg-[var(--theme-sidebar)] min-h-[calc(100vh-4rem)] transition-all duration-300 relative border-r border-[#E4E7F0]")
        text = text.replace(
            "bg-[var(--theme-sidebar)] min-h-[calc(100vh-4rem)] transition-all duration-300 relative",
            "bg-[var(--theme-sidebar)] min-h-[calc(100vh-4rem)] transition-all duration-300 relative border-r border-[#E4E7F0]")
    for old, new in GLOBAL_SWEEP:
        text = text.replace(old, new)
    if text != original:
        path.write_text(text)
        changed[str(path.relative_to(ROOT.parent))] = sum(1 for a, b in zip(original.splitlines(), text.splitlines()) if a != b)

for f, n in sorted(changed.items()):
    print(f"{n:4d} lines  {f}")
print(f"\n{len(changed)} files changed")

# Leftovers that assumed the dark sidebar
print("\n=== leftover dark-sidebar classes (should be empty):")
import subprocess
out = subprocess.run(['grep', '-rn', 'text-\\[#A3B8D0\\]\\|text-\\[#6B8AB8\\]', str(ROOT / 'components')], capture_output=True, text=True)
print(out.stdout or '(none)')
