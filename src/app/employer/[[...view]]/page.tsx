import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { RoleGuard } from '@/components/portal/RoleGuard'
import { CorporateDashboard } from '@/components/portal/CorporateDashboard'
import { EMPLOYER_ROLES, EMPLOYER_VIEWS } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Employer Dashboard',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

interface EmployerPageProps {
  params: Promise<{ view?: string[] }>
}

export default async function EmployerPage({ params }: EmployerPageProps) {
  const { view } = await params
  const section = view?.[0]
  if (section && !(EMPLOYER_VIEWS as readonly string[]).includes(section)) notFound()

  return (
    <RoleGuard allow={EMPLOYER_ROLES}>
      <CorporateDashboard />
    </RoleGuard>
  )
}
