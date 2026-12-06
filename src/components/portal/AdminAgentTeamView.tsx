'use client'

/**
 * Admin → "Agent Team" — the AI team that works on the portal daily.
 * Shows every agent's role and responsibilities, the pending proposals waiting
 * for CEO approval (mahesh@marqaitech.com), and the daily-run history.
 * Approvals here use the same gate as the e-mail links — nothing applies
 * without an explicit decision.
 */

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Loader2, Play, ShieldCheck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api-client'

interface AgentMember {
  id: string
  slug: string
  name: string
  category: string
  focus: string
  responsibilities: string
  dailyDuty: string
  status: string
  lastRunAt: string | null
  totalRuns: number
  totalProposals: number
}

interface Proposal {
  id: string
  agentSlug: string
  title: string
  category: string
  summary: string
  details: string
  autoAppliable: boolean
  riskLevel: string
  status: string
  decidedBy: string | null
  createdAt: string
}

interface DailyLog {
  id: string
  summary: string
  reportSent: boolean
  createdAt: string
}

interface Payload {
  members: AgentMember[]
  proposals: Proposal[]
  logs: DailyLog[]
  ceoEmail: string
}

const STATUS_STYLES: Record<string, string> = {
  pending_approval: 'bg-amber-50 text-amber-700 border-amber-200',
  approved: 'bg-blue-50 text-blue-700 border-blue-200',
  applied: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-600 border-red-200',
}

const RISK_STYLES: Record<string, string> = {
  low: 'bg-emerald-50 text-emerald-700',
  medium: 'bg-amber-50 text-amber-700',
  high: 'bg-red-50 text-red-700',
}

