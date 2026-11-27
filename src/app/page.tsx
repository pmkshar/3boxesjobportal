import { PublicPageLayout } from '@/components/portal/PublicPageLayout'
import { HomePage } from '@/components/portal/HomePage'
import { buildMetadata } from '@/lib/seo'

export const metadata = buildMetadata({
  title: 'AI-Powered Job Portal — Jobs in India for Job Seekers, Employers & Recruiters',
  description:
    "Search and apply to jobs across India with AI-powered matching, an ATS-friendly resume builder, AI mock interviews and skill gap analysis. Free for job seekers, employers and recruiters.",
  path: '/',
})

/** Public home page. Signed-in areas live under /candidate, /employer, /recruiter and /admin. */
export default function Home() {
  return (
    <PublicPageLayout>
      <HomePage />
    </PublicPageLayout>
  )
}
