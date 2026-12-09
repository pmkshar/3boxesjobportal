'use client'

/**
 * Admin dashboard widgets — hand-rolled SVG charts and banner cards that
 * mirror the EmployX dashboard composition (donut with center label, stacked
 * monthly bars, smooth dual-series area chart with toggles, progress rings
 * and illustration banners). All charts are fed by live portal data.
 */

import { useMemo, useState } from 'react'
import { ArrowRight, Briefcase, ChevronRight } from 'lucide-react'

/* ─── Illustration scenes (simple flat SVGs, theme blues) ─────────────── */

export function BannerIllustration({ variant }: { variant: 'apps' | 'verify' | 'users' }) {
  if (variant === 'apps') {
    // Person reviewing documents at a desk.
    return (
      <svg viewBox="0 0 220 120" className="h-24 w-auto" aria-hidden>
        <ellipse cx="110" cy="108" rx="86" ry="8" fill="#EEF2FF" />
        <rect x="40" y="58" width="90" height="42" rx="6" fill="#4d7cff" opacity="0.14" />
        <rect x="52" y="46" width="66" height="40" rx="4" fill="#ffffff" stroke="#4d7cff" strokeOpacity="0.35" />
        <line x1="60" y1="56" x2="110" y2="56" stroke="#C7D4F4" strokeWidth="3" strokeLinecap="round" />
        <line x1="60" y1="64" x2="102" y2="64" stroke="#DCE5F7" strokeWidth="3" strokeLinecap="round" />
        <line x1="60" y1="72" x2="106" y2="72" stroke="#DCE5F7" strokeWidth="3" strokeLinecap="round" />
        <circle cx="160" cy="42" r="14" fill="#4d7cff" />
        <path d="M148 76c0-10 6-16 12-16s12 6 12 16v18h-24z" fill="#4d7cff" />
        <rect x="30" y="92" width="120" height="8" rx="4" fill="#4d7cff" opacity="0.35" />
        <circle cx="206" cy="30" r="6" fill="#0D9488" opacity="0.5" />
        <circle cx="22" cy="34" r="5" fill="#F59E0B" opacity="0.45" />
      </svg>
    )
  }
  if (variant === 'verify') {
    // Shield with a checkmark over documents.
    return (
      <svg viewBox="0 0 220 120" className="h-24 w-auto" aria-hidden>
        <ellipse cx="110" cy="108" rx="86" ry="8" fill="#E6F7F4" />
        <rect x="58" y="44" width="58" height="44" rx="5" fill="#ffffff" stroke="#0D9488" strokeOpacity="0.35" />
        <line x1="66" y1="56" x2="108" y2="56" stroke="#C7E8E3" strokeWidth="3" strokeLinecap="round" />
        <line x1="66" y1="66" x2="100" y2="66" stroke="#D5EFEA" strokeWidth="3" strokeLinecap="round" />
        <path d="M126 46l20 8v14c0 14-9 22-20 26-11-4-20-12-20-26V54z" fill="#0D9488" />
        <path d="M116 68l7 7 14-15" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <circle cx="176" cy="30" r="6" fill="#4d7cff" opacity="0.4" />
        <circle cx="30" cy="38" r="5" fill="#F59E0B" opacity="0.4" />
      </svg>
    )
  }
  // Group of people (user growth).
  return (
    <svg viewBox="0 0 220 120" className="h-24 w-auto" aria-hidden>
      <ellipse cx="110" cy="108" rx="86" ry="8" fill="#EEF2FF" />
      <circle cx="70" cy="52" r="13" fill="#F26405" />
      <path d="M56 88c0-12 6-19 14-19s14 7 14 19v6H56z" fill="#F26405" opacity="0.85" />
      <circle cx="110" cy="44" r="15" fill="#4d7cff" />
      <path d="M93 90c0-14 8-22 17-22s17 8 17 22v6H93z" fill="#4d7cff" />
      <circle cx="150" cy="52" r="13" fill="#0D9488" />
      <path d="M136 88c0-12 6-19 14-19s14 7 14 19v6h-28z" fill="#0D9488" opacity="0.85" />
      <circle cx="196" cy="28" r="6" fill="#7C5CFC" opacity="0.4" />
      <circle cx="26" cy="30" r="5" fill="#0D9488" opacity="0.4" />
    </svg>
  )
}

/* ─── Banner card (illustration + pill CTA) ───────────────────────────── */

