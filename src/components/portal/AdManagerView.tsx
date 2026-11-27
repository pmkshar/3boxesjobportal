'use client'

import { apiFetch } from '@/lib/api-client'
import { useState, useEffect } from 'react'
import { useTheme } from '@/lib/theme'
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
  Plus, Search, Edit, Trash2, Loader2, CheckCircle2, XCircle, Save,
  Eye, BarChart3, MousePointer, Megaphone, Image, Calendar,
} from 'lucide-react'

interface Ad {
  id: string
  title: string
  type: string
  content?: string
  targetUrl?: string
  companyId?: string
  jobId?: string
  startDate: string
  endDate: string
  isActive: boolean
  impressions: number
  clicks: number
  createdAt: string
  updatedAt: string
}

interface AdStats {
  total: number; active: number; totalImpressions: number; totalClicks: number
}

const AD_TYPES = [
  { value: 'all', label: 'All Types' },
  { value: 'banner', label: 'Banner' },
  { value: 'featured_job', label: 'Featured Job' },
  { value: 'featured_company', label: 'Featured Company' },
  { value: 'sponsored_job', label: 'Sponsored Job' },
] as const

export function AdManagerView() {
  const { theme } = useTheme()
  const [ads, setAds] = useState<Ad[]>([])
  const [stats, setStats] = useState<AdStats>({ total: 0, active: 0, totalImpressions: 0, totalClicks: 0 })
  const [loading, setLoading] = useState(true)
  const [typeFilter, setTypeFilter] = useState('all')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingAd, setEditingAd] = useState<Ad | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null)

  const [form, setForm] = useState({
    title: '', type: 'banner', imageUrl: '', linkUrl: '', text: '',
    targetUrl: '', startDate: '', endDate: '', isActive: true,
  })

  const fetchAds = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (typeFilter !== 'all') params.set('type', typeFilter)
      const res = await apiFetch(`/api/admin/ads?${params}`)
      if (res.ok) {
        const data = await res.json()
        setAds(data.ads || [])
        setStats(data.stats || { total: 0, active: 0, totalImpressions: 0, totalClicks: 0 })
      }
    } catch (err) {
      console.error('Failed to fetch ads:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchAds() }, [typeFilter])

  const openCreate = () => {
    setEditingAd(null)
    setForm({ title: '', type: 'banner', imageUrl: '', linkUrl: '', text: '', targetUrl: '', startDate: new Date().toISOString().split('T')[0], endDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0], isActive: true })
    setDialogOpen(true)
  }

  const openEdit = (ad: Ad) => {
    setEditingAd(ad)
    let contentData: any = {}
    try { contentData = JSON.parse(ad.content || '{}') } catch {}
    setForm({
      title: ad.title, type: ad.type, imageUrl: contentData.imageUrl || '',
      linkUrl: contentData.linkUrl || '', text: contentData.text || '',
      targetUrl: ad.targetUrl || '',
      startDate: new Date(ad.startDate).toISOString().split('T')[0],
      endDate: new Date(ad.endDate).toISOString().split('T')[0],
      isActive: ad.isActive,
    })
    setDialogOpen(true)
  }

  const saveAd = async () => {
    if (!form.title || !form.startDate || !form.endDate) return
    setSaving(true)
    try {
      const contentJson = JSON.stringify({
        imageUrl: form.imageUrl, linkUrl: form.linkUrl, text: form.text,
      })

      if (editingAd) {
        const res = await apiFetch(`/api/admin/ads/${editingAd.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: form.title, type: form.type, content: contentJson,
            targetUrl: form.targetUrl || null,
            startDate: form.startDate, endDate: form.endDate, isActive: form.isActive,
          }),
        })
        if (res.ok) { setDialogOpen(false); fetchAds() }
      } else {
        const res = await apiFetch('/api/admin/ads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: form.title, type: form.type, content: contentJson,
            targetUrl: form.targetUrl || null,
            startDate: form.startDate, endDate: form.endDate, isActive: form.isActive,
          }),
        })
        if (res.ok) { setDialogOpen(false); fetchAds() }
      }
    } catch (err) {
      console.error('Failed to save ad:', err)
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (ad: Ad) => {
    try {
      const res = await apiFetch(`/api/admin/ads/${ad.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !ad.isActive }),
      })
      if (res.ok) fetchAds()
    } catch (err) {
      console.error('Failed to toggle ad:', err)
    }
  }

  const deleteAd = async (id: string) => {
    try {
      const res = await apiFetch(`/api/admin/ads/${id}`, { method: 'DELETE' })
      if (res.ok) { setDeleteConfirm(null); fetchAds() }
    } catch (err) {
      console.error('Failed to delete ad:', err)
    }
  }

  const typeLabel = (type: string) => AD_TYPES.find(t => t.value === type)?.label || type

  const ctr = (ad: Ad) => ad.impressions > 0 ? ((ad.clicks / ad.impressions) * 100).toFixed(2) : '0.00'

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0f172a]">Ad Manager</h2>
          <p className="text-sm text-[#66789C]">{stats.total} ads · {stats.active} active</p>
        </div>
        <Button className="text-white text-sm rounded-lg"
          style={{ backgroundColor: theme.primary }}
          onMouseEnter={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primaryHover }}
          onMouseLeave={(e) => { (e.target as HTMLElement).style.backgroundColor = theme.primary }}
          onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1" /> New Ad
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total Ads', value: stats.total, icon: Megaphone, color: theme.primary },
          { label: 'Active', value: stats.active, icon: CheckCircle2, color: '#014217' },
          { label: 'Impressions', value: stats.totalImpressions.toLocaleString(), icon: Eye, color: '#ea5703' },
          { label: 'Clicks', value: stats.totalClicks.toLocaleString(), icon: MousePointer, color: '#0D9488' },
        ].map(item => (
          <Card key={item.label} className="border-[#E4E8EC]">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: `${item.color}12`, color: item.color }}>
                <item.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs text-[#66789C]">{item.label}</p>
                <p className="text-sm font-bold text-[#0f172a]">{item.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filter */}
      <Card className="border-[#E4E8EC]">
        <CardContent className="p-4">
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-full sm:w-[200px] h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg">
              <SelectValue placeholder="Filter Type" />
            </SelectTrigger>
            <SelectContent>
              {AD_TYPES.map(t => (
                <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {/* Ads Table */}
      <Card className="border-[#E4E8EC]">
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin" style={{ color: theme.primary }} />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F9FAFB] hover:bg-[#F9FAFB]">
                    <TableHead className="text-xs font-semibold text-[#66789C]">Ad</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C]">Type</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C]">Status</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] hidden md:table-cell">Period</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] hidden md:table-cell">Impressions</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] hidden md:table-cell">Clicks</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] hidden lg:table-cell">CTR</TableHead>
                    <TableHead className="text-xs font-semibold text-[#66789C] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ads.map(ad => (
                    <TableRow key={ad.id} className="hover:bg-[#F9FAFB]">
                      <TableCell>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#0f172a] truncate max-w-[200px]">{ad.title}</p>
                          {ad.targetUrl && <p className="text-[10px] text-[#66789C] truncate max-w-[200px]">{ad.targetUrl}</p>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-[#E4E8EC] text-[#66789C]">
                          {typeLabel(ad.type)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {ad.isActive ? (
                          <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-emerald-50 text-emerald-700">Active</Badge>
                        ) : (
                          <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-gray-100 text-gray-600">Inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-[#66789C] whitespace-nowrap">
                        {new Date(ad.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - {new Date(ad.endDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-sm text-[#0f172a] font-medium">{ad.impressions.toLocaleString()}</TableCell>
                      <TableCell className="hidden md:table-cell text-sm text-[#0f172a] font-medium">{ad.clicks.toLocaleString()}</TableCell>
                      <TableCell className="hidden lg:table-cell text-sm text-[#014217] font-medium">{ctr(ad)}%</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => toggleActive(ad)} title={ad.isActive ? 'Deactivate' : 'Activate'}>
                            {ad.isActive ? <XCircle className="h-3.5 w-3.5 text-amber-500" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-[#66789C] hover:text-[#014217]" onClick={() => openEdit(ad)}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-[#66789C] hover:text-red-500" onClick={() => setDeleteConfirm(ad.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {ads.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-sm text-[#66789C]">
                        No ads found. Create your first ad!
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
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingAd ? 'Edit Ad' : 'Create Ad'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0f172a]">Title *</Label>
              <Input value={form.title} onChange={e => setForm(prev => ({ ...prev, title: e.target.value }))}
                placeholder="Ad title" className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">Type *</Label>
                <Select value={form.type} onValueChange={v => setForm(prev => ({ ...prev, type: v }))}>
                  <SelectTrigger className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AD_TYPES.filter(t => t.value !== 'all').map(t => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">Target URL</Label>
                <Input value={form.targetUrl} onChange={e => setForm(prev => ({ ...prev, targetUrl: e.target.value }))}
                  placeholder="https://..." className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0f172a]">Image URL</Label>
              <Input value={form.imageUrl} onChange={e => setForm(prev => ({ ...prev, imageUrl: e.target.value }))}
                placeholder="https://example.com/image.jpg" className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-[#0f172a]">Ad Text</Label>
              <Textarea value={form.text} onChange={e => setForm(prev => ({ ...prev, text: e.target.value }))}
                placeholder="Ad description text..." className="min-h-[60px] text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">Start Date *</Label>
                <Input type="date" value={form.startDate} onChange={e => setForm(prev => ({ ...prev, startDate: e.target.value }))}
                  className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-[#0f172a]">End Date *</Label>
                <Input type="date" value={form.endDate} onChange={e => setForm(prev => ({ ...prev, endDate: e.target.value }))}
                  className="h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg" />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Switch checked={form.isActive} onCheckedChange={v => setForm(prev => ({ ...prev, isActive: v }))} />
              <Label className="text-sm text-[#0f172a]">{form.isActive ? 'Active' : 'Inactive'}</Label>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="text-sm rounded-lg" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button className="text-white text-sm rounded-lg" disabled={saving || !form.title}
              style={{ backgroundColor: theme.primary }} onClick={saveAd}>
              {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
              {editingAd ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Ad?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-[#66789C]">This ad will be permanently deleted.</p>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="text-sm rounded-lg" onClick={() => setDeleteConfirm(null)}>Cancel</Button>
            <Button className="text-white text-sm rounded-lg" style={{ backgroundColor: '#DC2626' }}
              onClick={() => deleteConfirm && deleteAd(deleteConfirm)}>
              <Trash2 className="h-4 w-4 mr-1" /> Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
