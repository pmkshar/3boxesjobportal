'use client'

/**
 * Reset-password view for the link emailed by /api/auth/forgot-password
 * (/reset-password?token=…). Shows the password policy live, then swaps to a
 * success panel with a sign-in shortcut.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, ChevronRight, Lock, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { ThreeBoxesLogo } from './LandingPage'

type TokenState = 'checking' | 'ready' | 'missing'

export function ResetPasswordView() {
  const [tokenState, setTokenState] = useState<TokenState>('checking')
  const [token, setToken] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<string[]>([])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const t = params.get('token')
    if (t) {
      setToken(t)
      setTokenState('ready')
    } else {
      setTokenState('missing')
    }
  }, [])

  const onPasswordChange = (value: string) => {
    setPassword(value)
    // Local, client-side check of the same policy the API enforces.
    const errors: string[] = []
    if (value.length < 8) errors.push('At least 8 characters')
    if (!/[A-Z]/.test(value)) errors.push('One uppercase letter')
    if (!/[a-z]/.test(value)) errors.push('One lowercase letter')
    if (!/[0-9]/.test(value)) errors.push('One number')
    if (!/[^A-Za-z0-9]/.test(value)) errors.push('One special character (!@#$…)')
    setFieldErrors(errors)
  }

  const submit = async () => {
    if (!password) {
      setError('Please choose a new password')
      return
    }
    if (fieldErrors.length > 0) {
      setError(`Password needs: ${fieldErrors.join(', ')}`)
      return
    }
    if (password !== confirm) {
      setError('The two passwords do not match')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setDone(true)
        toast.success('Password updated!')
      } else {
        setError(data.error || 'Could not reset the password. Please try again.')
        toast.error(data.error || 'Could not reset the password.')
      }
    } catch {
      setError('Network error. Please try again.')
      toast.error('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="border-b border-[#E4E7F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          <Link href="/" aria-label="3 Boxes Jobs home" className="flex items-center">
            <ThreeBoxesLogo size={190} />
          </Link>
          <Link href="/" className="flex items-center gap-1.5 text-sm font-medium text-[#0E0E23] hover:text-[#4d7cff]">
            Back to website
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <Card className="w-full max-w-md border-[#E4E7F0] shadow-lg">
          <CardContent className="p-6 sm:p-8">
            {tokenState === 'checking' && (
              <p className="text-sm text-[#7F839A] text-center py-6">Checking your reset link…</p>
            )}

            {tokenState === 'missing' && (
              <div className="space-y-4 text-center py-4">
                <XCircle className="h-10 w-10 text-red-500 mx-auto" />
                <h1 className="text-lg font-semibold text-[#0E0E23]">This link is missing its token</h1>
                <p className="text-sm text-[#7F839A]">
                  Password-reset links must be opened exactly as they were emailed. Request a fresh link from the sign-in page.
                </p>
                <Link href="/login">
                  <Button className="w-full h-11 bg-[#0E0E23] hover:bg-[#4d7cff]">Go to sign in</Button>
                </Link>
              </div>
            )}

            {tokenState === 'ready' && done && (
              <div className="space-y-5 text-center py-4">
                <div className="w-12 h-12 mx-auto rounded-full bg-green-50 border border-green-200 flex items-center justify-center">
                  <CheckCircle2 className="h-6 w-6 text-green-600" />
                </div>
                <div>
                  <h1 className="text-lg font-semibold text-[#0E0E23]">Password updated</h1>
                  <p className="text-sm text-[#7F839A] mt-1">Your password has been changed. Sign in with the new password.</p>
                </div>
                <Link href="/login">
                  <Button className="w-full h-11 bg-[#0E0E23] hover:bg-[#4d7cff]">Sign In <ChevronRight className="ml-1 h-4 w-4" /></Button>
                </Link>
              </div>
            )}

            {tokenState === 'ready' && !done && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#0E0E23]/10 flex items-center justify-center">
                    <Lock className="h-5 w-5 text-[#0E0E23]" />
                  </div>
                  <div>
                    <h1 className="text-lg font-semibold text-[#0E0E23]">Choose a new password</h1>
                    <p className="text-xs text-[#7F839A]">This link can be used once and expires 60 minutes after it was issued.</p>
                  </div>
                </div>

                <div>
                  <Label htmlFor="reset-password">New password</Label>
                  <div className="relative mt-1">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="reset-password"
                      type="password"
                      placeholder="Min 8 chars, uppercase, number, special"
                      value={password}
                      onChange={e => { onPasswordChange(e.target.value); setError(null) }}
                      className="pl-9 h-11"
                      autoComplete="new-password"
                      autoFocus
                    />
                  </div>
                  {password && fieldErrors.length > 0 && (
                    <ul className="mt-2 space-y-0.5">
                      {fieldErrors.map(err => (
                        <li key={err} className="text-xs text-orange-600 flex items-center gap-1.5">
                          <XCircle className="h-3 w-3" /> {err}
                        </li>
                      ))}
                    </ul>
                  )}
                  {password && fieldErrors.length === 0 && (
                    <p className="mt-2 text-xs text-green-700 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3 w-3" /> Meets the password policy
                    </p>
                  )}
                </div>

                <div>
                  <Label htmlFor="reset-confirm">Confirm new password</Label>
                  <div className="relative mt-1">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="reset-confirm"
                      type="password"
                      placeholder="Repeat the new password"
                      value={confirm}
                      onChange={e => { setConfirm(e.target.value); setError(null) }}
                      onKeyDown={e => e.key === 'Enter' && submit()}
                      className="pl-9 h-11"
                      autoComplete="new-password"
                    />
                  </div>
                  {confirm && confirm !== password && (
                    <p className="mt-1.5 text-xs text-red-600">The two passwords do not match.</p>
                  )}
                </div>

                {error && <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-sm text-red-600">{error}</div>}

                <Button className="w-full h-11 bg-[#0E0E23] hover:bg-[#4d7cff]" onClick={submit} disabled={loading}>
                  {loading ? 'Updating...' : 'Update password'} <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
