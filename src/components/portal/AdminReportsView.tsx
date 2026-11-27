'use client'

import { apiFetch } from '@/lib/api-client'
import { useState, useEffect } from 'react'
import { useTheme } from '@/lib/theme'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Loader2, Download, BarChart3, TrendingUp, Users, Building2,
  Brain, Target, DollarSign, Activity,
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

export function AdminReportsView() {
  const { theme } = useTheme()
  const [reportType, setReportType] = useState<ReportType>('revenue')
  const [months, setMonths] = useState('6')
  const [loading, setLoading] = useState(false)
  const [reportData, setReportData] = useState<any>(null)

  const fetchReport = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ type: reportType, months })
      const res = await apiFetch(`/api/admin/reports?${params}`)
      if (res.ok) {
        const data = await res.json()
        setReportData(data)
      }
    } catch (err) {
      console.error('Failed to fetch report:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchReport() }, [reportType, months])

  const exportCsv = () => {
    if (!reportData) return
    const csv: string[] = []

    if (reportData.data && Array.isArray(reportData.data)) {
      if (reportData.data.length > 0) {
        const keys = Object.keys(reportData.data[0])
        csv.push(keys.join(','))
        reportData.data.forEach((row: any) => {
          csv.push(keys.map(k => {
            const val = row[k]
            return typeof val === 'string' && val.includes(',') ? `"${val}"` : String(val ?? '')
          }).join(','))
        })
      }
    }

    const blob = new Blob([csv.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${reportType}-report.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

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
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-[#0f172a]">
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
    if (!reportData?.summary) return null
    const entries = Object.entries(reportData.summary)
    const icons = [DollarSign, TrendingUp, Users, Activity, Building2, Target]

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {entries.map(([key, value], i) => {
          const Icon = icons[i % icons.length]
          const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())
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
                  <p className="text-sm font-bold text-[#0f172a]">{displayVal}</p>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
    )
  }

  const renderReportContent = () => {
    if (!reportData) return null
    const { data, type } = reportData

    if (type === 'revenue' || type === 'growth' || type === 'user-activity' || type === 'company-activity') {
      if (!Array.isArray(data) || data.length === 0) {
        return <p className="text-sm text-[#66789C] text-center py-8">No data available for this report</p>
      }

      const columns = Object.keys(data[0])
      const chartValueKeys = columns.filter(k => k !== 'label' && typeof data[0][k] === 'number')

      return (
        <div className="space-y-6">
          {/* Bar Charts */}
          {chartValueKeys.map(key => {
            const label = key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())
            const colors = [theme.primary, '#014217', '#ea5703', '#0D9488', '#D97706']
            const colorIdx = chartValueKeys.indexOf(key)
            return (
              <Card key={key} className="border-[#E4E8EC]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold text-[#0f172a]">{label}</CardTitle>
                </CardHeader>
                <CardContent>
                  {renderBarChart(data, 'label', key, colors[colorIdx % colors.length])}
                </CardContent>
              </Card>
            )
          })}

          {/* Data Table */}
          <Card className="border-[#E4E8EC]">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-[#F9FAFB] hover:bg-[#F9FAFB]">
                      {columns.map(col => (
                        <TableHead key={col} className="text-xs font-semibold text-[#66789C]">
                          {col.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.map((row: any, i: number) => (
                      <TableRow key={i} className="hover:bg-[#F9FAFB]">
                        {columns.map(col => (
                          <TableCell key={col} className="text-sm text-[#0f172a]">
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
        </div>
      )
    }

    if (type === 'recruiter-performance') {
      if (!Array.isArray(data) || data.length === 0) {
        return <p className="text-sm text-[#66789C] text-center py-8">No recruiter data available</p>
      }
      const columns = Object.keys(data[0])
      return (
        <Card className="border-[#E4E8EC]">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F9FAFB] hover:bg-[#F9FAFB]">
                    {columns.map(col => (
                      <TableHead key={col} className="text-xs font-semibold text-[#66789C]">
                        {col.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.map((row: any, i: number) => (
                    <TableRow key={i} className="hover:bg-[#F9FAFB]">
                      {columns.map(col => (
                        <TableCell key={col} className="text-sm text-[#0f172a]">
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

    if (type === 'ai-accuracy') {
      return (
        <div className="space-y-3">
          {Array.isArray(data) && data.map((item: any, i: number) => (
            <Card key={i} className="border-[#E4E8EC]">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[#0f172a]">{item.metric}</span>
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

  const reportLabel = REPORT_TYPES.find(r => r.value === reportType)?.label || 'Report'

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0f172a]">Reports & Analytics</h2>
          <p className="text-sm text-[#66789C]">{reportLabel}</p>
        </div>
        <Button variant="outline" className="text-sm rounded-lg" onClick={exportCsv} disabled={!reportData}>
          <Download className="h-4 w-4 mr-1" /> Export CSV
        </Button>
      </div>

      {/* Report Type Selector + Date Range */}
      <Card className="border-[#E4E8EC]">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <Select value={reportType} onValueChange={v => setReportType(v as ReportType)}>
              <SelectTrigger className="w-full sm:w-[220px] h-9 text-sm bg-[#F9FAFB] border-[#E4E8EC] rounded-lg">
                <SelectValue placeholder="Report Type" />
              </SelectTrigger>
              <SelectContent>
                {REPORT_TYPES.map(r => (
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
      {loading ? (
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
