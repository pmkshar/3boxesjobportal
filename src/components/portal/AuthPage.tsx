'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { signIn } from 'next-auth/react'
import {
  ArrowLeft, Briefcase, Building2, CheckCircle2, ChevronRight, Lock, Mail, Shield, Smartphone, UserCheck, Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAuthStore } from '@/lib/store'
import { postLoginPath, readQueryParam } from '@/lib/auth-redirect'
import { trackEvent } from '@/lib/analytics-tracking'
import { getDemoCredentials, getEnvironmentLabel, isDemoEnvironment, type DemoRole } from '@/lib/demo-credentials'
import { ThreeBoxesLogo } from './LandingPage'
import { RegisterForm } from './RegisterForm'

export type AuthMode = 'login' | 'register'

const AUTH_MODES: readonly AuthMode[] = ['login', 'register']

const demoIconMap: Record<string, typeof Users> = {
  JOB_SEEKER: Users,
  CORPORATE: Building2,
  RECRUITER: UserCheck,
  SUPER_ADMIN: Briefcase,
  ADMIN: Briefcase,
  HR_MANAGER: Users,
  INTERVIEWER: UserCheck,
}

const brandPoints = [
  'AI-powered job matching based on your real skills',
  'ATS-friendly resume builder and resume score',
  'AI mock interviews with instant feedback',
  'Free for job seekers, employers and recruiters',
]

function GoogleIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.71 7.73 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.73 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  )
}

function LinkedInIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.139 1.45-2.139 2.935v5.671H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" fill="#0A66C2" />
    </svg>
  )
}

function MicrosoftIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M11.4 24H0V12.6h11.4V24z" fill="#F25022" />
      <path d="M24 24H12.6V12.6H24V24z" fill="#00A4EF" />
      <path d="M11.4 11.4H0V0h11.4v11.4z" fill="#7FBA00" />
      <path d="M24 11.4H12.6V0H24v11.4z" fill="#FFB900" />
    </svg>
  )
}

