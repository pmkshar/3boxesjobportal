'use client'

import { apiFetch } from '@/lib/api-client'
import { useState, useEffect } from 'react'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { toast } from 'sonner'
import {
  DollarSign, Calendar, Clock, User, CheckCircle2, XCircle,
  Plus, FileText, TrendingUp, AlertTriangle, Gift,
  Building2, Briefcase, ChevronRight, Eye, Timer,
} from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────

interface Offer {
  id: string
  applicationId: string
  position: string
  salary: string
  startDate: string
  benefits?: string | null
  conditions?: string | null
  expiryDate: string
  status: string
  candidateResponse?: string | null
  respondedAt?: string | null
  createdAt: string
  updatedAt: string
  application?: {
    id: string
    user: { id: string; name: string; email: string; avatar?: string }
    job: { id: string; title: string; corporate: { id: string; companyName: string; companyLogo?: string } }
  }
}

type OfferStatusFilter = 'all' | 'pending' | 'accepted' | 'rejected' | 'withdrawn' | 'expired'

// ─── Expiry Countdown Component ─────────────────────────────────

function ExpiryCountdown({ expiryDate }: { expiryDate: string }) {
  const [timeLeft, setTimeLeft] = useState('')
  const [isUrgent, setIsUrgent] = useState(false)

  useEffect(() => {
    const update = () => {
      const now = new Date()
      const expiry = new Date(expiryDate)
      const diff = expiry.getTime() - now.getTime()

      if (diff <= 0) {
        setTimeLeft('Expired')
        setIsUrgent(true)
        return
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24))
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))

      if (days > 0) {
        setTimeLeft(`${days}d ${hours}h remaining`)
        setIsUrgent(days <= 2)
      } else {
        const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
        setTimeLeft(`${hours}h ${minutes}m remaining`)
        setIsUrgent(true)
      }
    }

    update()
    const interval = setInterval(update, 60000)
    return () => clearInterval(interval)
  }, [expiryDate])

  return (
    <span className={`text-[10px] font-medium flex items-center gap-1 ${isUrgent ? 'text-red-500' : 'text-[#66789C]'}`}>
      <Timer className="h-2.5 w-2.5" />
      {timeLeft}
    </span>
  )
}

// ─── Main Component ─────────────────────────────────────────────

