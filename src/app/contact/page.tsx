import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicPageLayout } from '@/components/portal/PublicPageLayout'
import { EnquiryForm } from '@/components/site/EnquiryForm'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Contact 3 Boxes Jobs — we reply to every enquiry',
  description: 'Questions about jobs, hiring or partnerships? Send the 3 Boxes Jobs team an enquiry — every message is answered, usually within one working day.',
  alternates: { canonical: '/contact' },
  openGraph: { title: 'Contact 3 Boxes Jobs', description: 'Every enquiry is answered by our team.', url: '/contact' },
}

export default function ContactPage() {
  return (
    <PublicPageLayout>
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">Contact us</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-slate-600">
          Whether you are a job seeker stuck on an application, an employer setting up your first posting, or a partner
          with a proposal — send it here. Every enquiry lands directly with our team and is answered, usually within one
          working day.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Job seekers</p>
            <p className="mt-1 text-sm text-slate-600">Applications, CV help, account access</p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Employers</p>
            <p className="mt-1 text-sm text-slate-600">Posting jobs, screening, pricing</p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Everything else</p>
            <p className="mt-1 text-sm text-slate-600">Partnerships, press, feedback</p>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <h2 className="text-lg font-bold text-slate-900">Send an enquiry</h2>
          <p className="mb-5 mt-1 text-sm text-slate-500">Fields marked * are required.</p>
          <EnquiryForm />
        </div>

        <p className="mt-8 text-sm text-slate-500">
          Looking for policies? Read our <Link href="/privacy-policy" className="font-semibold text-blue-700 hover:underline">privacy policy</Link> and{' '}
          <Link href="/terms" className="font-semibold text-blue-700 hover:underline">terms of service</Link>.
        </p>
      </div>
    </PublicPageLayout>
  )
}
