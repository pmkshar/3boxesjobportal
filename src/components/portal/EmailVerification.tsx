'use client'

/**
 * Email confirmation (6-digit OTP) and forgot-password panels shared by the
 * login and register pages.
 */

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Mail, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const RESEND_COOLDOWN = 60

function OtpBoxes({ digits, onChange }: { digits: string[]; onChange: (index: number, value: string) => void }) {
  const handleKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      const prev = document.getElementById(`email-otp-${index - 1}`)
      if (prev) prev.focus()
    }
  }
  return (
    <div className="flex justify-center gap-2">
      {digits.map((digit, index) => (
        <Input
          key={index}
          id={`email-otp-${index}`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={1}
          value={digit}
          onChange={e => onChange(index, e.target.value)}
          onKeyDown={e => handleKeyDown(index, e)}
          className="w-11 h-12 text-center text-lg font-bold border-2 focus:border-[#0E0E23] rounded-lg"
          autoFocus={index === 0}
        />
      ))}
    </div>
  )
}

/** Shown after signup (or a gated login) until the visitor confirms their email by OTP. */
export function EmailVerificationPanel({ email, onVerified }: { email: string; onVerified?: () => void }) {
  const [digits, setDigits] = useState(['', '', '', '', '', ''])
  const [loading, setLoading] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    timerRef.current = setInterval(() => {
      setCooldown(c => (c > 0 ? c - 1 : 0))
    }, 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [])

  const setDigit = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return
    const next = [...digits]
    next[index] = value.slice(-1)
    setDigits(next)
    if (value && index < 5) {
      const input = document.getElementById(`email-otp-${index + 1}`)
      if (input) input.focus()
    }
  }

  const verify = async () => {
    const otp = digits.join('')
    if (otp.length !== 6) {
      setError('Please enter the complete 6-digit code')
      return
    }
    setVerifying(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setDone(true)
        toast.success(data.message || 'Email confirmed!')
        onVerified?.()
      } else {
        setError(data.error || 'Invalid code. Please try again.')
        toast.error(data.error || 'Invalid code. Please try again.')
        setDigits(['', '', '', '', '', ''])
      }
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setVerifying(false)
    }
  }

  const resend = async () => {
    if (cooldown > 0) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setCooldown(RESEND_COOLDOWN)
        toast.success(data.message || `A new code was sent to ${email}`)
      } else {
        toast.error(data.error || 'Could not resend the code. Please try again.')
      }
    } catch {
      toast.error('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (done) {
    return (
      <div className="space-y-5 mt-6 text-center">
        <div className="w-12 h-12 mx-auto rounded-full bg-green-50 border border-green-200 flex items-center justify-center">
          <CheckCircle2 className="h-6 w-6 text-green-600" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">Email confirmed!</h2>
          <p className="text-sm text-[#7F839A] mt-1">Your account is ready. Sign in to start using 3 Boxes Jobs.</p>
        </div>
        <Link href={`/login?email=${encodeURIComponent(email)}`}>
          <Button className="w-full h-11 bg-[#0E0E23] hover:bg-[#4d7cff]">Sign In</Button>
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-5 mt-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-[#0E0E23]/10 flex items-center justify-center">
          <Mail className="h-5 w-5 text-[#0E0E23]" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">Confirm your email</h2>
          <p className="text-xs text-[#7F839A]">We sent a 6-digit code to <span className="font-medium text-[#0E0E23]">{email}</span></p>
        </div>
      </div>

      <OtpBoxes digits={digits} onChange={setDigit} />

      {error && <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-sm text-red-600">{error}</div>}

      <Button className="w-full h-11 bg-[#0E0E23] hover:bg-[#4d7cff]" onClick={verify} disabled={verifying}>
        {verifying ? 'Verifying...' : 'Verify Email'} <ShieldCheck className="ml-1 h-4 w-4" />
      </Button>

      <p className="text-center text-sm text-[#7F839A]">
        Didn&apos;t get the code?{' '}
        <button
          onClick={resend}
          disabled={cooldown > 0 || loading}
          className="font-semibold text-[#0E0E23] hover:text-[#4d7cff] disabled:text-gray-400 disabled:cursor-not-allowed"
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : loading ? 'Sending...' : 'Resend code'}
        </button>
      </p>
    </div>
  )
}

/** Forgot-password request panel — swaps in for the login form. */
export function ForgotPasswordPanel({ onBack, initialEmail }: { onBack: () => void; initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail || '')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!email) {
      setError('Please enter the email address on your account')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setSent(true)
      } else {
        setError(data.error || 'Could not send the reset email. Please try again.')
        toast.error(data.error || 'Could not send the reset email. Please try again.')
      }
    } catch {
      setError('Network error. Please try again.')
      toast.error('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <div className="space-y-5 mt-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-green-50 border border-green-200 flex items-center justify-center">
            <Mail className="h-5 w-5 text-green-600" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#0E0E23]">Check your inbox</h2>
            <p className="text-xs text-[#7F839A]">A password-reset link was sent to <span className="font-medium text-[#0E0E23]">{email}</span></p>
          </div>
        </div>
        <p className="text-sm text-[#7F839A]">
          The link is valid for <strong>60 minutes</strong> and can be used once. If it doesn&apos;t arrive within a few minutes, check your spam folder.
        </p>
        <button onClick={onBack} className="flex items-center gap-1.5 text-sm font-medium text-[#0E0E23] hover:text-[#4d7cff]">
          <ArrowLeft className="h-4 w-4" /> Back to sign in
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4 mt-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-[#0E0E23]/10 flex items-center justify-center">
          <LockIcon />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-[#0E0E23]">Forgot your password?</h2>
          <p className="text-xs text-[#7F839A]">Enter your account email and we&apos;ll send you a reset link.</p>
        </div>
      </div>

      <div>
        <Label htmlFor="forgot-email">Email</Label>
        <div className="relative mt-1">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            id="forgot-email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={e => { setEmail(e.target.value); setError(null) }}
            onKeyDown={e => e.key === 'Enter' && submit()}
            className="pl-9 h-11"
            autoComplete="email"
            autoFocus
          />
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-sm text-red-600">{error}</div>}

      <Button className="w-full h-11 bg-[#0E0E23] hover:bg-[#4d7cff]" onClick={submit} disabled={loading}>
        {loading ? 'Sending...' : 'Send reset link'} <Mail className="ml-1 h-4 w-4" />
      </Button>

      <button onClick={onBack} className="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-700">
        <ArrowLeft className="h-4 w-4" /> Back to sign in
      </button>
    </div>
  )
}

function LockIcon() {
  return (
    <svg className="h-5 w-5 text-[#0E0E23]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 118 0v4" />
    </svg>
  )
}