export function OfferManager({ candidateView = false }: { candidateView?: boolean }) {
  const { user } = useAuthStore()
  const { theme } = useTheme()

  const [offers, setOffers] = useState<Offer[]>([])
  const [applications, setApplications] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState<OfferStatusFilter>('all')
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [showDetailDialog, setShowDetailDialog] = useState(false)
  const [selectedOffer, setSelectedOffer] = useState<Offer | null>(null)
  const [creating, setCreating] = useState(false)

  // Create offer form state
  const [selectedAppId, setSelectedAppId] = useState('')
  const [position, setPosition] = useState('')
  const [salary, setSalary] = useState('')
  const [startDate, setStartDate] = useState('')
  const [benefits, setBenefits] = useState('')
  const [conditions, setConditions] = useState('')
  const [expiryDate, setExpiryDate] = useState('')

  // Load offers
  useEffect(() => {
    loadOffers()
  }, [user])

  const loadOffers = async () => {
    if (!user) return
    setLoading(true)
    try {
      const params = candidateView ? `candidateId=${user.id}` : ''
      const res = await apiFetch(`/api/offers?${params}`)
      if (res.ok) {
        const data = await res.json()
        setOffers(data.offers || [])
      }

      // Load applications for creating offers
      if (!candidateView) {
        const appRes = await apiFetch(`/api/applications?userId=`)
        if (appRes.ok) {
          const data = await appRes.json()
          setApplications(data.applications || [])
        }
      }
    } catch (error) {
      console.error('Failed to load offers:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleCreateOffer = async () => {
    if (!selectedAppId || !position || !salary || !startDate || !expiryDate) {
      toast.error('Please fill in all required fields')
      return
    }

    setCreating(true)
    try {
      const res = await apiFetch('/api/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId: selectedAppId,
          position,
          salary,
          startDate,
          benefits: benefits || undefined,
          conditions: conditions || undefined,
          expiryDate,
        }),
      })

      if (res.ok) {
        toast.success('Offer created successfully!')
        setShowCreateDialog(false)
        resetForm()
        loadOffers()
      } else {
        const error = await res.json()
        toast.error(error.error || 'Failed to create offer')
      }
    } catch {
      toast.error('Failed to create offer')
    } finally {
      setCreating(false)
    }
  }

  const handleOfferAction = async (offerId: string, action: 'accepted' | 'rejected' | 'withdrawn') => {
    try {
      const res = await apiFetch(`/api/offers/${offerId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: action }),
      })

      if (res.ok) {
        const actionLabels = { accepted: 'accepted', rejected: 'rejected', withdrawn: 'withdrawn' }
        toast.success(`Offer ${actionLabels[action]} successfully`)
        setShowDetailDialog(false)
        setSelectedOffer(null)
        loadOffers()
      } else {
        const error = await res.json()
        toast.error(error.error || `Failed to ${action} offer`)
      }
    } catch {
      toast.error(`Failed to ${action} offer`)
    }
  }

  const resetForm = () => {
    setSelectedAppId('')
    setPosition('')
    setSalary('')
    setStartDate('')
    setBenefits('')
    setConditions('')
    setExpiryDate('')
  }

  const filteredOffers = offers.filter(o =>
    statusFilter === 'all' ? true : o.status === statusFilter
  )

  // Stats
  const stats = {
    total: offers.length,
    pending: offers.filter(o => o.status === 'pending').length,
    accepted: offers.filter(o => o.status === 'accepted').length,
    rejected: offers.filter(o => o.status === 'rejected').length,
  }

  const getStatusConfig = (status: string) => {
    const configs: Record<string, { bg: string; text: string; label: string; icon: any }> = {
      pending: { bg: '#FFFBEB', text: '#F59E0B', label: 'Pending', icon: Clock },
      accepted: { bg: '#F0FDF4', text: '#3c65f5', label: 'Accepted', icon: CheckCircle2 },
      rejected: { bg: '#FEF2F2', text: '#EF4444', label: 'Rejected', icon: XCircle },
      withdrawn: { bg: '#F5F3FF', text: '#8B5CF6', label: 'Withdrawn', icon: AlertTriangle },
      expired: { bg: '#F9FAFB', text: '#66789C', label: 'Expired', icon: Timer },
    }
    return configs[status] || configs.pending
  }

  const selectedApp = applications.find((a: any) => a.id === selectedAppId)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#05264e]">Offer Management</h2>
          <p className="text-xs text-[#66789C] mt-1">
            {candidateView ? 'Review and respond to your offers' : 'Create and manage offers for candidates'}
          </p>
        </div>
        {!candidateView && (
          <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
            <DialogTrigger asChild>
              <Button size="sm" className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs rounded-lg">
                <Plus className="h-3.5 w-3.5 mr-1" /> Create Offer
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-[#05264e]">Create Offer</DialogTitle>
              </DialogHeader>

              <div className="space-y-4 mt-2">
                {/* Application Selection */}
                <div>
                  <Label className="text-[#05264e] font-medium text-sm">Select Application *</Label>
                  <Select value={selectedAppId} onValueChange={setSelectedAppId}>
                    <SelectTrigger className="mt-1.5 border-[#E4E8EC]">
                      <SelectValue placeholder="Choose an application..." />
                    </SelectTrigger>
                    <SelectContent>
                      {applications.map((app: any) => (
                        <SelectItem key={app.id} value={app.id}>
                          {app.user?.name || 'Candidate'} — {app.job?.title || 'Position'} at {app.job?.corporate?.companyName || 'Company'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Position */}
                <div>
                  <Label className="text-[#05264e] font-medium text-sm">Position *</Label>
                  <Input value={position} onChange={e => setPosition(e.target.value)}
                    placeholder="e.g., Senior Software Engineer"
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                </div>

                {/* Salary */}
                <div>
                  <Label className="text-[#05264e] font-medium text-sm">Compensation *</Label>
                  <Input value={salary} onChange={e => setSalary(e.target.value)}
                    placeholder="e.g., ₹15,00,000 CTC"
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                </div>

                {/* Start Date & Expiry */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[#05264e] font-medium text-sm">Start Date *</Label>
                    <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
                      className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                  </div>
                  <div>
                    <Label className="text-[#05264e] font-medium text-sm">Offer Expiry *</Label>
                    <Input type="date" value={expiryDate} onChange={e => setExpiryDate(e.target.value)}
                      className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)]" />
                  </div>
                </div>

                {/* Benefits */}
                <div>
                  <Label className="text-[#05264e] font-medium text-sm">Benefits</Label>
                  <Textarea value={benefits} onChange={e => setBenefits(e.target.value)}
                    placeholder="Health insurance, 401k, remote work, etc."
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)] min-h-[70px]" />
                </div>

                {/* Conditions */}
                <div>
                  <Label className="text-[#05264e] font-medium text-sm">Conditions</Label>
                  <Textarea value={conditions} onChange={e => setConditions(e.target.value)}
                    placeholder="Background check, reference check, etc."
                    className="mt-1.5 border-[#E4E8EC] focus:border-[var(--theme-primary)] min-h-[70px]" />
                </div>

                {/* Submit */}
                <div className="flex justify-end gap-3 pt-2">
                  <Button variant="outline" onClick={() => setShowCreateDialog(false)}
                    className="border-[#E4E8EC] text-[#66789C]">Cancel</Button>
                  <Button onClick={handleCreateOffer}
                    disabled={creating || !selectedAppId || !position || !salary || !startDate || !expiryDate}
                    className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white font-semibold rounded-lg">
                    {creating ? 'Creating...' : 'Create Offer'}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: 'Total Offers', value: stats.total, icon: FileText, color: '#06B6D4', bg: '#ECFEFF' },
          { label: 'Pending', value: stats.pending, icon: Clock, color: '#F59E0B', bg: '#FFFBEB' },
          { label: 'Accepted', value: stats.accepted, icon: CheckCircle2, color: '#3c65f5', bg: '#F0FDF4' },
          { label: 'Rejected', value: stats.rejected, icon: XCircle, color: '#EF4444', bg: '#FEF2F2' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-xl p-3 border border-[#E4E8EC]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-[#66789C] font-medium">{s.label}</p>
                <p className="text-xl font-bold text-[#05264e] mt-0.5">{s.value}</p>
              </div>
              <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ backgroundColor: s.bg }}>
                <s.icon className="h-4 w-4" style={{ color: s.color }} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Status Filters */}
      <div className="flex gap-2 flex-wrap">
        {(['all', 'pending', 'accepted', 'rejected', 'withdrawn', 'expired'] as OfferStatusFilter[]).map(s => (
          <button key={s} onClick={() => setStatusFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              statusFilter === s
                ? 'bg-[var(--theme-primary)] text-white'
                : 'bg-white border border-[#E4E8EC] text-[#66789C] hover:border-[#CBD5E1]'
            }`}
            style={statusFilter === s ? { backgroundColor: theme.primary } : undefined}>
            {s === 'all' ? 'All' : s.charAt(0).toUpperCase() + s.slice(1)}
            {s !== 'all' && (
              <span className="ml-1 opacity-70">({offers.filter(o => o.status === s).length})</span>
            )}
          </button>
        ))}
      </div>

      {/* Offers List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white rounded-xl p-4 border border-[#E4E8EC] animate-pulse">
              <div className="h-4 bg-[#F0F2F5] rounded w-1/3 mb-2" />
              <div className="h-3 bg-[#F0F2F5] rounded w-2/3" />
            </div>
          ))}
        </div>
      ) : filteredOffers.length === 0 ? (
        <div className="bg-white rounded-xl p-8 text-center border border-[#E4E8EC]">
          <DollarSign className="h-12 w-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm text-[#66789C]">No offers found</p>
          {!candidateView && (
            <p className="text-xs text-[#66789C] mt-1">Create an offer to get started</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOffers.map((offer) => {
            const statusConfig = getStatusConfig(offer.status)
            const candidate = offer.application?.user
            const company = offer.application?.job?.corporate
            const jobTitle = offer.application?.job?.title

            return (
              <div key={offer.id} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E8EC]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl flex items-center justify-center border border-[#E4E8EC] flex-shrink-0"
                      style={{ background: offer.status === 'accepted' ? '#F0FDF4' : offer.status === 'pending' ? '#FFFBEB' : '#F9FAFB' }}>
                      <DollarSign className="h-5 w-5"
                        style={{ color: offer.status === 'accepted' ? '#3c65f5' : offer.status === 'pending' ? '#F59E0B' : '#66789C' }} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-[#05264e] text-sm truncate">{offer.position}</h3>
                      <p className="text-[10px] text-[#66789C] truncate">
                        {candidate ? `${candidate.name}` : 'Candidate'} &bull; {company?.companyName || 'Company'}
                      </p>
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-[#05264e]">{offer.salary}</span>
                        <span className="text-[10px] text-[#66789C] flex items-center gap-1">
                          <Calendar className="h-2.5 w-2.5" />
                          Start: {new Date(offer.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                        </span>
                      </div>
                      {offer.status === 'pending' && (
                        <div className="mt-1">
                          <ExpiryCountdown expiryDate={offer.expiryDate} />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <Badge variant="outline" className="text-[10px] h-5 px-2 border-0 font-medium"
                      style={{ backgroundColor: statusConfig.bg, color: statusConfig.text }}>
                      {statusConfig.label}
                    </Badge>
                    <Button size="sm" variant="ghost"
                      className="text-[10px] h-6 text-[var(--theme-primary)] hover:text-[var(--theme-primary-hover)]"
                      style={{ color: theme.primary }}
                      onClick={() => {
                        setSelectedOffer(offer)
                        setShowDetailDialog(true)
                      }}>
                      <Eye className="h-3 w-3 mr-0.5" /> View
                    </Button>
                  </div>
                </div>

                {/* Candidate Action Buttons (for candidate view) */}
                {candidateView && offer.status === 'pending' && (
                  <div className="flex gap-2 mt-3 pt-3 border-t border-[#F0F2F5]">
                    <Button size="sm"
                      className="bg-[#3c65f5] hover:bg-[#3c65f5] text-white text-xs rounded-lg h-8"
                      onClick={() => handleOfferAction(offer.id, 'accepted')}>
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Accept Offer
                    </Button>
                    <Button size="sm" variant="outline"
                      className="border-red-200 text-red-500 hover:bg-red-50 text-xs rounded-lg h-8"
                      onClick={() => handleOfferAction(offer.id, 'rejected')}>
                      <XCircle className="h-3.5 w-3.5 mr-1" /> Decline
                    </Button>
                  </div>
                )}

                {/* Company Action Buttons (withdraw pending offer) */}
                {!candidateView && offer.status === 'pending' && (
                  <div className="flex justify-end mt-3 pt-3 border-t border-[#F0F2F5]">
                    <Button size="sm" variant="outline"
                      className="border-[#E4E8EC] text-[#66789C] text-[10px] h-7"
                      onClick={() => handleOfferAction(offer.id, 'withdrawn')}>
                      Withdraw Offer
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Offer Detail Dialog */}
      <Dialog open={showDetailDialog} onOpenChange={setShowDetailDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#05264e]">Offer Details</DialogTitle>
          </DialogHeader>
          {selectedOffer && (
            <div className="space-y-4 mt-2">
              {/* Offer Letter Preview */}
              <div className="bg-[#F9FAFB] rounded-xl p-5 border border-[#E4E8EC]">
                <div className="text-center mb-4">
                  <h3 className="text-lg font-bold text-[#05264e]">Offer Letter</h3>
                  <p className="text-[10px] text-[#66789C]">
                    {selectedOffer.application?.job?.corporate?.companyName || 'Company'}
                  </p>
                </div>

                <div className="space-y-3 text-sm text-[#05264e]">
                  <p>Dear <strong>{selectedOffer.application?.user?.name || 'Candidate'}</strong>,</p>
                  <p>We are pleased to offer you the position of <strong>{selectedOffer.position}</strong> at our organization.</p>

                  <Separator className="bg-[#E4E8EC]" />

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[10px] text-[#66789C] uppercase tracking-wider">Position</p>
                      <p className="font-semibold text-xs">{selectedOffer.position}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#66789C] uppercase tracking-wider">Compensation</p>
                      <p className="font-semibold text-xs">{selectedOffer.salary}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#66789C] uppercase tracking-wider">Start Date</p>
                      <p className="font-semibold text-xs">
                        {new Date(selectedOffer.startDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#66789C] uppercase tracking-wider">Offer Expires</p>
                      <p className="font-semibold text-xs text-red-500">
                        {new Date(selectedOffer.expiryDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
                      </p>
                    </div>
                  </div>

                  {selectedOffer.benefits && (
                    <>
                      <Separator className="bg-[#E4E8EC]" />
                      <div>
                        <p className="text-[10px] text-[#66789C] uppercase tracking-wider mb-1">Benefits</p>
                        <p className="text-xs whitespace-pre-wrap">{selectedOffer.benefits}</p>
                      </div>
                    </>
                  )}

                  {selectedOffer.conditions && (
                    <div>
                      <p className="text-[10px] text-[#66789C] uppercase tracking-wider mb-1">Conditions</p>
                      <p className="text-xs whitespace-pre-wrap">{selectedOffer.conditions}</p>
                    </div>
                  )}

                  {selectedOffer.status === 'pending' && (
                    <ExpiryCountdown expiryDate={selectedOffer.expiryDate} />
                  )}
                </div>
              </div>

              {/* Candidate Response */}
              {selectedOffer.candidateResponse && (
                <div className="bg-[#F9FAFB] rounded-xl p-3 border border-[#E4E8EC]">
                  <p className="text-[10px] text-[#66789C] font-medium mb-1">Candidate Response</p>
                  <p className="text-xs text-[#05264e]">{selectedOffer.candidateResponse}</p>
                  {selectedOffer.respondedAt && (
                    <p className="text-[10px] text-[#66789C] mt-1">
                      Responded on {new Date(selectedOffer.respondedAt).toLocaleDateString()}
                    </p>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex justify-end gap-3">
                {candidateView && selectedOffer.status === 'pending' && (
                  <>
                    <Button variant="outline" onClick={() => handleOfferAction(selectedOffer.id, 'rejected')}
                      className="border-red-200 text-red-500 hover:bg-red-50">
                      <XCircle className="h-3.5 w-3.5 mr-1" /> Decline
                    </Button>
                    <Button onClick={() => handleOfferAction(selectedOffer.id, 'accepted')}
                      className="bg-[#3c65f5] hover:bg-[#3c65f5] text-white font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Accept Offer
                    </Button>
                  </>
                )}
                {!candidateView && selectedOffer.status === 'pending' && (
                  <Button variant="outline" onClick={() => handleOfferAction(selectedOffer.id, 'withdrawn')}
                    className="border-[#E4E8EC] text-[#66789C]">
                    Withdraw Offer
                  </Button>
                )}
                <Button variant="ghost" onClick={() => setShowDetailDialog(false)}
                  className="text-[#66789C]">Close</Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
