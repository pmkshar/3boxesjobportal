'use client'

import { useState } from 'react'

/** Public enquiry form on the Contact page — lands in the admin Enquiries view. */
export function EnquiryForm() {
  const [form, setForm] = useState({ name: '', email: '', phone: '', subject: '', message: '' })
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setState('sending')
    setError('')
    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not send your enquiry')
      setState('sent')
      setForm({ name: '', email: '', phone: '', subject: '', message: '' })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send your enquiry')
      setState('error')
    }
  }

  if (state === 'sent') {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-2xl text-white">✓</div>
        <h3 className="mt-3 text-lg font-bold text-emerald-900">Enquiry sent</h3>
        <p className="mt-1 text-sm text-emerald-700">Thank you — our team replies to every message, usually within one working day.</p>
        <button onClick={() => setState('idle')} className="mt-4 text-sm font-semibold text-emerald-800 underline">
          Send another message
        </button>
      </div>
    )
  }

  const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-100'
  const canSend = form.name.trim().length > 1 && form.email.includes('@') && form.message.trim().length > 4

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="enq-name" className="mb-1.5 block text-xs font-semibold text-slate-700">Your name *</label>
          <input id="enq-name" required value={form.name} onChange={set('name')} className={inputClass} placeholder="Jane Njeri" autoComplete="name" />
        </div>
        <div>
          <label htmlFor="enq-email" className="mb-1.5 block text-xs font-semibold text-slate-700">Email *</label>
          <input id="enq-email" required type="email" value={form.email} onChange={set('email')} className={inputClass} placeholder="you@example.com" autoComplete="email" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="enq-phone" className="mb-1.5 block text-xs font-semibold text-slate-700">Phone (optional)</label>
          <input id="enq-phone" value={form.phone} onChange={set('phone')} className={inputClass} placeholder="+254 …" autoComplete="tel" />
        </div>
        <div>
          <label htmlFor="enq-subject" className="mb-1.5 block text-xs font-semibold text-slate-700">Subject</label>
          <input id="enq-subject" value={form.subject} onChange={set('subject')} className={inputClass} placeholder="I need help with…" />
        </div>
      </div>
      <div>
        <label htmlFor="enq-message" className="mb-1.5 block text-xs font-semibold text-slate-700">Message *</label>
        <textarea id="enq-message" required rows={5} value={form.message} onChange={set('message')} className={inputClass} placeholder="Tell us how we can help — job seeker support, employer onboarding, partnership…" />
      </div>
      {state === 'error' && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={!canSend || state === 'sending'}
        className="w-full rounded-xl bg-blue-700 py-3 text-sm font-bold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-10"
      >
        {state === 'sending' ? 'Sending…' : 'Send enquiry'}
      </button>
    </form>
  )
}
