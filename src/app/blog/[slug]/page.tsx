import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { db } from '@/lib/db'
import { parseBlocks } from '@/lib/pages'
import { PublicPageLayout } from '@/components/portal/PublicPageLayout'
import { absoluteUrl } from '@/lib/site'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  try {
    const post = await db.blogPost.findUnique({ where: { slug: slug.toLowerCase() } })
    if (!post || !post.published) return { title: 'Post not found — 3 Boxes Jobs' }
    const description = post.excerpt?.trim() || post.content.replace(/[#*\-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150)
    return {
      title: `${post.title} — 3 Boxes Jobs`,
      description,
      alternates: { canonical: `/blog/${post.slug}` },
      openGraph: { type: 'article', title: post.title, description, url: `/blog/${post.slug}`, publishedTime: post.createdAt.toISOString() },
    }
  } catch {
    return { title: 'Blog — 3 Boxes Jobs' }
  }
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params
  let post: { id: string; slug: string; title: string; excerpt: string | null; content: string; author: string | null; tags: string | null; published: boolean; createdAt: Date } | null = null
  try {
    post = await db.blogPost.findUnique({ where: { slug: decodeURIComponent(slug).toLowerCase() } })
  } catch {
    post = null
  }
  if (!post || !post.published) notFound()

  const blocks = parseBlocks(post.content)

  return (
    <PublicPageLayout>
      <article className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <Link href="/blog" className="text-sm font-semibold text-blue-700 hover:underline">← All articles</Link>
        <h1 className="mt-4 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">{post.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <time dateTime={post.createdAt.toISOString()}>{post.createdAt.toISOString().slice(0, 10)}</time>
          {post.author && <span>· {post.author}</span>}
          {post.tags?.split(',').filter(Boolean).slice(0, 4).map((tag) => (
            <span key={tag} className="rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">{tag.trim()}</span>
          ))}
        </div>

        <div className="mt-8 space-y-4 text-[15px] leading-7 text-slate-700">
          {blocks.map((block, i) => {
            if (block.kind === 'h1') return <h2 key={i} className="pt-4 text-xl font-bold text-slate-900">{block.text}</h2>
            if (block.kind === 'h2') return <h3 key={i} className="pt-4 text-lg font-bold text-slate-900">{block.text}</h3>
            if (block.kind === 'h3') return <h4 key={i} className="pt-2 font-semibold text-slate-900">{block.text}</h4>
            if (block.kind === 'li') {
              return (
                <p key={i} className="flex gap-2 pl-1">
                  <span aria-hidden className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span>{block.text}</span>
                </p>
              )
            }
            return <p key={i}>{block.text}</p>
          })}
        </div>

        <div className="mt-10 rounded-2xl bg-blue-50 p-5 text-sm text-blue-900">
          Ready to apply? <Link href="/find-jobs" className="font-bold underline">Browse live jobs</Link> on 3 Boxes Jobs.
        </div>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'BlogPosting',
              headline: post.title,
              datePublished: post.createdAt.toISOString(),
              author: { '@type': 'Organization', name: post.author || '3 Boxes Jobs' },
              url: absoluteUrl(`/blog/${post.slug}`),
            }),
          }}
        />
      </article>
    </PublicPageLayout>
  )
}
