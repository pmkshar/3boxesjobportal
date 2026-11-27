import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { RoleGuard } from '@/components/portal/RoleGuard'
import { AdminDashboard } from '@/components/portal/AdminDashboard'
import { ADMIN_ROLES, ADMIN_VIEWS } from '@/lib/routes'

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
  // Unknown sections get a real 404 instead of silently showing the dashboard.
  if (section && !(ADMIN_VIEWS as readonly string[]).includes(section)) notFound()

  return (
    <RoleGuard allow={ADMIN_ROLES}>
      <AdminDashboard />
    </RoleGuard>
  )
}
