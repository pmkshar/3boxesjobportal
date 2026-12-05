import type { Metadata } from 'next'
import { ContentPageView } from '@/components/site/ContentPageView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'About 3 Boxes Jobs — hiring in three boxes',
  description: '3 Boxes Jobs connects job seekers with verified employers — live vacancies, CV builder, AI-assisted screening and application tracking in one portal.',
  alternates: { canonical: '/about' },
  openGraph: { title: 'About 3 Boxes Jobs', description: 'The right person, the right role, the right employer — ticked quickly and fairly.', url: '/about' },
}

export default function AboutPage() {
  return <ContentPageView slug="about" />
}