export function DashboardBanner({ title, cta, onClick, variant }: {
  title: string
  cta: string
  onClick: () => void
  variant: 'apps' | 'verify' | 'users'
}) {
  return (
    <button onClick={onClick}
      className="group bg-white rounded-xl border border-[#E4E7F0] p-4 text-left flex flex-col justify-between shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] hover:shadow-md transition-shadow h-full">
      <div className="flex items-start justify-between gap-2">
        <p className="text-base font-bold text-[#0E0E23]">{title}</p>
        <BannerIllustration variant={variant} />
      </div>
      <span className="mt-2 inline-flex items-center justify-between gap-2 rounded-lg bg-[#EEF2FF] px-3 py-2 text-xs font-semibold text-[#4d7cff] group-hover:bg-[#DFE6FA] transition-colors">
        {cta}
        <ArrowRight className="h-3.5 w-3.5" />
      </span>
    </button>
  )
}

/* ─── Donut with center label ─────────────────────────────────────────── */

export function AdminDonut({ segments, centerLabel, centerValue, size = 200, thickness = 34 }: {
  segments: { label: string; value: number; color: string }[]
  centerLabel: string
  centerValue: string | number
  size?: number
  thickness?: number
}) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  let offset = 0
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#EEF2FF" strokeWidth={thickness} />
          {segments.map((s) => {
            const frac = s.value / total
            const dash = frac * circumference
            const el = (
              <circle key={s.label} cx={size / 2} cy={size / 2} r={radius} fill="none"
                stroke={s.color} strokeWidth={thickness}
                strokeDasharray={`${Math.max(dash - 2, 0)} ${circumference}`}
                strokeDashoffset={-offset} strokeLinecap="butt" />
            )
            offset += dash
            return el
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <p className="text-2xl font-bold text-[#0E0E23]">{centerValue}</p>
          <p className="text-xs text-[#7F839A]">{centerLabel}</p>
        </div>
      </div>
      <div className="flex items-center gap-5">
        {segments.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5 text-xs text-[#7F839A]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} /> {s.label}
          </span>
        ))}
      </div>
    </div>
  )
}

/* ─── Stacked monthly bars ────────────────────────────────────────────── */

export type MonthStack = { month: string; applied: number; shortlisted: number; hired: number }

