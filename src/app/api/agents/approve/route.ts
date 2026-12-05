/**
 * CEO approval links from the proposal e-mails.
 *
 *   GET /api/agents/approve?id=…&token=…&decision=approve|reject
 *
 * Public-by-token: the 24-byte random token in each e-mail is the credential.
 * Renders a small confirmation page instead of JSON so it works from e-mail.
 */

import { NextRequest } from 'next/server'
import { decideProposal, type Decision } from '@/lib/agent-decide'
import { siteUrl } from '@/lib/agent-team'

export const dynamic = 'force-dynamic'

function page(title: string, body: string, ok: boolean): Response {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — 3 Boxes Jobs</title>
<style>body{font-family:Arial,Helvetica,sans-serif;background:#f1f5f9;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px}
.card{background:#fff;border-radius:16px;max-width:480px;padding:32px;box-shadow:0 8px 30px rgba(2,32,82,.12);text-align:center}
h1{color:${ok ? '#0a7d43' : '#b91c1c'};font-size:20px;margin:0 0 12px}p{color:#475569;font-size:14px;line-height:1.6}
a{color:#1d4ed8;font-weight:bold}</style></head>
<body><div class="card"><h1>${title}</h1><p>${body}</p><p><a href="${siteUrl()}/agent-team">Open the Agent Team page</a></p></div></body></html>`
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id') ?? ''
  const token = request.nextUrl.searchParams.get('token') ?? ''
  const decisionRaw = (request.nextUrl.searchParams.get('decision') ?? '').toLowerCase()
  const decision: Decision | null = decisionRaw === 'approve' ? 'approve' : decisionRaw === 'reject' ? 'reject' : null

  if (!id || !token || !decision) {
    return page('Invalid link', 'This approval link is incomplete. Use the Approve or Reject button from the proposal e-mail.', false)
  }

  const result = await decideProposal(id, token, decision, 'CEO (e-mail approval)')
  return page(
    result.ok ? (decision === 'approve' ? 'Decision recorded' : 'Proposal rejected') : 'Not processed',
    result.message,
    result.ok,
  )
}
