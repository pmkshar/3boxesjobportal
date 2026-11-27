import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { RoleGuard } from '@/components/portal/RoleGuard'
import { RecruiterDashboard } from '@/components/portal/RecruiterDashboard'
import { RECRUITER_ROLES, RECRUITER_VIEWS } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Recruiter Dashboard',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

interface RecruiterPageProps {
  params: Promise<{ view?: string[] }>
}

export default async function RecruiterPage({ params }: RecruiterPageProps) {
  const { view } = await params
  const section = view?.[0]
  if (section && !(RECRUITER_VIEWS as readonly string[]).includes(section)) notFound()

  return (
    <RoleGuard allow={RECRUITER_ROLES}>
      <RecruiterDashboard />
    </RoleGuard>
  )
}
