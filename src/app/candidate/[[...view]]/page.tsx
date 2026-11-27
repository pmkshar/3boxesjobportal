import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { RoleGuard } from '@/components/portal/RoleGuard'
import { JobSeekerDashboard } from '@/components/portal/JobSeekerDashboard'
import { CANDIDATE_ROLES, CANDIDATE_VIEWS } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Job Seeker Dashboard',
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

interface CandidatePageProps {
  params: Promise<{ view?: string[] }>
}

export default async function CandidatePage({ params }: CandidatePageProps) {
  const { view } = await params
  const section = view?.[0]
  if (section && !(CANDIDATE_VIEWS as readonly string[]).includes(section)) notFound()

  return (
    <RoleGuard allow={CANDIDATE_ROLES}>
      <JobSeekerDashboard />
    </RoleGuard>
  )
}
