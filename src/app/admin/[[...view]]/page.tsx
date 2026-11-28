import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { RoleGuard } from '@/components/portal/RoleGuard'
import { AdminDashboard } from '@/components/portal/AdminDashboard'
import { ADMIN_ROLES, ADMIN_ROOT_SECTIONS } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Admin',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

interface AdminPageProps {
  params: Promise<{ view?: string[] }>
}

export default async function AdminPage({ params }: AdminPageProps) {
  const { view } = await params
  const section = view?.[0]

  if (section) {
    // Admin sections now live at the site root (/users, /analytics, …).
    // Old links (emails, bookmarks, notifications) are redirected to the new URLs.
    if (!(ADMIN_ROOT_SECTIONS as readonly string[]).includes(section)) notFound()
    redirect(`/${section}`)
  }

  return (
    <RoleGuard allow={ADMIN_ROLES}>
      <AdminDashboard />
    </RoleGuard>
  )
}
