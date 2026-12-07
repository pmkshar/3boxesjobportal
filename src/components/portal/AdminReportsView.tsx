'use client'

/**
 * Admin → Reports — live analytics over the real database.
 *
 * The figures refresh automatically every 60 seconds (plus manual refresh), a "Today,
 * live" strip polls its own lightweight endpoint, and API/database failures are shown
 * in a visible banner instead of leaving the page silently empty.
 */

import { apiFetch } from '@/lib/api-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTheme } from '@/lib/theme'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  AlertTriangle, Activity, BarChart3, Brain, Briefcase, Building2, CalendarCheck,
  CheckCircle2, DollarSign, Download, FileText, Loader2, LogIn, RefreshCw, Target, TrendingUp, UserPlus, Users,
} from 'lucide-react'

const REPORT_TYPES = [
  { value: 'revenue', label: 'Revenue', icon: DollarSign },
  { value: 'growth', label: 'Platform Growth', icon: TrendingUp },
  { value: 'user-activity', label: 'User Activity', icon: Users },
  { value: 'company-activity', label: 'Company Activity', icon: Building2 },
  { value: 'recruiter-performance', label: 'Recruiter Performance', icon: Target },
  { value: 'ai-accuracy', label: 'AI Accuracy', icon: Brain },
] as const

type ReportType = typeof REPORT_TYPES[number]['value']

const LIVE_CARDS: Array<{ key: string; label: string; icon: typeof Users }> = [
  { key: 'newUsers', label: 'New users', icon: UserPlus },
  { key: 'applications', label: 'Applications', icon: FileText },
  { key: 'newJobs', label: 'Jobs posted', icon: Briefcase },
  { key: 'loginEvents', label: 'Sign-ins', icon: LogIn },
  { key: 'interviewsToday', label: 'Interviews today', icon: CalendarCheck },
  { key: 'offers', label: 'Offers', icon: CheckCircle2 },
]

interface ReportPayload {
  data?: any[]
  summary?: Record<string, string | number>
  error?: string
  type?: string
}

interface LivePayload {
  summary?: Record<string, number>
  error?: string
  date?: string
}

const REFRESH_MS = 60_000

