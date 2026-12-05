import type { Metadata } from 'next'
import { ContentPageView } from '@/components/site/ContentPageView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Privacy Policy — 3 Boxes Jobs',
  description: 'How 3 Boxes Jobs collects, uses and protects your personal data — profiles, applications, analytics and your rights.',
  alternates: { canonical: '/privacy-policy' },
  openGraph: { title: 'Privacy Policy — 3 Boxes Jobs', description: 'What we collect, how we use it, and what you control.', url: '/privacy-policy' },
}

export default function PrivacyPolicyPage() {
  return <ContentPageView slug="privacy-policy" />
}
