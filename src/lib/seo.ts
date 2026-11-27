import type { Metadata } from 'next'
import { SITE_DESCRIPTION, SITE_NAME, absoluteUrl } from './site'

/** 1200×630 social preview image (see scripts/make-og-image.py). */
export const OG_IMAGE = '/og-image.png'

type BuildMetadataOptions = {
  title: string
  description: string
  /** Site-relative path used for the canonical URL (starts with "/"). */
  path?: string
  /** Extra site-relative or absolute image URLs for social previews. */
  images?: string[]
  noIndex?: boolean
  type?: 'website' | 'article'
}

const TWITTER_HANDLE: string | undefined = undefined

/**
 * Per-page metadata with matching canonical, Open Graph and Twitter cards.
 * The root layout only supplies defaults (title template, site name), so every
 * public page calls this with its own path — otherwise every canonical would point at "/".
 */
export function buildMetadata({ title, description, path = '/', images, noIndex = false, type = 'website' }: BuildMetadataOptions): Metadata {
  const ogImages = (images && images.length ? images : [OG_IMAGE]).map(image => absoluteUrl(image))
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 },
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: 'en_IN',
      type,
      images: ogImages,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ogImages,
      ...(TWITTER_HANDLE ? { site: TWITTER_HANDLE } : {}),
    },
  }
}

/** Organization + WebSite structured data rendered once in the root layout. */
export function organizationJsonLd() {
  const siteUrl = absoluteUrl('/')
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${siteUrl}/#organization`,
        name: SITE_NAME,
        url: siteUrl,
        logo: absoluteUrl('/icons/icon-512x512.png'),
        description: SITE_DESCRIPTION,
      },
      {
        '@type': 'WebSite',
        '@id': `${siteUrl}/#website`,
        url: siteUrl,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        publisher: { '@id': `${siteUrl}/#organization` },
        inLanguage: 'en-IN',
        potentialAction: {
          '@type': 'SearchAction',
          target: { '@type': 'EntryPoint', urlTemplate: `${siteUrl}/find-jobs?search={search_term_string}` },
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  }
}

/** JSON-LD for a public job page (schema.org/JobPosting). Only fields present in the record are emitted. */
export function jobPostingJsonLd(job: Record<string, any>) {
  const company = job.corporate || {}
  const employmentTypes: Record<string, string> = {
    'full-time': 'FULL_TIME',
    'part-time': 'PART_TIME',
    contract: 'CONTRACTOR',
    internship: 'INTERN',
    remote: 'FULL_TIME',
  }
  const jsonLd: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description || '',
    datePosted: job.postedDate ? new Date(job.postedDate).toISOString() : undefined,
    validThrough: job.closingDate ? new Date(job.closingDate).toISOString() : undefined,
    employmentType: employmentTypes[(job.jobType || '').toLowerCase()] || 'FULL_TIME',
    directApply: true,
    hiringOrganization: {
      '@type': 'Organization',
      name: company.companyName || SITE_NAME,
      url: company.website || undefined,
      logo: company.companyLogo ? absoluteUrl(company.companyLogo) : absoluteUrl('/icons/icon-512x512.png'),
    },
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        addressLocality: job.location || 'India',
        addressCountry: 'IN',
      },
    },
  }
  if (job.isRemote) jsonLd.jobLocationType = 'TELECOMMUTE'
  if (job.salaryMin || job.salaryMax) {
    jsonLd.baseSalary = {
      '@type': 'MonetaryAmount',
      currency: 'INR',
      value: {
        '@type': 'QuantitativeValue',
        minValue: job.salaryMin || job.salaryMax,
        maxValue: job.salaryMax || job.salaryMin,
        unitText: 'MONTH',
      },
    }
  }
  if (job.experienceMin || job.experienceMax) {
    jsonLd.experienceRequirements = {
      '@type': 'OccupationalExperienceRequirements',
      experienceMonths: Math.round(((job.experienceMin || 0) + (job.experienceMax || job.experienceMin || 0)) / 2 * 12),
    }
  }
  if (job.skills) {
    jsonLd.skills = job.skills
  }
  return JSON.parse(JSON.stringify(jsonLd))
}
