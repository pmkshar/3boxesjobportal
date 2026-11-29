#!/usr/bin/env python3
"""Apply the remaining small TS-error fixes across src/ (dummy-data cleanup session)."""
import re, sys

def patch(path, old, new, count=1):
    with open(path) as f:
        text = f.read()
    if old not in text:
        print(f"SKIP (not found): {path}: {old[:60]!r}")
        return
    text = text.replace(old, new, count)
    with open(path, 'w') as f:
        f.write(text)
    print(f"OK: {path}")

# 1. ThemeSwitcher: ringColor is not a real CSS property
patch('src/components/portal/ThemeSwitcher.tsx',
      "                    backgroundColor: t.swatch,\n                    ringColor: isActive ? t.primary : 'transparent',\n",
      "                    backgroundColor: t.swatch,\n                    borderColor: isActive ? t.primary : 'transparent',\n")

# 2. AIAgentDashboard: Task interface lacks maxRetries
p = 'src/components/portal/AIAgentDashboard.tsx'
with open(p) as f:
    t = f.read()
if 'maxRetries?: number' not in t:
    t = t.replace("interface Task {\n  id: string\n  agentId: string\n",
                  "interface Task {\n  id: string\n  agentId: string\n  maxRetries?: number\n", 1)
    with open(p, 'w') as f:
        f.write(t)
    print("OK: added maxRetries to Task interface")

# 3. smtp.ts: address not on the error type
patch('src/lib/smtp.ts',
      '      return `SMTP host "${err.address || \'\'}" could not be found',
      '      return `SMTP host "${(err as { address?: string }).address || \'\'}" could not be found')

# 4. notification-dispatcher: mapping missing welcomeCard / onboardingInvite
patch('src/lib/email/notification-dispatcher.ts',
      "  const mapping: Record<TemplateName, keyof NotificationPreferences> = {\n",
      "  const mapping: Record<TemplateName, keyof NotificationPreferences> = {\n    welcomeCard: 'applicationUpdates',\n    onboardingInvite: 'applicationUpdates',\n")

# 5. notifications/bulk: string[] not assignable to UserRole[]
patch('src/app/api/notifications/bulk/route.ts',
      '          role: { in: roles },',
      '          role: { in: roles as any },')

print("done")
