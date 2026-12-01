'use client'

/**
 * Security & Login Awareness panel — phone-number confirmation by SMS OTP and the
 * "Devices & login activity" list fed by /api/auth/activity. Rendered at the bottom
 * of the profile page; works for every role that shows ProfileView.
 */

import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Loader2, MapPin, Monitor, RefreshCw, ShieldCheck, Smartphone, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useAuthStore } from '@/lib/store'

interface LoginActivityItem {
  id: string
  ip: string | null
  city: string | null
  region: string | null
  country: string | null
  device: string | null
  browser: string | null
  os: string | null
  createdAt: string
}

function authHeaders(): Record<string, string> {
  const token = useAuthStore.getState().token
  return token ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

function locationLabel(item: { city: string | null; region: string | null; country: string | null }): string {
  const parts = [item.city, item.region, item.country].filter(Boolean)
  return parts.length ? parts.join(', ') : 'Unknown location'
}

export function SecurityPanel() {
  const user = useAuthStore(s => s.user)
  const token = useAuthStore(s => s.token)

  // ── phone verification ──
  const [phone, setPhone] = useState(user?.phone || '')
  const [phoneVerified, setPhoneVerified] = useState(false)
  const [smsConfigured, setSmsConfigured] = useState(false)
  const [otpSent, setOtpSent] = useState(false)
  const [otp, setOtp] = useState('')
  const [phoneBusy, setPhoneBusy] = useState<'idle' | 'sending' | 'verifying'>('idle')

  // ── login activity ──
  const [activities, setActivities] = useState<LoginActivityItem[] | null>(null)
  const [lastLoginLabel, setLastLoginLabel] = useState<string | null>(null)
  const [activityLoading, setActivityLoading] = useState(true)

  const loadStatus = useCallback(async () => {
    if (!token) return
    setActivityLoading(true)
    try {
      const res = await fetch('/api/auth/verify-phone', { headers: authHeaders() })
      if (res.ok) {
        const data = await res.json()
        if (data.phone) setPhone(data.phone)
        setPhoneVerified(Boolean(data.phoneVerified))
        setSmsConfigured(Boolean(data.smsConfigured))
      }
    } catch { /* non-critical */ }
    try {
      const res = await fetch('/api/auth/activity', { headers: authHeaders() })
      if (res.ok) {
        const data = await res.json()
        setActivities(Array.isArray(data.activities) ? data.activities : [])
        const label = [data.lastLoginCity, data.lastLoginCountry].filter(Boolean).join(', ')
        setLastLoginLabel(label || null)
      }
    } catch { /* non-critical */ } finally {
      setActivityLoading(false)
    }
  }, [token])

  useEffect(() => { if (token) void loadStatus() }, [token, loadStatus])

  const sendOtp = async () => {
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      toast.error('Please enter a valid mobile number (with country code, e.g. +91…)')
      return
    }
    setPhoneBusy('sending')
    try {
      const res = await fetch('/api/auth/verify-phone', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ phone }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setOtpSent(true)
        toast.success(data.message || 'Code sent!')
        if (data.devCode) toast.info(`Development code: ${data.devCode}`)
      } else {
        toast.error(data.error || 'Could not send the SMS. Please try again.')
      }
    } catch {
      toast.error('Network error. Please try again.')
    } finally {
      setPhoneBusy('idle')
    }
  }

  const verifyOtp = async () => {
    if (!/^\d{6}$/.test(otp)) {
      toast.error('Please enter the 6-digit code sent by SMS')
      return
    }
    setPhoneBusy('verifying')
    try {
      const res = await fetch('/api/auth/verify-phone', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ otp, phone }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setPhoneVerified(true)
        setOtpSent(false)
        setOtp('')
        toast.success(data.message || 'Mobile number confirmed!')
      } else {
        toast.error(data.error || 'Invalid code. Please try again.')
      }
    } catch {
      toast.error('Network error. Please try again.')
    } finally {
      setPhoneBusy('idle')
    }
  }

  return (
    <div className="space-y-6">
      {/* Phone confirmation */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <Smartphone className="h-4 w-4" /> Mobile Number Confirmation
            {phoneVerified ? (
              <Badge className="bg-green-50 text-green-700 border-green-200 rounded-full text-[10px]"><CheckCircle2 className="h-3 w-3 mr-1" /> Verified</Badge>
            ) : (
              <Badge className="bg-orange-50 text-orange-700 border-orange-200 rounded-full text-[10px]">Not verified</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div>
            <Label className="text-xs">Mobile number</Label>
            <div className="flex gap-2 mt-1">
              <Input
                placeholder="+91 98765 43210"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                disabled={phoneVerified}
                className="h-10"
                autoComplete="tel"
              />
              {!phoneVerified && (
                <Button variant="outline" className="h-10 whitespace-nowrap" onClick={sendOtp} disabled={phoneBusy !== 'idle'}>
                  {phoneBusy === 'sending' ? <Loader2 className="h-4 w-4 animate-spin" /> : otpSent ? 'Resend code' : 'Send code'}
                </Button>
              )}
            </div>
            {!smsConfigured && !phoneVerified && (
              <p className="text-[11px] text-orange-600 mt-1.5">
                SMS delivery is not configured on the server yet (needs Twilio). The code flow is testable in development.
              </p>
            )}
          </div>

          {otpSent && !phoneVerified && (
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <Label className="text-xs">6-digit code from SMS</Label>
                <Input
                  placeholder="••••••"
                  value={otp}
                  onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  onKeyDown={e => e.key === 'Enter' && verifyOtp()}
                  className="h-10 tracking-[6px] text-center font-semibold"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                />
              </div>
              <Button className="h-10" onClick={verifyOtp} disabled={phoneBusy !== 'idle'}>
                {phoneBusy === 'verifying' ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Login activity */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2">
            <ShieldCheck className="h-4 w-4" /> Devices &amp; Login Activity
            <Button variant="ghost" size="sm" className="ml-auto h-7 px-2" onClick={() => void loadStatus()} disabled={activityLoading}>
              <RefreshCw className={`h-3.5 w-3.5 ${activityLoading ? 'animate-spin' : ''}`} />
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {lastLoginLabel && (
            <p className="text-xs text-[#66789C] mb-3">
              Last login from <span className="font-semibold text-[#05264e]">{lastLoginLabel}</span> — resolved automatically from your connection.
            </p>
          )}

          {activities === null && activityLoading && (
            <p className="text-xs text-[#66789C]">Loading login history…</p>
          )}

          {activities !== null && activities.length === 0 && (
            <p className="text-xs text-[#66789C]">
              No recorded logins yet. Your next sign-in will appear here with its location and device.
            </p>
          )}

          {activities !== null && activities.length > 0 && (
            <ul className="divide-y divide-gray-100">
              {activities.map(item => (
                <li key={item.id} className="flex items-start gap-3 py-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#eff2fb] flex items-center justify-center flex-shrink-0">
                    <Monitor className="h-4 w-4 text-[#05264e]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#05264e] flex items-center gap-1.5">
                      <MapPin className="h-3 w-3 text-[#3c65f5]" /> {locationLabel(item)}
                    </p>
                    <p className="text-[11px] text-[#66789C] mt-0.5">
                      {[item.device, item.browser, item.os].filter(Boolean).join(' · ') || 'Unknown device'}
                      {' — '}
                      {new Date(item.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </p>
                  </div>
                  <span className="text-[10px] text-[#66789C] flex-shrink-0">{item.ip || ''}</span>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[11px] text-[#66789C] mt-3 flex items-start gap-1.5">
            {activities && activities.length > 0 ? <CheckCircle2 className="h-3 w-3 text-green-600 mt-0.5" /> : <XCircle className="h-3 w-3 text-gray-400 mt-0.5" />}
            Showing the last 20 sign-ins. If you see a login you don&apos;t recognise, reset your password from the sign-in page and enable two-factor authentication.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
