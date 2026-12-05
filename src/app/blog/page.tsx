import type { Metadata } from 'next'
import Link from 'next/link'
import { PublicPageLayout } from '@/components/portal/PublicPageLayout'
import { db } from '@/lib/db'
import { absoluteUrl } from '@/lib/site'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Blog — 3 Boxes Jobs',
  description: 'Job-search tips, hiring playbooks and product updates from the 3 Boxes Jobs team.',
  alternates: { canonical: '/blog' },
  openGraph: { title: 'Blog — 3 Boxes Jobs', description: 'Job-search tips, hiring playbooks and product updates.', url: '/blog' },
}

function excerptOf(post: { excerpt: string | null; content: string }): string {
  if (post.excerpt?.trim()) return post.excerpt.trim()
  const plain = post.content.replace(/[#*\-]/g, ' ').replace(/\s+/g, ' ').trim()
  return plain.slice(0, 180) + (plain.length > 180 ? '…' : '')
}

export default async function BlogIndexPage() {
  let posts: Array<{ id: string; slug: string; title: string; excerpt: string | null; content: string; author: string | null; tags: string | null; createdAt: Date }> = []
  try {
    posts = await db.blogPost.findMany({ where: { published: true }, orderBy: { createdAt: 'desc' }, take: 50 })
  } catch {
    // list stays empty; an explanatory note renders below
  }

  return (
    <PublicPageLayout>
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">Blog</h1>
        <p className="mt-3 text-[15px] leading-7 text-slate-600">
          Job-search tips, hiring playbooks and product updates from the 3 Boxes Jobs team.
        </p>

        <div className="mt-8 space-y-5">
          {posts.length === 0 && (
            <p className="rounded-2xl bg-slate-50 p-6 text-sm text-slate-500">
              No posts published yet — new articles are on the way. Meanwhile, browse the latest{' '}
              <Link href="/find-jobs" className="font-semibold text-blue-700 hover:underline">live jobs</Link>.
            </p>
          )}
          {posts.map((post) => (
            <article key={post.id} className="rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-blue-300 sm:p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <time dateTime={post.createdAt.toISOString()}>{post.createdAt.toISOString().slice(0, 10)}</time>
                {post.author && <span>· {post.author}</span>}
                {post.tags?.split(',').filter(Boolean).slice(0, 4).map((tag) => (
                  <span key={tag} className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">{tag.trim()}</span>
                ))}
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-900">
                <Link href={`/blog/${post.slug}`} className="hover:text-blue-700">{post.title}</Link>
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{excerptOf(post)}</p>
              <Link href={`/blog/${post.slug}`} className="mt-3 inline-block text-sm font-semibold text-blue-700 hover:underline">
                Read article →
              </Link>
            </article>
          ))}
        </div>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Blog',
              name: '3 Boxes Jobs Blog',
              url: absoluteUrl('/blog'),
              blogPost: posts.slice(0, 20).map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: absoluteUrl(`/blog/${p.slug}`), datePublished: p.createdAt.toISOString() })),
            }),
          }}
        />
      </div>
    </PublicPageLayout>
  )
}
