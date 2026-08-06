'use client'

import { useState, useEffect, useMemo } from 'react'
import { useTheme } from '@/lib/theme'
import { useAuthStore } from '@/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Plus, Search, Edit, Trash2, Eye, Globe, FileText,
  Loader2, CheckCircle2, XCircle, Save, BookOpen, HelpCircle,
  GraduationCap, ScrollText, Shield,
} from 'lucide-react'

interface CMSAuthor {
  id: string; name: string; email: string
}

interface CMSPage {
  id: string
  slug: string
  title: string
  content: string
  type: string
  category?: string
  authorId?: string
  author?: CMSAuthor
  isPublished: boolean
  metaTitle?: string
  metaDescription?: string
  publishedAt?: string
  createdAt: string
  updatedAt: string
}

const PAGE_TYPES = [
  { value: 'all', label: 'All Types', icon: FileText },
  { value: 'page', label: 'Pages', icon: Globe },
  { value: 'blog', label: 'Blog Posts', icon: BookOpen },
  { value: 'faq', label: 'FAQ', icon: HelpCircle },
  { value: 'career_tip', label: 'Career Tips', icon: GraduationCap },
  { value: 'term', label: 'Terms', icon: ScrollText },
  { value: 'privacy', label: 'Privacy', icon: Shield },
] as const

function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim()
}

