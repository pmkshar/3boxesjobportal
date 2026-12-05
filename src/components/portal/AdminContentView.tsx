'use client'

/**
 * Admin → "Pages & Blog" — edits the dynamic content pages (About / Privacy /
 * Terms), manages blog posts and reads the Contact-page enquiries.
 */

import { useCallback, useEffect, useState } from 'react'
import { Loader2, Plus, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api-client'

type Tab = 'pages' | 'blog' | 'enquiries'

interface SitePage { id: string; slug: string; title: string; content: string; metaDescription: string | null; published: boolean }
interface BlogPost { id: string; slug: string; title: string; excerpt: string | null; content: string; author: string | null; tags: string | null; published: boolean; createdAt: string }
interface Enquiry { id: string; name: string; email: string; phone: string | null; subject: string | null; message: string; createdAt: string }

const KNOWN_SUGGESTIONS = ['about', 'contact', 'privacy-policy', 'terms']

const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      {children}
    </label>
  )
}

export function AdminContentView() {
  const [tab, setTab] = useState<Tab>('pages')
  const [loading, setLoading] = useState(true)
  const [pages, setPages] = useState<SitePage[]>([])
  const [posts, setPosts] = useState<BlogPost[]>([])
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])

  // Page editor state
  const [editingPage, setEditingPage] = useState<SitePage | null>(null)
  const [pageBusy, setPageBusy] = useState(false)
  // Blog editor state
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null)
  const [postBusy, setPostBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [pagesRes, blogRes, enquiriesRes] = await Promise.all([
        apiFetch('/api/pages'),
        apiFetch('/api/blog'),
        apiFetch('/api/enquiries'),
      ])
      if (pagesRes.ok) setPages((await pagesRes.json()).pages ?? [])
      if (blogRes.ok) {
        const data = await blogRes.json()
        setPosts(data.posts ?? [])
      }
      if (enquiriesRes.ok) setEnquiries((await enquiriesRes.json()).enquiries ?? [])
    } catch {
      toast.error('Could not load content — try again')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function savePage() {
    if (!editingPage) return
    setPageBusy(true)
    try {
      const res = await apiFetch('/api/pages', {
        method: 'PUT',
        body: JSON.stringify({
          slug: editingPage.slug,
          title: editingPage.title,
          content: editingPage.content,
          metaDescription: editingPage.metaDescription ?? '',
          published: editingPage.published,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Save failed')
      toast.success(`Saved "${editingPage.slug}" — live on the site`)
      setEditingPage(null)
      load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setPageBusy(false)
    }
  }

  async function savePost() {
    if (!editingPost) return
    setPostBusy(true)
    try {
      const isNew = posts.every((p) => p.id !== editingPost.id)
      const res = await apiFetch(isNew ? '/api/blog' : '/api/blog', {
        method: isNew ? 'POST' : 'PUT',
        body: JSON.stringify(isNew
          ? { title: editingPost.title, slug: editingPost.slug, excerpt: editingPost.excerpt ?? '', content: editingPost.content, author: editingPost.author ?? '', tags: editingPost.tags ?? '', published: editingPost.published }
          : { id: editingPost.id, title: editingPost.title, excerpt: editingPost.excerpt ?? '', content: editingPost.content, author: editingPost.author ?? '', tags: editingPost.tags ?? '', published: editingPost.published }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Save failed')
      toast.success(isNew ? 'Post published' : 'Post updated')
      setEditingPost(null)
      load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setPostBusy(false)
    }
  }

  async function deletePost(post: BlogPost) {
    if (!window.confirm(`Delete "${post.title}"?`)) return
    const res = await apiFetch(`/api/blog?id=${encodeURIComponent(post.id)}`, { method: 'DELETE' })
    if (res.ok) { toast.success('Post deleted'); load() } else toast.error('Could not delete the post')
  }

  const tabs: Array<{ id: Tab; label: string; badge?: number }> = [
    { id: 'pages', label: 'Pages', badge: pages.length },
    { id: 'blog', label: 'Blog', badge: posts.length },
    { id: 'enquiries', label: 'Enquiries', badge: enquiries.filter((e) => e.message).length },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-black text-slate-900">Pages & Blog</h1>
        <p className="text-sm text-slate-500">Edit the public pages, publish articles and read contact enquiries — changes go live instantly.</p>
      </div>

      <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${tab === t.id ? 'bg-blue-700 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
          >
            {t.label}{typeof t.badge === 'number' ? ` (${t.badge})` : ''}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-14 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
        </div>
      ) : tab === 'pages' ? (
        editingPage ? (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Slug (URL, e.g. about)">
                <input className={inputClass} value={editingPage.slug} onChange={(e) => setEditingPage({ ...editingPage, slug: e.target.value })} />
              </Field>
              <Field label="Title">
                <input className={inputClass} value={editingPage.title} onChange={(e) => setEditingPage({ ...editingPage, title: e.target.value })} />
              </Field>
            </div>
            <Field label="Meta description (SEO)">
              <input className={inputClass} value={editingPage.metaDescription ?? ''} onChange={(e) => setEditingPage({ ...editingPage, metaDescription: e.target.value })} maxLength={300} />
            </Field>
            <Field label="Content (# heading, ## subheading, - bullet)">
              <textarea rows={16} className={`${inputClass} font-mono text-xs leading-5`} value={editingPage.content} onChange={(e) => setEditingPage({ ...editingPage, content: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={editingPage.published} onChange={(e) => setEditingPage({ ...editingPage, published: e.target.checked })} />
              Published
            </label>
            <div className="flex gap-2">
              <button onClick={savePage} disabled={pageBusy} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                {pageBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save page
              </button>
              <button onClick={() => setEditingPage(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Cancel</button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <p className="text-sm font-bold text-slate-700">Content pages</p>
              <button
                onClick={() => setEditingPage({ id: '', slug: KNOWN_SUGGESTIONS.find((s) => !pages.some((p) => p.slug === s)) ?? 'new-page', title: '', content: '', metaDescription: '', published: true })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" /> New page
              </button>
            </div>
            <ul className="divide-y divide-slate-100">
              {pages.map((page) => (
                <li key={page.id} className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{page.title}</p>
                    <p className="text-xs text-slate-400">/{page.slug}{page.published ? '' : ' · draft'}</p>
                  </div>
                  <button onClick={() => setEditingPage(page)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">Edit</button>
                </li>
              ))}
              {pages.length === 0 && <li className="px-4 py-4 text-xs text-slate-400">No pages yet — open /about, /privacy-policy or /terms once and they will appear here.</li>}
            </ul>
          </div>
        )
      ) : tab === 'blog' ? (
        editingPost ? (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Title">
                <input className={inputClass} value={editingPost.title} onChange={(e) => setEditingPost({ ...editingPost, title: e.target.value })} />
              </Field>
              <Field label="Slug (blank = from title)">
                <input className={inputClass} value={editingPost.slug} onChange={(e) => setEditingPost({ ...editingPost, slug: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Excerpt (SEO + list preview)">
                <input className={inputClass} maxLength={300} value={editingPost.excerpt ?? ''} onChange={(e) => setEditingPost({ ...editingPost, excerpt: e.target.value })} />
              </Field>
              <Field label="Tags (comma separated)">
                <input className={inputClass} value={editingPost.tags ?? ''} onChange={(e) => setEditingPost({ ...editingPost, tags: e.target.value })} />
              </Field>
            </div>
            <Field label="Content (# heading, ## subheading, - bullet)">
              <textarea rows={14} className={`${inputClass} font-mono text-xs leading-5`} value={editingPost.content} onChange={(e) => setEditingPost({ ...editingPost, content: e.target.value })} />
            </Field>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={editingPost.published} onChange={(e) => setEditingPost({ ...editingPost, published: e.target.checked })} />
                Published
              </label>
              <div className="flex gap-2">
                <button onClick={savePost} disabled={postBusy} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50">
                  {postBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save post
                </button>
                <button onClick={() => setEditingPost(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">Cancel</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <p className="text-sm font-bold text-slate-700">Blog posts</p>
              <button
                onClick={() => setEditingPost({ id: '', slug: '', title: '', excerpt: '', content: '', author: '3 Boxes Jobs', tags: '', published: true, createdAt: '' })}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-800"
              >
                <Plus className="h-3.5 w-3.5" /> New post
              </button>
            </div>
            <ul className="divide-y divide-slate-100">
              {posts.map((post) => (
                <li key={post.id} className="flex items-center justify-between px-4 py-3">
                  <div className="min-w-0 pr-3">
                    <p className="truncate text-sm font-semibold text-slate-800">{post.title}</p>
                    <p className="text-xs text-slate-400">/blog/{post.slug} · {post.createdAt.slice(0, 10)}{post.published ? '' : ' · draft'}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button onClick={() => setEditingPost(post)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50">Edit</button>
                    <button onClick={() => deletePost(post)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600 hover:bg-red-50">
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </li>
              ))}
              {posts.length === 0 && <li className="px-4 py-4 text-xs text-slate-400">No posts yet — write the first article.</li>}
            </ul>
          </div>
        )
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white">
          <p className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-700">Contact-page enquiries</p>
          <ul className="divide-y divide-slate-100">
            {enquiries.map((enquiry) => (
              <li key={enquiry.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-bold text-slate-700">{enquiry.name}</span>
                  <a href={`mailto:${enquiry.email}`} className="font-semibold text-blue-700 hover:underline">{enquiry.email}</a>
                  {enquiry.phone && <span>· {enquiry.phone}</span>}
                  <span>· {enquiry.createdAt.slice(0, 16).replace('T', ' ')}</span>
                </div>
                {enquiry.subject && <p className="mt-1 text-sm font-semibold text-slate-800">{enquiry.subject}</p>}
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{enquiry.message}</p>
              </li>
            ))}
            {enquiries.length === 0 && <li className="px-4 py-4 text-xs text-slate-400">No enquiries yet.</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