export function AdminReportsView() {
  const { theme } = useTheme()
  const [reportType, setReportType] = useState<ReportType>('revenue')
  const [months, setMonths] = useState('6')
  const [loading, setLoading] = useState(false)
  const [reportData, setReportData] = useState<ReportPayload | null>(null)
  const [live, setLive] = useState<LivePayload | null>(null)
  const [updatedAt, setUpdatedAt] = useState<string>('')
  const [tick, setTick] = useState(0) // manual + auto refresh trigger
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)

  const fetchReport = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ type: reportType, months })
      const res = await apiFetch(`/api/admin/reports?${params}`)
      const data = (await res.json().catch(() => null)) as ReportPayload | null
      setReportData(data)
    } catch {
      setReportData({ error: 'Could not reach the reports API — check the connection and refresh.' })
    } finally {
      setLoading(false)
    }
  }, [reportType, months])

  const fetchLive = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/reports?type=live')
      const data = (await res.json().catch(() => null)) as LivePayload | null
      setLive(data)
    } catch {
      setLive({ error: 'Live counters unavailable' })
    }
    setUpdatedAt(new Date().toLocaleTimeString())
  }, [])

  useEffect(() => { fetchReport() }, [fetchReport])
  useEffect(() => {
    fetchLive()
    timer.current = setInterval(() => { fetchLive(); fetchReport() }, REFRESH_MS)
    return () => { if (timer.current) clearInterval(timer.current) }
  }, [fetchLive, fetchReport, tick])

  const refreshNow = () => {
    fetchLive()
    fetchReport()
    setTick((t) => t + 1)
  }

  const exportCsv = () => {
    if (!reportData?.data || !Array.isArray(reportData.data) || reportData.data.length === 0) return
    const csv: string[] = []
    const keys = Object.keys(reportData.data[0])
    csv.push(keys.join(','))
    reportData.data.forEach((row: any) => {
      csv.push(keys.map((k) => {
        const val = row[k]
        return typeof val === 'string' && val.includes(',') ? `"${val}"` : String(val ?? '')
      }).join(','))
    })
    const blob = new Blob([csv.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${reportType}-report.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const renderLiveStrip = () => (
    <Card className="border-[#E4E8EC]">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold text-[#05264e]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Today, live{live?.date ? ` — ${live.date}` : ''}
          </CardTitle>
          <span className="text-xs text-[#66789C]">updates every minute · as of {updatedAt || '…'}</span>
        </div>
      </CardHeader>
      <CardContent>
        {live?.error && !live.summary ? (
          <p className="text-sm text-[#66789C]">Live counters are unavailable right now — they will come back automatically.</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {LIVE_CARDS.map(({ key, label, icon: Icon }) => {
              const value = live?.summary?.[key]
              const display = value == null || (typeof value === 'number' && value < 0) ? '—' : value.toLocaleString()
              return (
                <div key={key} className="rounded-xl border border-[#E4E8EC] bg-[#F9FAFB] p-3">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: `${theme.primary}12`, color: theme.primary }}>
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#66789C]">{label}</p>
                      <p className="text-sm font-bold text-[#05264e]">{display}</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )

  const renderBarChart = (data: any[], labelKey: string, valueKey: string, color: string = theme.primary) => {
    const maxVal = Math.max(...data.map(d => d[valueKey] || 0), 1)
    return (
      <div className="space-y-2">
        {data.map((d, i) => {
          const val = d[valueKey] || 0
          const pct = (val / maxVal) * 100
          return (
            <div key={i} className="flex items-center gap-3">
              <span className="text-xs text-[#66789C] w-20 text-right flex-shrink-0 truncate">{d[labelKey]}</span>
              <div className="flex-1 h-6 bg-[#F9FAFB] rounded-md overflow-hidden relative">
                <div className="h-full rounded-md transition-all duration-500"
                  style={{ width: `${pct}%`, backgroundColor: color }} />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#05264e]">
                  {typeof val === 'number' ? val.toLocaleString() : val}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const renderSummaryCards = () => {
    if (!reportData?.summary || Object.keys(reportData.summary).length === 0) return null
    const entries = Object.entries(reportData.summary)
    const icons = [DollarSign, TrendingUp, Users, Activity, Building2, Target]

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {entries.map(([key, value], i) => {
          const Icon = icons[i % icons.length]
          const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase())
          const displayVal = typeof value === 'number' ? value.toLocaleString() : String(value)
          return (
            <Card key={key} className="border-[#E4E8EC]">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg flex items-center justify-center"
                  style={{ backgroundColor: `${theme.primary}12`, color: theme.primary }}>
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs text-[#66789C]">{label}</p>
                  <p className="text-sm font-bold text-[#05264e]">{displayVal}</p>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    )
  }

  const renderDataTable = (data: any[]) => {
    const columns = Object.keys(data[0])
    return (
      <Card className="border-[#E4E8EC]">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#F9FAFB] hover:bg-[#F9FAFB]">
                  {columns.map((col) => (
                    <TableHead key={col} className="text-xs font-semibold text-[#66789C]">
                      {col.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase())}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((row: any, i: number) => (
                  <TableRow key={i} className="hover:bg-[#F9FAFB]">
                    {columns.map((col) => (
                      <TableCell key={col} className="text-sm text-[#05264e]">
                        {typeof row[col] === 'number' ? row[col].toLocaleString() : String(row[col] ?? '')}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    )
  }

  const renderReportContent = () => {
    if (!reportData) return null
    const { data, type } = reportData

    if (type === 'revenue' || type === 'growth' || type === 'user-activity' || type === 'company-activity') {
      if (!Array.isArray(data) || data.length === 0) {
        return <p className="text-sm text-[#66789C] text-center py-8">No data available for this report yet — figures appear as the platform is used.</p>
      }

      const columns = Object.keys(data[0])
      const chartValueKeys = columns.filter((k) => k !== 'label' && typeof data[0][k] === 'number')
      const colors = [theme.primary, '#05264e', '#ea5703', '#0D9488', '#D97706']

      return (
        <div className="space-y-6">
          {chartValueKeys.map((key) => {
            const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase())
            return (
              <Card key={key} className="border-[#E4E8EC]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-[#05264e]">{label}</CardTitle>
                </CardHeader>
                <CardContent>
                  {renderBarChart(data, 'label', key, colors[chartValueKeys.indexOf(key) % colors.length])}
                </CardContent>
              </Card>
            )
          })}
          {renderDataTable(data)}
        </div>
      )
    }

    if (type === 'recruiter-performance') {
      if (!Array.isArray(data) || data.length === 0) {
        return <p className="text-sm text-[#66789C] text-center py-8">No recruiter data available yet.</p>
      }
      return renderDataTable(data)
    }

    if (type === 'ai-accuracy') {
      return (
        <div className="space-y-3">
          {Array.isArray(data) && data.map((item: any, i: number) => (
            <Card key={i} className="border-[#E4E8EC]">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[#05264e]">{item.metric}</span>
                  <span className="text-lg font-bold" style={{ color: theme.primary }}>{item.value}{item.max ? `/${item.max}` : ''}</span>
                </div>
                {item.max && (
                  <div className="mt-2 h-2 bg-[#F9FAFB] rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${(parseFloat(item.value) / item.max) * 100}%`, backgroundColor: theme.primary }} />
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )
    }

    return null
  }

  const reportLabel = REPORT_TYPES.find((r) => r.value === reportType)?.label || 'Report'
  const errorMessage = reportData?.error

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#05264e]">Reports &amp; Analytics</h2>
          <p className="text-sm text-[#66789C]">
            {reportLabel} · live from the database
            {updatedAt ? ` · updated ${updatedAt}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="text-sm rounded-lg" onClick={refreshNow} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh
          </Button>
          <Button variant="outline" className="text-sm rounded-lg" onClick={exportCsv} disabled={!reportData?.data || !Array.isArray(reportData.data) || reportData.data.length === 0}>
            <Download className="h-4 w-4 mr-1" /> Export CSV
          </Button>
        </div>
      </div>

      {/* Visible failure banner — the page never fails silently again */}
      {errorMessage && (
        <Card className="border-amber-300 bg-amber-50">
          <CardContent className="flex items-start gap-2 p-4 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </CardContent>
        </Card>
      )}

      {/* Today, live — polls every minute */}
      {renderLiveStrip()}

      {/* Report Type Selector + Date Range */}
      <Card className="border-[#E4E8EC]">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <Select value={reportType} onValueChange={(v) => setReportType(v as ReportType)}>
              <SelectTrigger className="w-full sm:w-[220px] h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg">
                <SelectValue placeholder="Report Type" />
              </SelectTrigger>
              <SelectContent>
                {REPORT_TYPES.map((r) => (
                  <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={months} onValueChange={setMonths}>
              <SelectTrigger className="w-full sm:w-[160px] h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg">
                <SelectValue placeholder="Time Range" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="3">Last 3 months</SelectItem>
                <SelectItem value="6">Last 6 months</SelectItem>
                <SelectItem value="12">Last 12 months</SelectItem>
                <SelectItem value="24">Last 24 months</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Summary Cards */}
      {renderSummaryCards()}

      {/* Report Content */}
      {loading && !reportData ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin" style={{ color: theme.primary }} />
          <span className="ml-2 text-sm text-[#66789C]">Generating report...</span>
        </div>
      ) : (
        renderReportContent()
      )}
    </div>
  )
}
