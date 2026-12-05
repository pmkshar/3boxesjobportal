import type { Metadata } from 'next'
import { ContentPageView } from '@/components/site/ContentPageView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Terms of Service — 3 Boxes Jobs',
  description: 'The rules for using 3 Boxes Jobs — accounts, job postings, applications, conduct and liability, in plain language.',
  alternates: { canonical: '/terms' },
  openGraph: { title: 'Terms of Service — 3 Boxes Jobs', description: 'Plain-language rules for using the portal.', url: '/terms' },
}

export default function TermsPage() {
  return <ContentPageView slug="terms" />
}