export function AdminStackedBars({ data, height = 230 }: { data: MonthStack[]; height?: number }) {
  const max = Math.max(4, ...data.map((d) => d.applied + d.shortlisted + d.hired))
  return (
    <div>
      <div className="flex items-end gap-2 sm:gap-3" style={{ height }}>
        {data.map((d) => {
          const total = d.applied + d.shortlisted + d.hired
          const scale = (v: number) => `${(v / max) * 100}%`
          return (
            <div key={d.month} className="flex flex-1 flex-col items-center justify-end gap-1" title={`${d.month}: ${total}`}>
              <div className="flex w-full max-w-[26px] flex-col justify-end rounded-md overflow-hidden" style={{ height: '100%' }}>
                <div style={{ height: scale(d.hired), background: '#A1A4B5' }} className="w-full" />
                <div style={{ height: scale(d.shortlisted), background: '#22C55E' }} className="w-full" />
                <div style={{ height: scale(d.applied), background: '#4d7cff' }} className="w-full" />
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-2 flex gap-2 sm:gap-3">
        {data.map((d) => (
          <span key={d.month} className="flex-1 text-center text-[9px] text-[#7F839A]">{d.month}</span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-4">
        {[{ l: 'Applied', c: '#4d7cff' }, { l: 'Shortlisted', c: '#22C55E' }, { l: 'Hired', c: '#A1A4B5' }].map((x) => (
          <span key={x.l} className="inline-flex items-center gap-1.5 text-xs text-[#7F839A]">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: x.c }} /> {x.l}
          </span>
        ))}
      </div>
    </div>
  )
}

/* ─── Dual-series smooth area chart with a series toggle ──────────────── */

export type MonthSeries = { month: string; a: number; b: number }

export function AdminAreaChart({ data, height = 180 }: { data: MonthSeries[]; height?: number }) {
  const [showA, setShowA] = useState(true)
  const [showB, setShowB] = useState(true)
  const width = 320
  const max = Math.max(4, ...data.map((d) => Math.max(d.a, d.b)))
  const stepX = data.length > 1 ? width / (data.length - 1) : width
  const pointFor = (v: number, i: number): [number, number] => [i * stepX, height - 24 - (v / max) * (height - 40)]

  const smoothPath = (key: 'a' | 'b') => {
    const pts = data.map((d, i) => pointFor(d[key], i))
    if (pts.length < 2) return ''
    let path = `M ${pts[0][0]},${pts[0][1]}`
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]
      const [x1, y1] = pts[i]
      const cx = (x0 + x1) / 2
      path += ` C ${cx},${y0} ${cx},${y1} ${x1},${y1}`
    }
    return path
  }
  const areaPath = (key: 'a' | 'b') => {
    const line = smoothPath(key)
    if (!line) return ''
    const pts = data.map((d, i) => pointFor(d[key], i))
    return `${line} L ${pts[pts.length - 1][0]},${height - 24} L ${pts[0][0]},${height - 24} Z`
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-4">
        <button onClick={() => setShowA(!showA)} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7F839A]">
          <span className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${showA ? 'bg-[#22C55E]' : 'bg-[#E4E7F0]'}`}>
            <span className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${showA ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
          </span>
          Applications
        </button>
        <button onClick={() => setShowB(!showB)} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7F839A]">
          <span className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${showB ? 'bg-[#7C5CFC]' : 'bg-[#E4E7F0]'}`}>
            <span className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${showB ? 'translate-x-3.5' : 'translate-x-0.5'}`} />
          </span>
          Shortlisted
        </button>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1="0" x2={width} y1={height - 24 - f * (height - 40)} y2={height - 24 - f * (height - 40)}
            stroke="#EAEDF7" strokeWidth="1" strokeDasharray="3 4" />
        ))}
        <line x1="0" x2={width} y1={height - 24} y2={height - 24} stroke="#E4E7F0" strokeWidth="1" />
        {showA && <path d={areaPath('a')} fill="url(#gradA)" opacity="0.9" />}
        {showB && <path d={areaPath('b')} fill="url(#gradB)" opacity="0.9" />}
        {showA && <path d={smoothPath('a')} fill="none" stroke="#22C55E" strokeWidth="2.5" strokeLinecap="round" />}
        {showB && <path d={smoothPath('b')} fill="none" stroke="#7C5CFC" strokeWidth="2.5" strokeLinecap="round" />}
        <defs>
          <linearGradient id="gradA" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22C55E" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#22C55E" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="gradB" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7C5CFC" stopOpacity="0.30" />
            <stop offset="100%" stopColor="#7C5CFC" stopOpacity="0.02" />
          </linearGradient>
        </defs>
      </svg>
      <div className="mt-1 flex">
        {data.map((d) => <span key={d.month} className="flex-1 text-center text-[9px] text-[#7F839A]">{d.month}</span>)}
      </div>
    </div>
  )
}

/* ─── Progress ring stat ──────────────────────────────────────────────── */

export function AdminRingStat({ label, value, percent, color }: {
  label: string
  value: string | number
  percent: number
  color: string
}) {
  const size = 72
  const stroke = 8
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 p-4">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-[#7F839A] font-medium">{label}</p>
          <p className="text-2xl font-bold text-[#0E0E23] mt-1">{value}</p>
        </div>
        <div className="relative" style={{ width: size, height: size }}>
          <svg width={size} height={size} className="-rotate-90">
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#EEF2FF" strokeWidth={stroke} />
            <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke}
              strokeDasharray={`${(clamped / 100) * circumference} ${circumference}`} strokeLinecap="round" />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold text-[#0E0E23]">{clamped}%</span>
        </div>
      </div>
    </Card>
  )
}

/* ─── Top Active Jobs table rows ──────────────────────────────────────── */

export function TopJobsTable({ rows, onEdit }: {
  rows: { id: string; title: string; company?: string; count: number }[]
  onEdit?: (id: string) => void
}) {
  return (
    <div>
      <div className="flex items-center justify-between border-b border-[#E4E7F0] px-1 pb-2">
        <p className="text-xs font-semibold text-[#0E0E23]">Job title</p>
        <p className="text-xs font-semibold text-[#0E0E23]">Applications</p>
      </div>
      <div className="divide-y divide-[#F0F3F6]">
        {rows.map((r) => (
          <div key={r.id} className="flex items-center justify-between px-1 py-2.5">
            <div className="min-w-0">
              <p className="text-sm text-[#0E0E23] truncate">{r.title}</p>
              {r.company && <p className="text-[10px] text-[#7F839A] truncate">{r.company}</p>}
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="text-sm font-semibold text-[#0E0E23]">{r.count}</span>
              {onEdit && (
                <button onClick={() => onEdit(r.id)} title="Manage this job"
                  className="rounded-md p-1 text-[#A1A4B5] hover:bg-[#EEF2FF] hover:text-[#4d7cff]">
                  <Briefcase className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
        {rows.length === 0 && <p className="py-6 text-center text-sm text-[#7F839A]">No jobs with applications yet.</p>}
      </div>
    </div>
  )
}

/* Small local Card to keep this file dependency-light. */
function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-white rounded-xl border border-[#E4E7F0] shadow-[0_2px_5px_0_rgba(19,23,38,0.05)] ${className}`}>{children}</div>
}

/* ─── Month key helpers shared with the dashboard ─────────────────────── */

export function monthLabel(d: Date): string {
  return d.toLocaleString('en-US', { month: 'short' })
}

export function lastMonths(n: number): Date[] {
  const out: Date[] = []
  const now = new Date()
  for (let i = n - 1; i >= 0; i--) {
    out.push(new Date(now.getFullYear(), now.getMonth() - i, 1))
  }
  return out
}

export { Card as WidgetCard, ChevronRight }
