'use client'

import { apiFetch } from '@/lib/api-client'
import { toast } from 'sonner'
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
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  Search, Filter, CheckCircle2, XCircle, Mail, Globe, Phone,
  Building2, Users, Calendar, MapPin, ExternalLink, Loader2,
  MessageSquare, Clock, Trash2,
} from 'lucide-react'

interface CompanyUser {
  id: string; name: string; email: string; phone?: string; avatar?: string; createdAt: string
}

interface Company {
  id: string
  userId: string
  companyName: string
  companyLogo?: string
  industry?: string
  companySize?: string
  website?: string
  description?: string
  location?: string
  foundedYear?: number
  linkedInUrl?: string
  contactEmail?: string
  contactPhone?: string
  isVerified: boolean
  verificationStatus?: string
  createdAt: string
  updatedAt: string
  user: CompanyUser | null
  jobs: { id: string; title: string; status: string }[]
}

interface CompanyStats {
  total: number; pending: number; verified: number
}

export function CompanyVerificationView() {
  const { theme } = useTheme()
  const [companies, setCompanies] = useState<Company[]>([])
  const [stats, setStats] = useState<CompanyStats>({ total: 0, pending: 0, verified: 0 })
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null)
  const [actionDialogOpen, setActionDialogOpen] = useState(false)
  const [actionType, setActionType] = useState<'approve' | 'reject' | 'request_info'>('approve')
  const [actionNotes, setActionNotes] = useState('')
  const [actionReason, setActionReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchCompanies = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (search) params.set('search', search)
      const res = await apiFetch(`/api/admin/companies?${params}`)
      if (res.ok) {
        const data = await res.json()
        setCompanies(data.companies || [])
        setStats(data.stats || { total: 0, pending: 0, verified: 0 })
      }
    } catch (err) {
      console.error('Failed to fetch companies:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchCompanies() }, [statusFilter])

  const handleAction = async () => {
    if (!selectedCompany) return
    setSubmitting(true)
    try {
      const body: any = { companyId: selectedCompany.id, action: actionType }
      if (actionType === 'reject') body.reason = actionReason
      if (actionType === 'approve' || actionType === 'request_info') body.notes = actionNotes

      const res = await apiFetch('/api/admin/companies', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))

      if (res.ok) {
        toast.success(data?.message || 'Company updated')
        setActionDialogOpen(false)
        setActionNotes('')
        setActionReason('')
        setSelectedCompany(null)
        fetchCompanies()
      } else {
        toast.error(data?.error || 'The update failed — please try again')
      }
    } catch (err) {
      console.error('Failed to update company:', err)
      toast.error('The update failed — please try again')
    } finally {
      setSubmitting(false)
    }
  }

  /** Removes exactly this company — its profile, jobs, documents and (when
   * linked) the account; other companies are never touched. The API reports
   * the exact scope and how many companies remain. */
  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      const res = await apiFetch(`/api/admin/companies/${deleteTarget.id}`, { method: 'DELETE' })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        toast.success(data?.message || `${deleteTarget.companyName} was deleted`)
        setDeleteTarget(null)
        fetchCompanies()
      } else {
        toast.error(data?.error || 'The deletion failed — please try again')
      }
    } catch (err) {
      console.error('Failed to delete company:', err)
      toast.error('The deletion failed — please try again')
    } finally {
      setDeleting(false)
    }
  }

  const openAction = (company: Company, action: 'approve' | 'reject' | 'request_info') => {
    setSelectedCompany(company)
    setActionType(action)
    setActionNotes('')
    setActionReason('')
    setActionDialogOpen(true)
  }

  // The API writes "[REJECTED: reason]" (with colon) — match the marker prefix, not a literal.
  const isRejected = (c: Company) => c.description?.includes('[REJECTED') || c.verificationStatus === 'REJECTED'

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">Company Verification</h2>
          <p className="text-sm text-[#7F839A]">{stats.total} companies · {stats.pending} pending · {stats.verified} verified</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { label: 'Pending Review', value: stats.pending, color: '#ea5703', icon: Clock },
          { label: 'Verified', value: stats.verified, color: '#0E0E23', icon: CheckCircle2 },
          { label: 'Total Companies', value: stats.total, color: theme.primary, icon: Building2 },
        ].map(item => (
          <Card key={item.label} className="border-[#E4E7F0]">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="h-9 w-9 rounded-lg flex items-center justify-center"
                style={{ backgroundColor: `${item.color}12`, color: item.color }}>
                <item.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs text-[#7F839A]">{item.label}</p>
                <p className="text-lg font-bold text-[#0E0E23]">{item.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card className="border-[#E4E7F0]">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7F839A]" />
              <Input placeholder="Search companies..." value={search} onChange={e => setSearch(e.target.value)}
                className="pl-10 h-9 bg-[#F6F9FB] border-[#E4E7F0] text-sm rounded-lg"
                onKeyDown={e => e.key === 'Enter' && fetchCompanies()} />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-[160px] h-9 text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg">
                <Filter className="h-3.5 w-3.5 mr-1 text-[#7F839A]" /><SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="verified">Verified</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" className="h-9 text-sm rounded-lg" onClick={fetchCompanies}>
              <Search className="h-3.5 w-3.5 mr-1" /> Search
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Company List */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin" style={{ color: theme.primary }} />
          <span className="ml-2 text-sm text-[#7F839A]">Loading companies...</span>
        </div>
      ) : companies.length === 0 ? (
        <Card className="border-[#E4E7F0]">
          <CardContent className="p-8 text-center text-sm text-[#7F839A]">
            No companies found matching your filters
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {companies.map(company => (
            <Card key={company.id} className="border-[#E4E7F0] hover:shadow-md transition-shadow">
              <CardContent className="p-4">
                <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                  {/* Company Logo/Avatar */}
                  <div className="flex-shrink-0">
                    {company.companyLogo ? (
                      <img src={company.companyLogo} alt={company.companyName}
                        className="h-12 w-12 rounded-lg object-cover border border-[#E4E7F0]" />
                    ) : (
                      <div className="h-12 w-12 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: `${theme.primary}12`, color: theme.primary }}>
                        <Building2 className="h-6 w-6" />
                      </div>
                    )}
                  </div>

                  {/* Company Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#0E0E23] flex items-center gap-2">
                          {company.companyName}
                          {company.isVerified ? (
                            <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-blue-50 text-blue-700">
                              <CheckCircle2 className="h-3 w-3 mr-0.5" /> Verified
                            </Badge>
                          ) : isRejected(company) ? (
                            <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-red-50 text-red-700">
                              <XCircle className="h-3 w-3 mr-0.5" /> Rejected
                            </Badge>
                          ) : (
                            <Badge className="text-[10px] border-0 rounded-full px-2 py-0.5 bg-amber-50 text-amber-700">
                              <Clock className="h-3 w-3 mr-0.5" /> Pending
                            </Badge>
                          )}
                        </h3>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-[#7F839A]">
                          {company.industry && <span className="flex items-center gap-1"><Building2 className="h-3 w-3" />{company.industry}</span>}
                          {company.companySize && <span className="flex items-center gap-1"><Users className="h-3 w-3" />{company.companySize}</span>}
                          {company.location && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{company.location}</span>}
                          {company.foundedYear && <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />Est. {company.foundedYear}</span>}
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {!company.isVerified && !isRejected(company) && (
                          <>
                            <Button size="sm" className="h-7 text-xs text-white rounded-md"
                              style={{ backgroundColor: '#0E0E23' }}
                              onClick={() => openAction(company, 'approve')}>
                              <CheckCircle2 className="h-3 w-3 mr-1" /> Approve
                            </Button>
                            <Button size="sm" variant="outline" className="h-7 text-xs rounded-md border-red-200 text-red-600 hover:bg-red-50"
                              onClick={() => openAction(company, 'reject')}>
                              <XCircle className="h-3 w-3 mr-1" /> Reject
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 text-xs rounded-md text-[#7F839A]"
                              onClick={() => openAction(company, 'request_info')}>
                              <MessageSquare className="h-3 w-3 mr-1" /> Request Info
                            </Button>
                          </>
                        )}
                        {company.isVerified && (
                          <Button size="sm" variant="outline" className="h-7 text-xs rounded-md border-red-200 text-red-600 hover:bg-red-50"
                            onClick={() => openAction(company, 'reject')}>
                            <XCircle className="h-3 w-3 mr-1" /> Revoke
                          </Button>
                        )}
                        <Button size="sm" variant="outline" title="Delete the company account"
                          className="h-7 text-xs rounded-md border-red-200 text-red-600 hover:bg-red-50"
                          onClick={() => setDeleteTarget(company)}>
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>

                    {/* Contact & Details */}
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="space-y-1">
                        <p className="text-[10px] font-semibold text-[#7F839A] uppercase">Contact</p>
                        <div className="flex items-center gap-1.5 text-[#0E0E23]">
                          <span className="font-medium">{company.user?.name || 'No linked account'}</span>
                          <span className="text-[#7F839A]">{company.user?.email ? `(${company.user.email})` : '(imported profile)'}</span>
                        </div>
                        {(company.contactEmail || company.contactPhone) && (
                          <div className="flex items-center gap-3 text-[#7F839A]">
                            {company.contactEmail && <span className="flex items-center gap-1"><Mail className="h-3 w-3" />{company.contactEmail}</span>}
                            {company.contactPhone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{company.contactPhone}</span>}
                          </div>
                        )}
                      </div>
                      <div className="space-y-1">
                        <p className="text-[10px] font-semibold text-[#7F839A] uppercase">Online</p>
                        <div className="flex items-center gap-3 text-[#7F839A]">
                          {company.website && (
                            <a href={company.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-[#0E0E23]">
                              <Globe className="h-3 w-3" />Website <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                          {company.linkedInUrl && (
                            <a href={company.linkedInUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-[#0E0E23]">
                              LinkedIn <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Jobs */}
                    {company.jobs.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-[#E4E7F0]">
                        <p className="text-[10px] font-semibold text-[#7F839A] uppercase mb-1">Recent Jobs ({company.jobs.length})</p>
                        <div className="flex flex-wrap gap-1.5">
                          {company.jobs.slice(0, 3).map(job => (
                            <Badge key={job.id} variant="outline" className="text-[10px] px-2 py-0.5 border-[#E4E7F0] text-[#7F839A]">
                              {job.title}
                            </Badge>
                          ))}
                          {company.jobs.length > 3 && (
                            <Badge variant="outline" className="text-[10px] px-2 py-0.5 border-[#E4E7F0] text-[#7F839A]">
                              +{company.jobs.length - 3} more
                            </Badge>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Action Dialog */}
      <Dialog open={actionDialogOpen} onOpenChange={setActionDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {actionType === 'approve' && <CheckCircle2 className="h-5 w-5 text-blue-500" />}
              {actionType === 'reject' && <XCircle className="h-5 w-5 text-red-500" />}
              {actionType === 'request_info' && <MessageSquare className="h-5 w-5" style={{ color: theme.primary }} />}
              {actionType === 'approve' ? 'Approve Company' : actionType === 'reject' ? 'Reject Company' : 'Request More Info'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="p-3 rounded-lg bg-[#F6F9FB] border border-[#E4E7F0]">
              <p className="text-sm font-medium text-[#0E0E23]">{selectedCompany?.companyName}</p>
              <p className="text-xs text-[#7F839A]">{selectedCompany?.industry} · {selectedCompany?.location}</p>
            </div>

            {actionType === 'reject' && (
              <div>
                <Label className="text-xs font-medium text-[#0E0E23]">Rejection Reason *</Label>
                <Textarea value={actionReason} onChange={e => setActionReason(e.target.value)}
                  placeholder="Provide a reason for rejection..."
                  className="mt-1.5 min-h-[80px] text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg" />
              </div>
            )}

            <div>
              <Label className="text-xs font-medium text-[#0E0E23]">
                {actionType === 'request_info' ? 'What information is needed?' : 'Admin Notes (optional)'}
              </Label>
              <Textarea value={actionNotes} onChange={e => setActionNotes(e.target.value)}
                placeholder={actionType === 'request_info' ? 'Describe what additional information you need...' : 'Optional notes...'}
                className="mt-1.5 min-h-[80px] text-sm bg-[#F6F9FB] border-[#E4E7F0] rounded-lg" />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="text-sm rounded-lg" onClick={() => setActionDialogOpen(false)}>Cancel</Button>
            <Button className="text-white text-sm rounded-lg" disabled={submitting || (actionType === 'reject' && !actionReason)}
              style={{ backgroundColor: actionType === 'reject' ? '#DC2626' : actionType === 'approve' ? '#0E0E23' : theme.primary }}
              onClick={handleAction}>
              {submitting && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              {actionType === 'approve' ? 'Approve' : actionType === 'reject' ? 'Reject' : 'Send Request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation — permanent: account, profile, jobs and documents */}
      <Dialog open={deleteTarget !== null} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <Trash2 className="h-5 w-5" /> Delete company account
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="p-3 rounded-lg bg-red-50 border border-red-200">
              <p className="text-sm font-medium text-[#0E0E23]">{deleteTarget?.companyName}</p>
              <p className="text-xs text-[#7F839A] mt-0.5">{deleteTarget?.user ? `${deleteTarget.user.name} · ${deleteTarget.user.email}` : 'Imported profile without a linked account'}</p>
            </div>
            <p className="text-sm text-[#7F839A]">
              This permanently removes the company account with its profile, jobs and documents. This cannot be undone.
            </p>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="text-sm rounded-lg" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</Button>
            <Button className="text-white text-sm rounded-lg bg-red-600 hover:bg-red-700" disabled={deleting} onClick={handleDelete}>
              {deleting && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