/** Email + password sign-in, with the two-factor (authenticator app) step when the account has 2FA enabled. */
function LoginForm({ initialEmail }: { initialEmail: string }) {
  const router = useRouter()
  const login = useAuthStore(s => s.login)
  const requires2FA = useAuthStore(s => s.requires2FA)
  const tempToken = useAuthStore(s => s.tempToken)
  const setRequires2FA = useAuthStore(s => s.setRequires2FA)
  const clear2FAState = useAuthStore(s => s.clear2FAState)

  const [loading, setLoading] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', ''])

  const credentials = useMemo(() => getDemoCredentials(), [])
  const showDemo = isDemoEnvironment() && !!credentials

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail)
  }, [initialEmail])

  useEffect(() => {
    if (!requires2FA) setOtpDigits(['', '', '', '', '', ''])
  }, [requires2FA])

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return
    const next = [...otpDigits]
    next[index] = value.slice(-1)
    setOtpDigits(next)
    if (value && index < 5) {
      const nextInput = document.getElementById(`otp-${index + 1}`)
      if (nextInput) nextInput.focus()
    }
  }

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      const prevInput = document.getElementById(`otp-${index - 1}`)
      if (prevInput) prevInput.focus()
    }
  }

  const completeLogin = (data: { user: any; token?: string; refreshToken?: string }) => {
    login(data.user, data.token || '', data.refreshToken)
    trackEvent('login', { method: requires2FA ? 'email + 2FA' : 'email' })
    toast.success(`Welcome back, ${data.user.name}!`)
    router.replace(postLoginPath(data.user.role, readQueryParam('next')))
  }

  const handleLogin = async () => {
    if (!email || !password) {
      setError('Please fill in all fields')
      toast.error('Please fill in all fields')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json()
      if (res.ok) {
        if (data.requires2FA) {
          setRequires2FA(data.tempToken)
          toast.info('Enter the 6-digit code from your authenticator app')
          return
        }
        completeLogin(data)
      } else {
        if (data.warning) toast.warning(data.warning)
        setError(data.error || 'Login failed')
        toast.error(data.error || 'Login failed')
      }
    } catch {
      setError('Network error. Please try again.')
      toast.error('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const handle2FAVerification = async () => {
    const otp = otpDigits.join('')
    if (otp.length !== 6) {
      setError('Please enter the complete 6-digit code')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken, otp }),
      })
      const data = await res.json()
      if (res.ok) {
        completeLogin(data)
      } else {
        setError(data.error || 'Invalid OTP code')
        toast.error(data.error || 'Invalid OTP code')
        setOtpDigits(['', '', '', '', '', ''])
      }
    } catch {
      setError('Network error. Please try again.')
      toast.error('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const fillDemo = (role: DemoRole) => {
    const demo = credentials?.[role]
    if (!demo) return
    setEmail(demo.email)
    setPassword(demo.password)
    setError(null)
    toast.info(`Credentials filled for ${demo.label}`)
  }

  if (requires2FA) {
    return (
      <div className="space-y-5 mt-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#014217]/10 flex items-center justify-center">
            <Shield className="h-5 w-5 text-[#014217]" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-[#0f172a]">Two-Factor Authentication</h2>
            <p className="text-xs text-[#66789C]">Verify it is you</p>
          </div>
        </div>

        <div className="bg-[#f0f8f0] border border-[#d8ecd8] rounded-lg p-3 text-sm">
          <span className="flex items-center gap-2 font-medium text-[#066722]"><Smartphone className="h-4 w-4" /> Enter your authenticator code</span>
          <p className="mt-1 text-[#014217]">Open your authenticator app (Google Authenticator, Authy, 1Password) and enter the 6-digit verification code.</p>
        </div>

        <div className="flex justify-center gap-2">
          {otpDigits.map((digit, index) => (
            <Input
              key={index}
              id={`otp-${index}`}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={1}
              value={digit}
              onChange={e => handleOtpChange(index, e.target.value)}
              onKeyDown={e => handleOtpKeyDown(index, e)}
              className="w-11 h-12 text-center text-lg font-bold border-2 focus:border-[#014217] rounded-lg"
              autoFocus={index === 0}
            />
          ))}
        </div>

        {error && <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-sm text-red-600">{error}</div>}

        <Button className="w-full h-11 bg-[#014217] hover:bg-[#066722]" onClick={handle2FAVerification} disabled={loading}>
          {loading ? 'Verifying...' : 'Verify & Sign In'} <ChevronRight className="ml-1 h-4 w-4" />
        </Button>

        <button
          onClick={() => { clear2FAState(); setError(null) }}
          className="text-sm text-gray-500 hover:text-gray-700 w-full text-center"
        >
          ← Back to email/password login
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-4 mt-6">
      <div>
        <Label htmlFor="login-email">Email</Label>
        <div className="relative mt-1">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            id="login-email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={e => { setEmail(e.target.value); setError(null) }}
            onKeyDown={e => e.key === 'Enter' && handleLogin()}
            className="pl-9 h-11"
            autoComplete="email"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="login-password">Password</Label>
        <div className="relative mt-1">
          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            id="login-password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={e => { setPassword(e.target.value); setError(null) }}
            onKeyDown={e => e.key === 'Enter' && handleLogin()}
            className="pl-9 h-11"
            autoComplete="current-password"
          />
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-2.5 text-sm text-red-600">{error}</div>
      )}

      <Button className="w-full h-11 bg-[#014217] hover:bg-[#066722]" onClick={handleLogin} disabled={loading}>
        {loading ? 'Signing in...' : 'Sign In'} <ChevronRight className="ml-1 h-4 w-4" />
      </Button>

      <div className="relative my-3">
        <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-gray-200" /></div>
        <div className="relative flex justify-center text-xs"><span className="bg-white px-3 text-gray-400">Or continue with</span></div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Button variant="outline" className="h-10 rounded-lg border-gray-200 text-xs gap-1.5" onClick={() => signIn('google', { callbackUrl: '/' })}>
          <GoogleIcon /> <span className="hidden sm:inline">Google</span>
        </Button>
        <Button variant="outline" className="h-10 rounded-lg border-gray-200 text-xs gap-1.5" onClick={() => signIn('linkedin', { callbackUrl: '/' })}>
          <LinkedInIcon /> <span className="hidden sm:inline">LinkedIn</span>
        </Button>
        <Button variant="outline" className="h-10 rounded-lg border-gray-200 text-xs gap-1.5" onClick={() => signIn('azure-ad', { callbackUrl: '/' })}>
          <MicrosoftIcon /> <span className="hidden sm:inline">Microsoft</span>
        </Button>
      </div>

      {showDemo && (
        <div className="bg-[#014217]/5 rounded-lg p-3 text-sm">
          <p className="font-medium text-[#014217] mb-2">Quick {getEnvironmentLabel()} Access:</p>
          <div className="space-y-1.5">
            {Object.entries(credentials!).map(([role, cred]) => {
              const Icon = demoIconMap[role] || Users
              return (
                <button key={role} onClick={() => fillDemo(role as DemoRole)} className="flex items-center gap-2 text-[#014217] hover:text-[#066722] w-full text-left">
                  <Icon className="h-3.5 w-3.5" /> {cred.label}: {cred.email}
                </button>
              )
            })}
          </div>
          <p className="text-[#014217]/70 mt-1">Password: demo123</p>
        </div>
      )}
    </div>
  )
}

/** Standalone sign-in / sign-up page used by the routes /login and /register. */
export function AuthPage({ mode }: { mode: AuthMode }) {
  const router = useRouter()
  const initialEmail = readQueryParam('email') || ''
  const isLogin = mode === 'login'

  // Already signed in? Go straight to the portal for this role.
  useEffect(() => {
    let cancelled = false
    void Promise.resolve(useAuthStore.persist.rehydrate())
      .catch(() => {})
      .then(() => {
        if (cancelled) return
        const state = useAuthStore.getState()
        if (state.isAuthenticated && state.user) {
          router.replace(postLoginPath(state.user.role, readQueryParam('next')))
        }
      })
    return () => { cancelled = true }
  }, [router])

  // Leave any half-finished two-factor step when arriving on the page.
  useEffect(() => {
    useAuthStore.getState().clear2FAState()
  }, [])

  const switchMode = (next: AuthMode) => {
    if (!AUTH_MODES.includes(next) || next === mode) return
    const suffix = readQueryParam('next')
    router.push(suffix ? `/${next}?next=${encodeURIComponent(suffix)}` : `/${next}`)
  }

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="border-b border-[#E4E8EC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          <Link href="/" aria-label="3 Boxes Jobs home" className="flex items-center">
            <ThreeBoxesLogo size={150} />
          </Link>
          <Link href="/" className="flex items-center gap-1.5 text-sm font-medium text-[#014217] hover:text-[#066722]">
            <ArrowLeft className="h-4 w-4" /> Back to website
          </Link>
        </div>
      </header>

      <main className="flex-1 grid lg:grid-cols-2">
        <section className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-[#014217] via-[#066722] to-[#22c55e] text-white p-12">
          <div>
            <p className="text-sm font-medium uppercase tracking-wider text-white/70">3 Boxes Jobs</p>
            <h1 className="mt-3 text-4xl font-bold leading-tight">
              {isLogin ? 'Welcome back to your career dashboard' : 'Start your AI-powered career journey'}
            </h1>
            <p className="mt-4 text-white/80 max-w-md">
              {isLogin
                ? 'Sign in to track applications, practise interviews and see jobs matched to your skills.'
                : 'Create a free account and let AI match you with the right opportunities in minutes.'}
            </p>
          </div>
          <ul className="space-y-4 mt-10">
            {brandPoints.map(point => (
              <li key={point} className="flex items-start gap-3 text-sm">
                <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-white/90" />
                <span className="text-white/90">{point}</span>
              </li>
            ))}
          </ul>
          <p className="mt-10 text-xs text-white/60">Job seekers · Employers · Recruiters — one portal for all three.</p>
        </section>

        <section className="flex items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-md">
            <Card className="border-[#E4E8EC] shadow-lg">
              <CardContent className="p-6 sm:p-8">
                <Tabs value={mode} onValueChange={value => switchMode(value as AuthMode)}>
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="login">Login</TabsTrigger>
                    <TabsTrigger value="register">Register</TabsTrigger>
                  </TabsList>
                </Tabs>

                {isLogin ? <LoginForm initialEmail={initialEmail} /> : <RegisterForm />}
              </CardContent>
            </Card>

            <p className="mt-6 text-center text-sm text-gray-500">
              {isLogin ? (
                <>Don&apos;t have an account? <button className="text-[#014217] font-semibold hover:underline" onClick={() => switchMode('register')}>Register Free</button></>
              ) : (
                <>Already have an account? <button className="text-[#014217] font-semibold hover:underline" onClick={() => switchMode('login')}>Sign In</button></>
              )}
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
