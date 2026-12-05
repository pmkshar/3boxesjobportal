import Link from 'next/link'
import { PublicPageLayout } from '@/components/portal/PublicPageLayout'
import { getOrSeedPage, parseBlocks } from '@/lib/pages'

/** Inline code spans and **bold** are the only emphasis used in seeded copy. */
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={i} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong>
      : part,
  )
}

/** Public renderer for a database-backed content page (About / Privacy / Terms). */
export async function ContentPageView({ slug, updatedAt }: { slug: string; updatedAt?: Date }) {
  const page = await getOrSeedPage(slug)
  const blocks = page ? parseBlocks(page.content) : []

  return (
    <PublicPageLayout>
      <article className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-black tracking-tight text-slate-900 sm:text-4xl">{page?.title ?? 'Page'}</h1>
        <p className="mt-2 text-xs text-slate-400">
          3 Boxes Jobs{updatedAt ? ` · updated ${updatedAt.toISOString().slice(0, 10)}` : ''}
        </p>
        <div className="mt-8 space-y-4 text-[15px] leading-7 text-slate-600">
          {blocks.length === 0 && (
            <p className="rounded-xl bg-amber-50 p-4 text-amber-700">This page is being prepared — check back shortly.</p>
          )}
          {blocks.map((block, i) => {
            if (block.kind === 'h1') return <h2 key={i} className="pt-4 text-xl font-bold text-slate-900">{renderInline(block.text)}</h2>
            if (block.kind === 'h2') return <h3 key={i} className="pt-4 text-lg font-bold text-slate-900">{renderInline(block.text)}</h3>
            if (block.kind === 'h3') return <h4 key={i} className="pt-2 font-semibold text-slate-900">{renderInline(block.text)}</h4>
            if (block.kind === 'li') {
              return (
                <p key={i} className="flex gap-2 pl-1">
                  <span aria-hidden className="mt-[0.55rem] h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span>{renderInline(block.text)}</span>
                </p>
              )
            }
            return <p key={i}>{renderInline(block.text)}</p>
          })}
        </div>
        <div className="mt-10 rounded-2xl bg-slate-50 p-5 text-sm text-slate-600">
          Questions? <Link href="/contact" className="font-semibold text-blue-700 hover:underline">Send us an enquiry</Link> — every message is answered.
        </div>
      </article>
    </PublicPageLayout>
  )
}