export function CmsView() {
  const { theme } = useTheme()
  const { user } = useAuthStore()
  const [pages, setPages] = useState<CMSPage[]>([])
  const [loading, setLoading] = useState(true)
  const [typeFilter, setTypeFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingPage, setEditingPage] = useState<CMSPage | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  const [form, setForm] = useState({
    title: '', slug: '', content: '', type: 'page',
    category: '', isPublished: false, metaTitle: '', metaDescription: '',
  })

  const fetchPages = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (typeFilter !== 'all') params.set('type', typeFilter)
      if (search) params.set('search', search)
      const res = await fetch(`/api/cms/pages?${params}`)
      if (res.ok) {
        const data = await res.json()
        setPages(data.pages || [])
      }
    } catch (err) {
      console.error('Failed to fetch pages:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchPages() }, [typeFilter])

  const openCreate = () => {
    setEditingPage(null)
    setForm({ title: '', slug: '', content: '', type: typeFilter !== 'all' ? typeFilter : 'page', category: '', isPublished: false, metaTitle: '', metaDescription: '' })
    setDialogOpen(true)
  }

  const openEdit = (page: CMSPage) => {
    setEditingPage(page)
    setForm({
      title: page.title, slug: page.slug, content: page.content, type: page.type,
      category: page.category || '', isPublished: page.isPublished,
      metaTitle: page.metaTitle || '', metaDescription: page.metaDescription || '',
    })
    setDialogOpen(true)
  }

  const handleTitleChange = (title: string) => {
    setForm(prev => ({ ...prev, title, slug: editingPage ? prev.slug : generateSlug(title) }))
  }

  const savePage = async () => {
    if (!form.title || !form.slug) return
    setSaving(true)
    try {
      if (editingPage) {
        const res = await fetch(`/api/cms/pages/${editingPage.slug}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: form.title, content: form.content, type: form.type,
            category: form.category || null, isPublished: form.isPublished,
            metaTitle: form.metaTitle || null, metaDescription: form.metaDescription || null,
          }),
        })
        if (res.ok) {
          setDialogOpen(false)
          fetchPages()
        }
      } else {
        const res = await fetch('/api/cms/pages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: form.slug, title: form.title, content: form.content, type: form.type,
            category: form.category || null, authorId: user?.id,
            isPublished: form.isPublished,
            metaTitle: form.metaTitle || null, metaDescription: form.metaDescription || null,
          }),
        })
        if (res.ok) {
          setDialogOpen(false)
          fetchPages()
        }
      }
    } catch (err) {
      console.error('Failed to save page:', err)
    } finally {
      setSaving(false)
    }
  }

  const togglePublish = async (page: CMSPage) => {
    try {
      const res = await fetch(`/api/cms/pages/${page.slug}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublished: !page.isPublished }),
      })
      if (res.ok) fetchPages()
    } catch (err) {
      console.error('Failed to toggle publish:', err)
    }
  }

  const deletePage = async (slug: string) => {
    try {
      const res = await fetch(`/api/cms/pages/${slug}`, { method: 'DELETE' })
      if (res.ok) {
        setDeleteConfirm(null)
        fetchPages()
      }
    } catch (err) {
      console.error('Failed to delete page:', err)
    }
  }

  const typeIcon = (type: string) => {
    const found = PAGE_TYPES.find(t => t.value === type)
    return found ? found.icon : FileText
  }

  const typeLabel = (type: string) => {
    const found = PAGE_TYPES.find(t => t.value === type)
    return found ? found.label : type
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0f172a]">Content Management</h2>
          <p className="text-sm text-[#66789C]">{pages.length} pages</p>
        </div>
        <Button className="text-white text-sm rounded-lg"
          style={{ backgroundColor: theme.primary }}
          onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
          onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primary }}
          onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1" /> New Page
        </Button>
      </div>

      {/* Filters */}
      <Card className="border-[#E4E8EC]">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#66789C]" />
              <Input placeholder="Search pages..." value={search} onChange={e => setSearch(e.target.value)}
                className="pl-10 h-9 bg-[#F9FAFB] border-[#E4E8EC] text-sm rounded-lg"
                onKeyDown={e => e.key === 'Enter' && fetchPages()} />
            </div>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-full sm:w-[180px] h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg">
                <SelectValue placeholder="Filter Type" />
              </SelectTrigger>
              <SelectContent>
                {PAGE_TYPES.map(t => (
                  <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Pages Table */}
      <Card className="border-[#E4E8EC]">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin" style={{ color: theme.primary }} />
              <span className="ml-2 text-sm text-[#66789C]">Loading pages...</span>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F9FAFB] hover:bg-[#F9FAFB]">
                    <TableHead className="text-xs font-semibold text-[#66789C]">Page</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C]">Type</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] hidden md:table-cell">Slug</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C]">Status</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] hidden lg:table-cell">Updated</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pages.map(page => {
                    const Icon = typeIcon(page.type)
                    return (
                      <TableRow key={page.id} className="hover:bg-[#F9FAFB]">
                        <TableCell>
                          <div className="flex items-center gap-2.5">
                            <div className="h-8 w-8 rounded-lg flex items-center justify-center flex-shrink-0"
                              style={{ backgroundColor: `${theme.primary}12`, color: theme.primary }}>
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#0f172a] truncate">{page.title}</p>
                              {page.category && <p className="text-[10px] text-[#66789C]">{page.category}</p>}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-[#E4E8EC] text-[#66789C]">
                            {typeLabel(page.type)}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-xs text-[#66789C] font-mono">{page.slug}</TableCell>
                        <TableCell>
                          {page.isPublished ? (
                            <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-emerald-50 text-emerald-700">
                              <CheckCircle2 className="h-3 w-3 mr-0.5" /> Published
                            </Badge>
                          ) : (
                            <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-amber-50 text-amber-700">
                              <XCircle className="h-3 w-3 mr-0.5" /> Draft
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-xs text-[#66789C]">
                          {new Date(page.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-[#66789C] hover:text-[#014217]"
                              onClick={() => togglePublish(page)} title={page.isPublished ? 'Unpublish' : 'Publish'}>
                              {page.isPublished ? <XCircle className="h-3.5 w-3.5 text-amber-500" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-[#66789C] hover:text-[#014217]"
                              onClick={() => openEdit(page)} title="Edit">
                              <Edit className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-[#66789C] hover:text-red-500"
                              onClick={() => setDeleteConfirm(page.slug)} title="Delete">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                  {pages.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-sm text-[#66789C]">
                        No pages found. Create your first page!
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingPage ? 'Edit Page' : 'Create New Page'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">Title *</Label>
                <Input value={form.title} onChange={e => handleTitleChange(e.target.value)}
                  placeholder="Page title" className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">Slug *</Label>
                <Input value={form.slug} onChange={e => setForm(prev => ({ ...prev, slug: e.target.value }))}
                  placeholder="page-url-slug" className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg font-mono" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">Type</Label>
                <Select value={form.type} onValueChange={v => setForm(prev => ({ ...prev, type: v }))}>
                  <SelectTrigger className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAGE_TYPES.filter(t => t.value !== 'all').map(t => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">Category</Label>
                <Input value={form.category} onChange={e => setForm(prev => ({ ...prev, category: e.target.value }))}
                  placeholder="Optional category" className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0f172a]">Content (Markdown)</Label>
              <Textarea value={form.content} onChange={e => setForm(prev => ({ ...prev, content: e.target.value }))}
                placeholder="Write your content in markdown..."
                className="min-h-[300px] text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg font-mono" />
            </div>

            {/* SEO Fields */}
            <div className="p-4 rounded-lg border border-[#E4E8EC] bg-[#F9FAFB] space-y-3">
              <p className="text-xs font-semibold text-[#0f172a]">SEO Settings</p>
              <div className="space-y-1.5">
                <Label className="text-[11px] text-[#66789C]">Meta Title</Label>
                <Input value={form.metaTitle} onChange={e => setForm(prev => ({ ...prev, metaTitle: e.target.value }))}
                  placeholder="SEO title" className="h-8 text-xs bg-white border-[#E4E8EC] rounded-lg" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[11px] text-[#66789C]">Meta Description</Label>
                <Textarea value={form.metaDescription} onChange={e => setForm(prev => ({ ...prev, metaDescription: e.target.value }))}
                  placeholder="SEO description" className="min-h-[60px] text-xs bg-white border-[#E4E8EC] rounded-lg" />
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Switch checked={form.isPublished} onCheckedChange={v => setForm(prev => ({ ...prev, isPublished: v }))} />
              <Label className="text-sm text-[#0f172a]">{form.isPublished ? 'Published' : 'Draft'}</Label>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="text-sm rounded-lg" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button className="text-white text-sm rounded-lg" disabled={saving || !form.title || !form.slug}
              style={{ backgroundColor: theme.primary }}
              onClick={savePage}>
              {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
              {editingPage ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Page?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-[#66789C]">This action cannot be undone. The page and all its content will be permanently deleted.</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="text-sm rounded-lg" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
            <Button className="text-white text-sm rounded-lg" style={{ backgroundColor: '#DC2626' }}
              onClick={() => deleteConfirm && deletePage(deleteConfirm)}>
              <Trash2 className="h-4 w-4 mr-1" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
