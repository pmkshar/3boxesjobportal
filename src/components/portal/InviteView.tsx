'use client'

import { apiFetch } from '@/lib/api-client'
import { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Mail, Send, Users, CheckCircle2, Clock, AlertTriangle,
  Loader2, Search, RefreshCw, Building2, GraduationCap, Zap,
  RotateCcw, ChevronDown, X,
} from 'lucide-react'

// ─── Types ────────────────────────────────────────────────────────

interface InviteStats {
  totalCompanies: number
  totalCandidates: number
  invitedCompanies: number
  invitedCandidates: number
  pendingCompanies: number
  pendingCandidates: number
  /** Invited accounts that have signed in at least once since the invitation. */
  signedInCompanies: number
  signedInCandidates: number
}

interface ActivityItem {
  id: string
  name: string
  email: string
  role: string
  companyName: string | null
  invitedAt: string | null
  invitationSent: boolean
  lastLoginAt?: string | null
}

interface InviteUser {
  id: string
  name: string
  email: string
  role: string
  companyName?: string
  invitationSent: boolean
  invitedAt: string | null
  mustChangePassword: boolean
  lastLoginAt?: string | null
}

// ─── Component ────────────────────────────────────────────────────

export function InviteView() {
  const [stats, setStats] = useState<InviteStats | null>(null)
  const [activity, setActivity] = useState<ActivityItem[]>([])
  const [companies, setCompanies] = useState<InviteUser[]>([])
  const [candidates, setCandidates] = useState<InviteUser[]>([])
  const [loading, setLoading] = useState(true)
  const [inviting, setInviting] = useState(false)
  const [activeTab, setActiveTab] = useState('companies')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [customMessage, setCustomMessage] = useState('')
  const [passwordFormat, setPasswordFormat] = useState('random')
  const [showSettings, setShowSettings] = useState(false)

  // Confirmation dialog state
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean
    action: string
    label: string
    count: number
  }>({ open: false, action: '', label: '', count: 0 })

  // Result dialog state
  const [resultDialog, setResultDialog] = useState<{
    open: boolean
    success: boolean
    summary: { total: number; invited: number; failed: number } | null
    message: string
  }>({ open: false, success: false, summary: null, message: '' })

  // ─── Fetch data ───────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const statsRes = await apiFetch('/api/admin/invite')
      if (statsRes.ok) {
        const data = await statsRes.json()
        setStats(data.stats)
        setActivity(data.recentActivity || [])

        // Build user lists from full company/candidate arrays returned by API
        const companyList: InviteUser[] = (data.companies || []).map((c: any) => ({
          id: c.id,
          name: c.companyName || c.name,
          email: c.email,
          role: 'CORPORATE',
          companyName: c.companyName || undefined,
          invitationSent: c.invitationSent || false,
          invitedAt: c.invitedAt || null,
          mustChangePassword: c.mustChangePassword || false,
          lastLoginAt: c.lastLoginAt || null,
        }))

        const candidateList: InviteUser[] = (data.candidates || []).map((c: any) => ({
          id: c.id,
          name: c.name,
          email: c.email,
          role: 'JOB_SEEKER',
          invitationSent: c.invitationSent || false,
          invitedAt: c.invitedAt || null,
          mustChangePassword: c.mustChangePassword || false,
          lastLoginAt: c.lastLoginAt || null,
        }))

        setCompanies(companyList)
        setCandidates(candidateList)
      }
    } catch (err) {
      console.error('Failed to fetch invite data:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // ─── Invite action ─────────────────────────────────────────────
  const handleInvite = async (action: string) => {
    setInviting(true)
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null
      const body: Record<string, unknown> = { action, customMessage }
      if (action === 'invite-selected') {
        body.selectedIds = Array.from(selectedIds)
      }

      const res = await apiFetch('/api/admin/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      })

      const data = await res.json()

      if (data.success) {
        setResultDialog({
          open: true,
          success: true,
          summary: data.summary,
          message: `Successfully processed ${data.summary?.invited || 0} invitations${data.summary?.failed ? ` (${data.summary.failed} failed)` : ''}`,
        })
        await fetchData()
        setSelectedIds(new Set())
      } else {
        setResultDialog({
          open: true,
          success: false,
          summary: null,
          message: data.error || 'Failed to send invitations',
        })
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Network error'
      setResultDialog({
        open: true,
        success: false,
        summary: null,
        message,
      })
    } finally {
      setInviting(false)
      setConfirmDialog(prev => ({ ...prev, open: false }))
    }
  }

  // ─── Single user invite ────────────────────────────────────────
  const handleSingleInvite = async (userId: string) => {
    setInviting(true)
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null
      const res = await apiFetch('/api/admin/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action: 'invite-selected', selectedIds: [userId], customMessage }),
      })

      const data = await res.json()
      if (data.success) {
        setResultDialog({
          open: true,
          success: true,
          summary: data.summary,
          message: 'Invitation sent successfully',
        })
        await fetchData()
      } else {
        setResultDialog({
          open: true,
          success: false,
          summary: null,
          message: data.error || 'Failed to send invitation',
        })
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Network error'
      setResultDialog({
        open: true,
        success: false,
        summary: null,
        message,
      })
    } finally {
      setInviting(false)
    }
  }

  // ─── Checkbox toggle ───────────────────────────────────────────
  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = (users: InviteUser[]) => {
    if (selectedIds.size === users.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(users.map(u => u.id)))
    }
  }

  // ─── Filtering ─────────────────────────────────────────────────
  const filterUsers = (users: InviteUser[]) => {
    if (!searchQuery) return users
    const q = searchQuery.toLowerCase()
    return users.filter(u =>
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.companyName || '').toLowerCase().includes(q)
    )
  }

  const filteredCompanies = filterUsers(companies)
  const filteredCandidates = filterUsers(candidates)

  // ─── Status badge ──────────────────────────────────────────────
  // Green once the invited user has signed in; amber while the invitation is still waiting.
  const StatusBadge = ({ sent, invitedAt, lastLoginAt }: { sent: boolean; invitedAt: string | null; lastLoginAt?: string | null }) => {
    if (lastLoginAt) {
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100 gap-1"><CheckCircle2 className="h-3 w-3" /> Signed in</Badge>
    }
    if (sent && invitedAt) {
      return <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Invited, not signed in</Badge>
    }
    if (sent) {
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">Email Sent</Badge>
    }
    return <Badge variant="secondary">Not Invited</Badge>
  }

  // ─── Format date ───────────────────────────────────────────────
  const formatDate = (date: string | null) => {
    if (!date) return '\u2014'
    return new Date(date).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  // ─── Render ────────────────────────────────────────────────────
  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-[#0E0E23]" />
        <span className="ml-3 text-gray-500">Loading invitation data...</span>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ═══ Stats Cards ════════════════════════════════════════════ */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="border-l-4 border-l-[#0E0E23]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Total Companies</p>
                <p className="text-2xl font-bold text-[#0E0E23]">{stats?.totalCompanies || 0}</p>
              </div>
              <Building2 className="h-8 w-8 text-[#0E0E23] opacity-20" />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
              <span className="text-green-600">Invited: {stats?.invitedCompanies || 0}</span>
              <span className="text-amber-600">Pending: {stats?.pendingCompanies || 0}</span>
              <span className="text-[#0E0E23] font-semibold">Signed in: {stats?.signedInCompanies || 0}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-[#4d7cff]">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Total Candidates</p>
                <p className="text-2xl font-bold text-[#4d7cff]">{stats?.totalCandidates || 0}</p>
              </div>
              <GraduationCap className="h-8 w-8 text-[#4d7cff] opacity-20" />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
              <span className="text-green-600">Invited: {stats?.invitedCandidates || 0}</span>
              <span className="text-amber-600">Pending: {stats?.pendingCandidates || 0}</span>
              <span className="text-[#4d7cff] font-semibold">Signed in: {stats?.signedInCandidates || 0}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-blue-500">
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">Total Users</p>
                <p className="text-2xl font-bold text-blue-600">
                  {(stats?.totalCompanies || 0) + (stats?.totalCandidates || 0)}
                </p>
              </div>
              <Users className="h-8 w-8 text-blue-500 opacity-20" />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
              <span className="text-green-600">Invited: {(stats?.invitedCompanies || 0) + (stats?.invitedCandidates || 0)}</span>
              <span className="text-amber-600">Pending: {(stats?.pendingCompanies || 0) + (stats?.pendingCandidates || 0)}</span>
              <span className="text-blue-700 font-semibold">
                Signed in: {(stats?.signedInCompanies || 0) + (stats?.signedInCandidates || 0)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ═══ Action Buttons ═════════════════════════════════════════ */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Send className="h-5 w-5 text-[#0E0E23]" />
            Bulk Invite Actions
          </CardTitle>
          <CardDescription>Send onboarding invitations with login credentials to companies and candidates</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => setConfirmDialog({
                open: true,
                action: 'invite-companies',
                label: 'Invite All Companies',
                count: stats?.pendingCompanies || 0,
              })}
              disabled={inviting || (stats?.pendingCompanies || 0) === 0}
              className="bg-[#0E0E23] hover:bg-[#4d7cff] text-white gap-2"
            >
              <Building2 className="h-4 w-4" />
              Invite All Companies
              <Badge variant="secondary" className="ml-1 bg-white/20 text-white hover:bg-white/20">
                {stats?.pendingCompanies || 0}
              </Badge>
            </Button>

            <Button
              onClick={() => setConfirmDialog({
                open: true,
                action: 'invite-candidates',
                label: 'Invite All Candidates',
                count: stats?.pendingCandidates || 0,
              })}
              disabled={inviting || (stats?.pendingCandidates || 0) === 0}
              className="bg-[#4d7cff] hover:bg-[#d45504] text-white gap-2"
            >
              <GraduationCap className="h-4 w-4" />
              Invite All Candidates
              <Badge variant="secondary" className="ml-1 bg-white/20 text-white hover:bg-white/20">
                {stats?.pendingCandidates || 0}
              </Badge>
            </Button>

            <Button
              onClick={() => setConfirmDialog({
                open: true,
                action: 'invite-all',
                label: 'Invite All (Companies + Candidates)',
                count: (stats?.pendingCompanies || 0) + (stats?.pendingCandidates || 0),
              })}
              disabled={inviting || ((stats?.pendingCompanies || 0) + (stats?.pendingCandidates || 0)) === 0}
              className="bg-blue-600 hover:bg-blue-700 text-white gap-2"
            >
              <Zap className="h-4 w-4" />
              Invite All (Companies + Candidates)
              <Badge variant="secondary" className="ml-1 bg-white/20 text-white hover:bg-white/20">
                {(stats?.pendingCompanies || 0) + (stats?.pendingCandidates || 0)}
              </Badge>
            </Button>

            {selectedIds.size > 0 && (
              <Button
                onClick={() => setConfirmDialog({
                  open: true,
                  action: 'invite-selected',
                  label: `Invite ${selectedIds.size} Selected`,
                  count: selectedIds.size,
                })}
                disabled={inviting}
                variant="outline"
                className="gap-2 border-[#0E0E23] text-[#0E0E23]"
              >
                <Mail className="h-4 w-4" />
                Invite {selectedIds.size} Selected
              </Button>
            )}

            <div className="flex-1" />

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowSettings(!showSettings)}
              className="gap-1"
            >
              <ChevronDown className={`h-3 w-3 transition-transform ${showSettings ? 'rotate-180' : ''}`} />
              Settings
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={fetchData}
              disabled={loading}
              className="gap-1"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>

          {/* Settings panel */}
          {showSettings && (
            <div className="mt-4 p-4 bg-gray-50 rounded-lg space-y-4 border">
              <div>
                <Label className="text-sm font-medium">Custom Email Message (added to invitation email)</Label>
                <Textarea
                  value={customMessage}
                  onChange={e => setCustomMessage(e.target.value)}
                  placeholder="Add a personal message to the invitation email template..."
                  className="mt-1"
                  rows={3}
                />
              </div>
              <div>
                <Label className="text-sm font-medium">Default Password Format</Label>
                <Select value={passwordFormat} onValueChange={setPasswordFormat}>
                  <SelectTrigger className="mt-1 w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="random">Random (12 chars, mixed case + digits + special)</SelectItem>
                    <SelectItem value="companyname">Company Name + @123</SelectItem>
                    <SelectItem value="candidatename">Candidate Name + @123</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-gray-500 mt-1">
                  Users will be required to change their password after first login.
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ═══ Invitation Table ═══════════════════════════════════════ */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Invitation Management</CardTitle>
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-gray-400" />
              <Input
                placeholder="Search by name, email..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 h-9"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="absolute right-2.5 top-2.5">
                  <X className="h-3.5 w-3.5 text-gray-400 hover:text-gray-600" />
                </button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="companies" className="gap-1">
                <Building2 className="h-3.5 w-3.5" />
                Companies ({filteredCompanies.length})
              </TabsTrigger>
              <TabsTrigger value="candidates" className="gap-1">
                <GraduationCap className="h-3.5 w-3.5" />
                Candidates ({filteredCandidates.length})
              </TabsTrigger>
            </TabsList>

            {/* Companies Tab */}
            <TabsContent value="companies">
              {filteredCompanies.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <Building2 className="h-12 w-12 mx-auto mb-3 opacity-20" />
                  <p>No companies found</p>
                  <p className="text-sm">Invite companies to see them here</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={filteredCompanies.length > 0 && selectedIds.size === filteredCompanies.length}
                            onCheckedChange={() => toggleSelectAll(filteredCompanies)}
                          />
                        </TableHead>
                        <TableHead>Company Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Invited At</TableHead>
                        <TableHead>First Sign-in</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredCompanies.map(user => (
                        <TableRow key={user.id}>
                          <TableCell>
                            <Checkbox
                              checked={selectedIds.has(user.id)}
                              onCheckedChange={() => toggleSelect(user.id)}
                            />
                          </TableCell>
                          <TableCell className="font-medium">
                            {user.companyName || user.name}
                          </TableCell>
                          <TableCell className="text-sm text-gray-600">{user.email}</TableCell>
                          <TableCell>
                            <StatusBadge sent={user.invitationSent} invitedAt={user.invitedAt} lastLoginAt={user.lastLoginAt} />
                          </TableCell>
                          <TableCell className="text-sm">{formatDate(user.invitedAt)}</TableCell>
                          <TableCell className={`text-sm whitespace-nowrap ${user.lastLoginAt ? 'text-green-700 font-medium' : 'text-gray-400'}`}>
                            {user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Not yet'}
                          </TableCell>
                          <TableCell>
                            {user.invitationSent ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleSingleInvite(user.id)}
                                disabled={inviting}
                                className="gap-1 text-[#0E0E23] hover:text-[#4d7cff]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Resend
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleSingleInvite(user.id)}
                                disabled={inviting}
                                className="gap-1 text-[#4d7cff] hover:text-[#d45504]"
                              >
                                <Send className="h-3.5 w-3.5" />
                                Invite
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>

            {/* Candidates Tab */}
            <TabsContent value="candidates">
              {filteredCandidates.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <GraduationCap className="h-12 w-12 mx-auto mb-3 opacity-20" />
                  <p>No candidates found</p>
                  <p className="text-sm">Invite candidates to see them here</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={filteredCandidates.length > 0 && selectedIds.size === filteredCandidates.length}
                            onCheckedChange={() => toggleSelectAll(filteredCandidates)}
                          />
                        </TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Invited At</TableHead>
                        <TableHead>First Sign-in</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredCandidates.map(user => (
                        <TableRow key={user.id}>
                          <TableCell>
                            <Checkbox
                              checked={selectedIds.has(user.id)}
                              onCheckedChange={() => toggleSelect(user.id)}
                            />
                          </TableCell>
                          <TableCell className="font-medium">{user.name}</TableCell>
                          <TableCell className="text-sm text-gray-600">{user.email}</TableCell>
                          <TableCell>
                            <StatusBadge sent={user.invitationSent} invitedAt={user.invitedAt} lastLoginAt={user.lastLoginAt} />
                          </TableCell>
                          <TableCell className="text-sm">{formatDate(user.invitedAt)}</TableCell>
                          <TableCell className={`text-sm whitespace-nowrap ${user.lastLoginAt ? 'text-green-700 font-medium' : 'text-gray-400'}`}>
                            {user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Not yet'}
                          </TableCell>
                          <TableCell>
                            {user.invitationSent ? (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleSingleInvite(user.id)}
                                disabled={inviting}
                                className="gap-1 text-[#0E0E23] hover:text-[#4d7cff]"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Resend
                              </Button>
                            ) : (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleSingleInvite(user.id)}
                                disabled={inviting}
                                className="gap-1 text-[#4d7cff] hover:text-[#d45504]"
                              >
                                <Send className="h-3.5 w-3.5" />
                                Invite
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* ═══ Activity Log ═══════════════════════════════════════════ */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Clock className="h-5 w-5 text-gray-500" />
            Recent Invitation Activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          {activity.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <Mail className="h-10 w-10 mx-auto mb-2 opacity-20" />
              <p>No invitation activity yet</p>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2">
              {activity.map(item => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 p-2.5 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  <div className={`h-8 w-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                    item.role === 'CORPORATE' ? 'bg-green-100' : 'bg-orange-100'
                  }`}>
                    {item.role === 'CORPORATE' ? (
                      <Building2 className="h-4 w-4 text-[#0E0E23]" />
                    ) : (
                      <GraduationCap className="h-4 w-4 text-[#4d7cff]" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">
                      {item.companyName || item.name}
                      <span className="text-gray-400 font-normal ml-2">{item.email}</span>
                    </p>
                  </div>
                  <StatusBadge sent={item.invitationSent} invitedAt={item.invitedAt} lastLoginAt={item.lastLoginAt} />
                  <span className="text-xs text-gray-400 flex-shrink-0">
                    {formatDate(item.invitedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ═══ Confirmation Dialog ════════════════════════════════════ */}
      <Dialog
        open={confirmDialog.open}
        onOpenChange={open => setConfirmDialog(prev => ({ ...prev, open }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Confirm {confirmDialog.label}
            </DialogTitle>
            <DialogDescription>
              You are about to send onboarding invitations to{' '}
              <strong>{confirmDialog.count} {confirmDialog.count === 1 ? 'user' : 'users'}</strong>.
              Each user will receive an email with their login credentials and a temporary password.
              They will be required to change their password after first login.
            </DialogDescription>
          </DialogHeader>
          {customMessage && (
            <div className="bg-gray-50 p-3 rounded-lg text-sm">
              <p className="text-xs font-medium text-gray-500 mb-1">Custom message included:</p>
              <p className="text-gray-700">{customMessage}</p>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDialog(prev => ({ ...prev, open: false }))}
              disabled={inviting}
            >
              Cancel
            </Button>
            <Button
              onClick={() => handleInvite(confirmDialog.action)}
              disabled={inviting}
              className="bg-[#0E0E23] hover:bg-[#4d7cff] text-white gap-2"
            >
              {inviting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {inviting ? 'Sending...' : 'Confirm & Send'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ═══ Result Dialog ══════════════════════════════════════════ */}
      <Dialog
        open={resultDialog.open}
        onOpenChange={open => setResultDialog(prev => ({ ...prev, open }))}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {resultDialog.success ? (
                <CheckCircle2 className="h-5 w-5 text-green-600" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-red-500" />
              )}
              {resultDialog.success ? 'Invitations Processed' : 'Invitation Failed'}
            </DialogTitle>
            <DialogDescription>{resultDialog.message}</DialogDescription>
          </DialogHeader>
          {resultDialog.summary && (
            <div className="grid grid-cols-3 gap-3 mt-2">
              <div className="text-center p-3 bg-gray-50 rounded-lg">
                <p className="text-2xl font-bold text-gray-700">{resultDialog.summary.total}</p>
                <p className="text-xs text-gray-500">Total</p>
              </div>
              <div className="text-center p-3 bg-green-50 rounded-lg">
                <p className="text-2xl font-bold text-green-600">{resultDialog.summary.invited}</p>
                <p className="text-xs text-green-600">Invited</p>
              </div>
              <div className="text-center p-3 bg-red-50 rounded-lg">
                <p className="text-2xl font-bold text-red-500">{resultDialog.summary.failed}</p>
                <p className="text-xs text-red-500">Failed</p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              onClick={() => setResultDialog(prev => ({ ...prev, open: false }))}
              className={resultDialog.success ? 'bg-[#0E0E23] hover:bg-[#4d7cff] text-white' : ''}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
