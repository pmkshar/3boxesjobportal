'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiErrorMessage, apiJson } from '@/lib/api-client'
import { getRoleLabel } from '@/lib/routes'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { AlertTriangle, CheckCircle2, MessageSquareHeart, RefreshCw, ThumbsDown, ThumbsUp } from 'lucide-react'

interface FeedbackRow {
  id: string
  user: { id: string; name: string; email: string; role: string } | null
  liked: boolean
  comment: string | null
  createdAt: string
  updatedAt: string
}

interface FeedbackResponse {
  summary: { total: number; liked: number; needsImprovement: number; withComment: number }
  feedback: FeedbackRow[]
}

const FILTERS = ['all', 'liked', 'needs-improvement'] as const
type Filter = (typeof FILTERS)[number]

const FILTER_LABELS: Record<Filter, string> = {
  all: 'All answers',
  liked: 'Liked (Yes)',
  'needs-improvement': 'Needs improvement (No)',
}

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

function ResponseBadge({ liked }: { liked: boolean }) {
  return liked ? (
    <Badge className="bg-emerald-50 text-emerald-700 border-0 rounded-full gap-1"><ThumbsUp className="h-3 w-3" /> Yes, good</Badge>
  ) : (
    <Badge className="bg-amber-50 text-amber-700 border-0 rounded-full gap-1"><ThumbsDown className="h-3 w-3" /> Needs work</Badge>
  )
}

function Kpi({ label, value, note, icon: Icon, color }: { label: string; value: number; note: string; icon: typeof ThumbsUp; color: string }) {
  return (
    <Card className="border-[#E4E8EC]">
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-[#66789C] uppercase tracking-wide">{label}</p>
            <p className="text-2xl font-bold text-[#0f172a] mt-1">{value.toLocaleString()}</p>
            <p className="text-xs text-[#66789C] mt-1.5">{note}</p>
          </div>
          <div className="h-10 w-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${color}14`, color }}>
            <Icon className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * Software Feedback section of the admin application (/feedback) — every answer collected by
 * the post-login "How is your experience?" popup: who answered, Yes/No, their comment when
 * they answered No, with summary counters and filters.
 */
export function SoftwareFeedbackView() {
  const [data, setData] = useState<FeedbackResponse | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [roleFilter, setRoleFilter] = useState<string>('all')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const result = await apiJson<FeedbackResponse>(`/api/admin/feedback?cb=${Date.now()}`)
      setData(result)
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load the software feedback'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const roles = useMemo(() => {
    const found = new Set<string>()
    ;(data?.feedback || []).forEach((row) => { if (row.user?.role) found.add(row.user.role) })
    return Array.from(found).sort()
  }, [data])

  const rows = useMemo(() => {
    let list = data?.feedback || []
    if (filter === 'liked') list = list.filter((row) => row.liked)
    if (filter === 'needs-improvement') list = list.filter((row) => !row.liked)
    if (roleFilter !== 'all') list = list.filter((row) => row.user?.role === roleFilter)
    return list
  }, [data, filter, roleFilter])

  const summary = data?.summary || { total: 0, liked: 0, needsImprovement: 0, withComment: 0 }
  const likedPercent = summary.total > 0 ? Math.round((summary.liked / summary.total) * 100) : 0

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0f172a]">Software Feedback</h2>
          <p className="text-sm text-[#66789C]">
            Answers from the “How is your experience?” popup users see after logging in.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} className="border-[#E4E8EC] text-[#0f172a]">
          {loading ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5 mr-1.5" />} Refresh
        </Button>
      </div>

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </div>
      ) : !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-28 rounded-xl" />)}
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi label="Responses" value={summary.total} note="users who answered" icon={MessageSquareHeart} color="#014217" />
            <Kpi label="Happy users" value={summary.liked} note={`${likedPercent}% of all answers`} icon={ThumbsUp} color="#0D9488" />
            <Kpi label="Needs improvement" value={summary.needsImprovement} note="answered “No”" icon={ThumbsDown} color="#f26405" />
            <Kpi label="With comments" value={summary.withComment} note="written feedback" icon={CheckCircle2} color="#2563EB" />
          </div>

          <Card className="border-[#E4E8EC]">
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <CardTitle className="text-base font-semibold text-[#0f172a]">All answers ({rows.length})</CardTitle>
                <div className="flex flex-wrap gap-2">
                  {FILTERS.map((option) => (
                    <button key={option} type="button" onClick={() => setFilter(option)}
                      className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                        filter === option ? 'bg-[#014217] text-white' : 'bg-white text-[#66789C] hover:text-[#0f172a] border border-[#E4E8EC]'
                      }`}>
                      {FILTER_LABELS[option]}
                    </button>
                  ))}
                  {roles.length > 0 && (
                    <Select value={roleFilter} onValueChange={setRoleFilter}>
                      <SelectTrigger className="w-[170px] h-9 text-sm bg-white border-[#E4E8EC] rounded-lg">
                        <SelectValue placeholder="All roles" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All roles</SelectItem>
                        {roles.map((role) => <SelectItem key={role} value={role}>{getRoleLabel(role)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-lg border border-[#E4E8EC]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs font-semibold text-[#66789C] uppercase">User</TableHead>
                      <TableHead className="text-xs font-semibold text-[#66789C] uppercase">Role</TableHead>
                      <TableHead className="text-xs font-semibold text-[#66789C] uppercase">Answer</TableHead>
                      <TableHead className="text-xs font-semibold text-[#66789C] uppercase min-w-[260px]">Comment</TableHead>
                      <TableHead className="text-xs font-semibold text-[#66789C] uppercase">Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="text-sm">
                          <p className="font-medium text-[#0f172a]">{row.user?.name || 'Deleted user'}</p>
                          <p className="text-xs text-[#66789C]">{row.user?.email || '—'}</p>
                        </TableCell>
                        <TableCell className="text-sm text-[#66789C]">{row.user ? getRoleLabel(row.user.role) : '—'}</TableCell>
                        <TableCell><ResponseBadge liked={row.liked} /></TableCell>
                        <TableCell className="text-sm text-[#0f172a]">
                          {row.comment ? row.comment : <span className="text-[#66789C]">{row.liked ? '—' : 'No comment given'}</span>}
                        </TableCell>
                        <TableCell className="text-sm text-[#66789C] whitespace-nowrap">{formatDate(row.updatedAt)}</TableCell>
                      </TableRow>
                    ))}
                    {rows.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center py-8 text-sm text-[#66789C]">
                          No answers yet. The popup appears for users after they log in.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
