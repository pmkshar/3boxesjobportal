import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { RoleGuard } from '@/components/portal/RoleGuard'
import { AdminDashboard } from '@/components/portal/AdminDashboard'
import { ADMIN_ROLES, ADMIN_ROOT_SECTIONS } from '@/lib/routes'

/**
 * Admin sections at the site root — the owner asked for URLs like
 * https://3boxesjobs.com/users for "User Management", so every admin
 * sidebar section is served from /<section> by this route.
 *
 * Only ADMIN_ROOT_SECTIONS are valid here; anything else (/typo) is a real 404.
 * Old /admin/<section> links redirect to these URLs (see src/app/admin/[[...view]]).
 */

const SECTION_TITLES: Record<string, string> = {
  profile: 'My Profile',
  users: 'User Management',
  candidates: 'Candidates',
  'company-verification': 'Company Verification',
  roles: 'Role & Access',
  interview: 'AI Interview Config',
  cms: 'CMS',
  ads: 'Ad Manager',
  reports: 'Reports',
  analytics: 'Analytics',
  invite: 'Invite & Onboard',
  notifications: 'Notifications',
  email: 'Email & SMTP',
  settings: 'System Settings',
  'ai-agents': 'AI Agents',
  'agent-team': 'AI Agents',
  'job-posts': 'Jobs & Companies',
  sourcing: 'Data Sourcing',
  'google-analytics': 'Google Analytics',
  content: 'Pages & Blog',
  audit: 'Audit Logs',
  feedback: 'Software Feedback',
}

interface SectionPageProps {
  params: Promise<{ section: string }>
}

export async function generateMetadata({ params }: SectionPageProps): Promise<Metadata> {
  const { section } = await params
  const title = SECTION_TITLES[section] || 'Admin'
  // The layout title template appends the site name automatically.
  return { title: `${title} · Admin`, robots: { index: false, follow: false } }
}

export const dynamic = 'force-dynamic'

export default async function AdminSectionPage({ params }: SectionPageProps) {
  const { section } = await params
  if (!(ADMIN_ROOT_SECTIONS as readonly string[]).includes(section)) notFound()

  return (
    <RoleGuard allow={ADMIN_ROLES}>
      <AdminDashboard />
    </RoleGuard>
  )
}
