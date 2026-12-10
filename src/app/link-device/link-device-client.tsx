'use client'

/**
 * Connect the 3 Boxes Jobs mobile app.
 *
 * 1. Sign in here (Google button via Google Identity Services, or e-mail + password)
 * 2. The page creates a 6-character pairing code (POST /api/auth/device-pair)
 * 3. Type that code into the app — it polls GET /api/auth/device-pair and
 *    receives the same session the website created.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; callback: (r: { credential: string }) => void }) => void
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void
        }
      }
    }
  }
}

const CARD = 'mx-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200'

export default function LinkDeviceClient({ googleClientId }: { googleClientId: string }) {
  const [token, setToken] = useState<string | null>(null)
  const [userName, setUserName] = useState('')
  const [code, setCode] = useState('')
  const [expiresIn, setExpiresIn] = useState(0)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [countdown, setCountdown] = useState(0)
  const googleRef = useRef<HTMLDivElement>(null)

  const createCode = useCallback(async (authToken: string) => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/auth/device-pair', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not create the code')
      setCode(data.code)
      setExpiresIn(data.expiresIn ?? 600)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the code')
    } finally {
      setBusy(false)
    }
  }, [])

  // Google Identity Services button
  useEffect(() => {
    if (!googleClientId || token) return
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => {
      if (!window.google || !googleRef.current) return
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          setBusy(true)
          setError('')
          try {
            const res = await fetch('/api/auth/google-mobile', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken: response.credential }),
            })
            const data = await res.json()
            if (!res.ok || !data.token) throw new Error(data.error ?? 'Google sign-in failed')
            setUserName(data.user?.name ?? '')
            setToken(data.token)
            await createCode(data.token)
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Google sign-in failed')
            setBusy(false)
          }
        },
      })
      window.google.accounts.id.renderButton(googleRef.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
        text: 'continue_with',
      })
    }
    document.body.appendChild(script)
    return () => { script.remove() }
  }, [googleClientId, token, createCode])

  // Already signed in on the website (e.g. with Google on /login)? Then no
  // second sign-in is needed — the browser's NextAuth session authorizes the
  // pairing code directly. 'web-session' is a marker: the server falls back
  // to the session cookie when the Bearer token is not a valid app token.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/auth/session', { headers: { Accept: 'application/json' } })
        const session = await res.json()
        if (cancelled || !session?.user?.email) return
        setUserName(session.user.name || String(session.user.email).split('@')[0])
        setToken('web-session')
        await createCode('web-session')
      } catch { /* stay on the sign-in card */ }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Code expiry countdown
  useEffect(() => {
    if (!expiresIn) return
    setCountdown(expiresIn)
    const timer = setInterval(() => setCountdown((c) => Math.max(0, c - 1)), 1000)
    return () => clearInterval(timer)
  }, [expiresIn])

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await res.json()
      if (!res.ok || !data.token) throw new Error(data.error ?? 'Sign-in failed')
      setUserName(data.user?.name ?? '')
      setToken(data.token)
      await createCode(data.token)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  const mm = String(Math.floor(countdown / 60)).padStart(1, '0')
  const ss = String(countdown % 60).padStart(2, '0')

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10" style={{ fontFamily: 'Poppins, system-ui, sans-serif' }}>
      <div className="mx-auto max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#002BFF] text-2xl font-black text-white shadow">
            3B
          </div>
          <h1 className="text-xl font-bold text-slate-900">Connect the mobile app</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in once below, then type the code into the 3 Boxes Jobs app.
          </p>
        </div>

        {!token && (
          <div className={CARD}>
            <div ref={googleRef} className={`flex justify-center ${googleClientId ? '' : 'hidden'}`} />
            {!googleClientId && (
              <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-700">
                Google sign-in is not configured on this deployment — use your e-mail and password below.
              </p>
            )}
            {googleClientId && <div className="my-4 text-center text-xs text-slate-400">or use your e-mail</div>}
            <form onSubmit={handlePasswordLogin} className="space-y-3">
              <input
                type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com" autoComplete="email"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[#002BFF]"
              />
              <input
                type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder="Password" autoComplete="current-password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[#002BFF]"
              />
              <button
                type="submit" disabled={busy}
                className="w-full rounded-lg bg-[#002BFF] py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
              >
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
            {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-600">{error}</p>}
          </div>
        )}

        {token && code && (
          <div className={CARD}>
            <p className="text-sm text-slate-600">
              Signed in{userName ? ` as ${userName}` : ''}. Type this code in the app:
            </p>
            <div className="my-5 rounded-xl bg-[#002BFF] py-6 text-center">
              <span className="text-4xl font-black tracking-[0.35em] text-white">{code}</span>
            </div>
            <p className="text-center text-xs text-slate-500">
              Valid for another {mm}:{ss} · one-time use · in the app tap <b>Continue with Google</b> and enter this code.
            </p>
            {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-600">{error}</p>}
            <button
              onClick={() => createCode(token)}
              disabled={busy}
              className="mt-4 w-full rounded-lg border border-slate-300 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-60"
            >
              Generate a new code
            </button>
          </div>
        )}

        {token && !code && (
          <div className={CARD}>
            <p className="text-sm text-slate-600">Signed in{userName ? ` as ${userName}` : ''}, but the pairing code could not be created.</p>
            {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-600">{error}</p>}
            <button
              onClick={() => token && createCode(token)}
              disabled={busy}
              className="mt-4 w-full rounded-lg bg-[#002BFF] py-2.5 text-sm font-semibold text-white transition hover:bg-[#1a3bff]"
            >
              {busy ? 'Working…' : 'Try again'}
            </button>
          </div>
        )}

        <p className="mt-6 text-center text-xs text-slate-400">
          Open this page on the same device you use the app on — the code pairs this browser session with the app.
        </p>
      </div>
    </main>
  )
}