export function AdminAgentTeamView() {
  const [data, setData] = useState<Payload | null>(null)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [deciding, setDeciding] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiFetch('/api/agents/proposals')
      if (!res.ok) throw new Error('Could not load the agent team')
      setData(await res.json())
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not load the agent team')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  async function decide(proposal: Proposal, decision: 'approve' | 'reject') {
    const label = decision === 'approve' ? 'Approve' : 'Reject'
    const warn = decision === 'approve' && !proposal.autoAppliable
      ? 'Approve this proposal? Code changes are queued as approved patches for the next release.'
      : `${label} this proposal?`
    if (!window.confirm(warn)) return
    setDeciding(proposal.id)
    try {
      const res = await apiFetch('/api/agents/proposals', {
        method: 'POST',
        body: JSON.stringify({ id: proposal.id, decision }),
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.message ?? result.error ?? 'Decision failed')
      toast.success(result.message ?? 'Decision recorded')
      load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Decision failed')
    } finally {
      setDeciding(null)
    }
  }

  async function runNow() {
    if (!window.confirm('Run the agent team now? Agents will check the portal, file up to 5 proposals and e-mail the daily report to the CEO.')) return
    setRunning(true)
    try {
      const res = await apiFetch('/api/agents/daily-run', { method: 'POST' })
      const result = await res.json()
      if (!res.ok) throw new Error(result.error ?? 'Run failed')
      toast.success(`Run complete: ${result.proposalsCreated ?? 0} proposals filed, report ${result.reportSent ? 'sent' : 'NOT sent'}`)
      load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Run failed')
    } finally {
      setRunning(false)
    }
  }

  const pending = data?.proposals.filter((p) => p.status === 'pending_approval') ?? []
  const decided = data?.proposals.filter((p) => p.status !== 'pending_approval').slice(0, 20) ?? []
  const categories = [...new Set((data?.members ?? []).map((m) => m.category))]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900">Agent Team</h1>
          <p className="text-sm text-slate-500">
            The AI team working on the portal daily. Every change waits for approval from{' '}
            <span className="font-semibold text-slate-700">{data?.ceoEmail ?? 'mahesh@marqaitech.com'}</span>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" /> CEO approval gate active
          </span>
          <button
            onClick={runNow}
            disabled={running}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-800 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {running ? 'Running…' : 'Run team now'}
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-14 text-slate-400">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
        </div>
      ) : (
        <>
          {/* Pending approvals */}
          <section>
            <h2 className="mb-2 text-sm font-bold text-slate-700">Pending approvals ({pending.length})</h2>
            {pending.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-400">
                Nothing waiting — run the team or wait for the next daily run (06:00 UTC).
              </p>
            ) : (
              <div className="space-y-3">
                {pending.map((p) => (
                  <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">{p.agentSlug}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${RISK_STYLES[p.riskLevel] ?? RISK_STYLES.medium}`}>{p.riskLevel} risk</span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{p.category}</span>
                      {p.autoAppliable && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">applies instantly on approval</span>}
                      <span className="ml-auto text-xs text-slate-400">{new Date(p.createdAt).toISOString().slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <h3 className="mt-2 font-bold text-slate-900">{p.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{p.summary}</p>
                    {p.details && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-xs font-semibold text-blue-700">View full details / patch</summary>
                        <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-700">{p.details}</pre>
                      </details>
                    )}
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={() => decide(p, 'approve')}
                        disabled={deciding === p.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {deciding === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />} Approve
                      </button>
                      <button
                        onClick={() => decide(p, 'reject')}
                        disabled={deciding === p.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-xs font-bold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* The team */}
          <section>
            <h2 className="mb-2 text-sm font-bold text-slate-700">The team ({data?.members.length ?? 0} agents)</h2>
            <div className="space-y-4">
              {categories.map((cat) => (
                <div key={cat}>
                  <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">{cat}</p>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(data?.members ?? []).filter((m) => m.category === cat).map((m) => {
                      let duties: string[] = []
                      try { duties = JSON.parse(m.responsibilities) as string[] } catch { duties = [] }
                      return (
                        <div key={m.id} className="rounded-xl border border-slate-200 bg-white p-4">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="font-bold text-slate-900">{m.name}</p>
                              <p className="text-xs text-slate-400">{m.slug}</p>
                            </div>
                            <div className="text-right text-xs text-slate-400">
                              <p>{m.totalRuns} runs</p>
                              <p>{m.totalProposals} proposals</p>
                            </div>
                          </div>
                          <p className="mt-2 text-sm text-slate-600">{m.focus}</p>
                          <p className="mt-2 text-xs font-semibold text-blue-800">Daily duty: {m.dailyDuty}</p>
                          {duties.length > 0 && (
                            <ul className="mt-2 space-y-1">
                              {duties.map((d, i) => (
                                <li key={i} className="flex gap-1.5 text-xs text-slate-500">
                                  <span aria-hidden className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-blue-600" />
                                  {d}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Decision history + daily logs */}
          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white">
              <p className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-700">Recent decisions</p>
              <ul className="divide-y divide-slate-100">
                {decided.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_STYLES[p.status] ?? ''}`}>{p.status.replace('_', ' ')}</span>
                    <span className="min-w-0 flex-1 truncate text-slate-600">{p.title}</span>
                    <span className="shrink-0 text-xs text-slate-400">{p.decidedBy ?? ''}</span>
                  </li>
                ))}
                {decided.length === 0 && <li className="px-4 py-4 text-xs text-slate-400">No decisions yet.</li>}
              </ul>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white">
              <p className="border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-700">Daily run history</p>
              <ul className="divide-y divide-slate-100">
                {(data?.logs ?? []).map((log) => (
                  <li key={log.id} className="flex items-center gap-2 px-4 py-2.5 text-sm">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${log.reportSent ? 'bg-emerald-500' : 'bg-red-400'}`} title={log.reportSent ? 'Report sent' : 'Report failed to send'} />
                    <span className="min-w-0 flex-1 text-slate-600">{log.summary}</span>
                    <span className="shrink-0 text-xs text-slate-400">{new Date(log.createdAt).toISOString().slice(0, 16).replace('T', ' ')}</span>
                  </li>
                ))}
                {(data?.logs ?? []).length === 0 && <li className="px-4 py-4 text-xs text-slate-400">No runs yet — click “Run team now”.</li>}
              </ul>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
