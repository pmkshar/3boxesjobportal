import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/db'
import { SITE_NAME, absoluteUrl } from '@/lib/site'

// Public, indexable page of one job (/jobs/<id>) — linked from the job list and the sitemap.
export const dynamic = 'force-dynamic'

interface JobPageProps {
  params: Promise<{ id: string }>
}

const jobSelect = {
  title: true,
  description: true,
  requirements: true,
  jobType: true,
  isRemote: true,
  location: true,
  salaryMin: true,
  salaryMax: true,
  salaryCurrency: true,
  experienceMin: true,
  experienceMax: true,
  skills: true,
  postedDate: true,
  closingDate: true,
  corporate: { select: { companyName: true, industry: true, location: true, isVerified: true } },
} as const

async function loadJob(id: string) {
  try {
    return await db.job.findFirst({ where: { id, status: 'ACTIVE' }, select: jobSelect })
  } catch (error) {
    console.error('[jobs/[id]] Could not load the job:', error)
    return null
  }
}

export async function generateMetadata({ params }: JobPageProps): Promise<Metadata> {
  const { id } = await params
  const job = await loadJob(id)
  if (!job) return { title: 'Job not found', robots: { index: false, follow: false } }
  const where = job.isRemote ? 'Remote' : job.location || 'India'
  return {
    title: `${job.title} at ${job.corporate.companyName}`,
    description: `Apply for ${job.title} at ${job.corporate.companyName} (${where}). ${SITE_NAME} — jobs across India with AI-powered matching.`,
    alternates: { canonical: absoluteUrl(`/jobs/${id}`) },
    robots: { index: true, follow: true },
    openGraph: { title: `${job.title} at ${job.corporate.companyName}`, type: 'website', url: absoluteUrl(`/jobs/${id}`) },
  }
}

export default async function JobPage({ params }: JobPageProps) {
  const { id } = await params
  const job = await loadJob(id)
  if (!job) notFound()

  const hasSalary = job.salaryMin !== null || job.salaryMax !== null
  const money = (value: number) => value.toLocaleString('en-IN')
  const salary = hasSalary
    ? `${job.salaryCurrency} ${job.salaryMin !== null && job.salaryMax !== null ? `${money(job.salaryMin)} – ${money(job.salaryMax)}` : money(job.salaryMin ?? job.salaryMax ?? 0)}`
    : 'Not disclosed'
  const experience = job.experienceMin !== null || job.experienceMax !== null
    ? `${job.experienceMin ?? 0}–${job.experienceMax ?? job.experienceMin ?? 0} years`
    : 'Any experience'
  const skills = (job.skills || '').split(',').map((skill) => skill.trim()).filter(Boolean)
  const applyHref = `/login?next=${encodeURIComponent('/candidate/jobs')}`

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description,
    datePosted: job.postedDate.toISOString(),
    ...(job.closingDate ? { validThrough: job.closingDate.toISOString() } : {}),
    employmentType: job.jobType.replace(/-/g, '_').toUpperCase(),
    directApply: true,
    hiringOrganization: { '@type': 'Organization', name: job.corporate.companyName },
    ...(job.isRemote
      ? { jobLocationType: 'TELECOMMUTE' }
      : job.location
        ? { jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.location, addressCountry: 'IN' } } }
        : {}),
    ...(hasSalary
      ? {
          baseSalary: {
            '@type': 'MonetaryAmount',
            currency: job.salaryCurrency,
            value: { '@type': 'QuantitativeValue', minValue: job.salaryMin ?? job.salaryMax, maxValue: job.salaryMax ?? job.salaryMin, unitText: 'YEAR' },
          },
        }
      : {}),
  }

  return (
    <div className="min-h-screen bg-[#F6F9FB]">
      <header className="sticky top-0 z-10 border-b border-[#E4E7F0] bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="text-lg font-bold text-[#0E0E23]">{SITE_NAME}</Link>
          <nav className="flex items-center gap-4 text-sm font-medium text-[#0E0E23]">
            <Link href="/find-jobs" className="hover:underline">Find Jobs</Link>
            <Link href="/login" className="hover:underline">Login</Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div className="rounded-2xl border border-[#E4E7F0] bg-white p-6 sm:p-8">
          <p className="text-sm font-medium text-[#7F839A]">{job.corporate.companyName}{job.corporate.industry ? ` · ${job.corporate.industry}` : ''}{job.corporate.isVerified ? ' · Verified company' : ''}</p>
          <h1 className="mt-2 text-2xl font-bold text-[#0E0E23] sm:text-3xl">{job.title}</h1>
          <div className="mt-4 flex flex-wrap gap-2 text-sm">
            {[job.isRemote ? 'Remote' : job.location || 'Location not specified', humanJobType(job.jobType), `Posted ${job.postedDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`].map((item) => (
              <span key={item} className="rounded-full bg-[#0E0E23]/10 px-3 py-1 font-medium text-[#0E0E23]">{item}</span>
            ))}
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href={applyHref} className="inline-flex items-center justify-center rounded-lg bg-[#0E0E23] px-6 py-3 text-sm font-semibold text-white hover:bg-[#4d7cff]">
              Sign in to apply
            </Link>
            <Link href="/find-jobs" className="inline-flex items-center justify-center rounded-lg border border-[#E4E7F0] px-6 py-3 text-sm font-semibold text-[#0E0E23] hover:bg-[#0E0E23]/10">
              Browse all jobs
            </Link>
          </div>
        </div>

        <section className="rounded-2xl border border-[#E4E7F0] bg-white p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-[#0E0E23]">Job description</h2>
          <p className="mt-3 whitespace-pre-line text-sm leading-7 text-[#0E0E23]">{job.description}</p>
          {job.requirements && (
            <>
              <h2 className="mt-6 text-lg font-semibold text-[#0E0E23]">Requirements</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-7 text-[#0E0E23]">{job.requirements}</p>
            </>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          {[
            { label: 'Salary', value: salary },
            { label: 'Experience', value: experience },
          ].map((item) => (
            <div key={item.label} className="rounded-2xl border border-[#E4E7F0] bg-white p-6">
              <p className="text-xs font-medium uppercase tracking-wide text-[#7F839A]">{item.label}</p>
              <p className="mt-2 text-base font-semibold text-[#0E0E23]">{item.value}</p>
            </div>
          ))}
          {skills.length > 0 && (
            <div className="rounded-2xl border border-[#E4E7F0] bg-white p-6 sm:col-span-2">
              <p className="text-xs font-medium uppercase tracking-wide text-[#7F839A]">Skills</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {skills.map((skill) => <span key={skill} className="rounded-full border border-[#E4E7F0] px-3 py-1 text-sm text-[#0E0E23]">{skill}</span>)}
              </div>
            </div>
          )}
        </section>

        {job.closingDate && (
          <p className="text-sm text-[#7F839A]">Applications close on {job.closingDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>
        )}
      </main>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </div>
  )
}

function humanJobType(value: string): string {
  return value.replace(/-/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}
