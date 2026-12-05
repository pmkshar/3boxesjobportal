/**
 * The approval gate — the only path from proposal to change.
 * CEO (mahesh@marqaitech.com) approves via the e-mail links or the admin UI;
 * auto-appliable proposals apply immediately, code/security proposals are
 * marked approved for implementation and downloadable as patches.
 */

import { db } from '@/lib/db'
import { sendEmail } from '@/lib/email/sender'
import { SITE_NAME, CEO_EMAIL } from '@/lib/agent-team'

export type Decision = 'approve' | 'reject'

export async function decideProposal(id: string, token: string, decision: Decision, decidedBy: string): Promise<{ ok: boolean; message: string }> {
  const proposal = await db.agentProposal.findUnique({ where: { id } })
  if (!proposal) return { ok: false, message: 'Proposal not found' }
  if (proposal.approvalToken !== token) return { ok: false, message: 'Invalid approval token — use the link from the latest proposal e-mail' }
  if (proposal.status !== 'pending_approval') return { ok: false, message: `This proposal was already ${proposal.status.replace('_', ' ')}` }

  const now = new Date()
  if (decision === 'reject') {
    await db.agentProposal.update({ where: { id }, data: { status: 'rejected', decidedBy, decidedAt: now } })
    await sendEmail({
      to: CEO_EMAIL,
      subject: `[${SITE_NAME}] Rejected: ${proposal.title}`,
      html: `<p style="font-family:Arial">The proposal from <b>${proposal.agentSlug}</b> was rejected by ${decidedBy}. No changes were made.</p>`,
    }).catch(() => {})
    return { ok: true, message: 'Rejected — no changes were made.' }
  }

  let applied = false
  if (proposal.autoAppliable && proposal.applyAction) {
    try {
      if (proposal.applyAction.startsWith('update_meta:')) {
        const slug = proposal.applyAction.split(':')[1]
        await db.sitePage.update({ where: { slug }, data: { metaDescription: proposal.applyPayload ?? '' } })
        applied = true
      } else if (proposal.applyAction === 'publish_blog') {
        const article = JSON.parse(proposal.applyPayload || '{}') as { slug?: string; title?: string; excerpt?: string; body?: string; tags?: string }
        if (article.slug && article.title && article.body) {
          await db.blogPost.upsert({
            where: { slug: article.slug },
            create: { slug: article.slug, title: article.title, excerpt: article.excerpt ?? null, content: article.body, author: 'SEO Content Writer (agent)', tags: article.tags ?? null, published: true },
            update: { title: article.title, excerpt: article.excerpt ?? null, content: article.body, published: true },
          })
          applied = true
        }
      } else if (proposal.applyAction.startsWith('send_reply:')) {
        const enquiryId = proposal.applyAction.split(':')[1]
        const payload = JSON.parse(proposal.applyPayload || '{}') as { to?: string; subject?: string; body?: string }
        if (payload.to && payload.subject && payload.body) {
          const mail = await sendEmail({ to: payload.to, subject: payload.subject, html: `<div style="font-family:Arial;white-space:pre-wrap">${payload.body.replace(/</g, '&lt;')}</div>` })
          await db.enquiry.update({ where: { id: enquiryId }, data: { status: mail.success ? 'replied' : 'reply_failed' } })
          applied = mail.success
        }
      }
    } catch (error) {
      console.error('[agent-decide] apply failed:', error)
    }
  }

  await db.agentProposal.update({
    where: { id },
    data: { status: applied ? 'applied' : 'approved', decidedBy, decidedAt: now, appliedAt: applied ? now : null },
  })

  const category = proposal.category
  await sendEmail({
    to: CEO_EMAIL,
    subject: `[${SITE_NAME}] ${applied ? 'Approved & applied' : 'Approved for implementation'}: ${proposal.title}`,
    html: `<div style="font-family:Arial;max-width:640px">
      <p><b>${proposal.agentSlug}</b> proposal was approved by ${decidedBy}.</p>
      <p>${applied
        ? `The change is now live: <b>${category === 'seo' ? 'metadata updated' : category === 'content' ? 'article published to /blog' : 'reply sent'}</b>.`
        : 'The change is marked approved and its patch is downloadable from the admin Agent Team page for implementation in the next release.'}</p>
      <p style="color:#64748b;font-size:13px">Proposal: ${proposal.title}</p>
    </div>`,
  }).catch(() => {})

  return {
    ok: true,
    message: applied
      ? `Approved and applied — ${category === 'content' ? 'the article is live on /blog' : category === 'seo' ? 'the metadata is updated' : 'the reply has been sent'}.`
      : 'Approved. The patch is queued for implementation in the next release.',
  }
}
