'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { useAuthStore } from '@/lib/store'
import { apiErrorMessage, apiFetch, errorFromResponse } from '@/lib/api-client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  AlertTriangle, BarChart3, CheckCircle2, Eye, EyeOff, Info, Loader2, MailCheck, MailX, Save, Send, Trash2,
} from 'lucide-react'

type TextKey =
  | 'smtpHost' | 'smtpPort' | 'smtpUser' | 'smtpPassword' | 'smtpFromName' | 'smtpFromEmail' | 'smtpReplyTo'
  | 'gaMeasurementId' | 'gaGoogleTagId' | 'gaPropertyId' | 'gaServiceAccountJson' | 'googleSiteVerification'

type SecretKey = 'smtpPassword' | 'gaServiceAccountJson'

interface SettingsResponse {
  settings: Record<string, unknown>
  email: { provider: 'smtp' | 'resend' | 'none'; configured: boolean; from: string; replyTo: string }
  saved?: boolean
}

interface TestResult {
  ok: boolean
  text: string
}

const SMTP_FIELDS: TextKey[] = ['smtpHost', 'smtpPort', 'smtpUser', 'smtpPassword', 'smtpFromName', 'smtpFromEmail', 'smtpReplyTo']
const GA_FIELDS: TextKey[] = ['gaMeasurementId', 'gaGoogleTagId', 'gaPropertyId', 'gaServiceAccountJson', 'googleSiteVerification']
const SECRETS: SecretKey[] = ['smtpPassword', 'gaServiceAccountJson']

const EMPTY_FORM: Record<TextKey, string> = {
  smtpHost: '', smtpPort: '587', smtpUser: '', smtpPassword: '', smtpFromName: '', smtpFromEmail: '', smtpReplyTo: '',
  gaMeasurementId: '', gaGoogleTagId: '', gaPropertyId: '', gaServiceAccountJson: '', googleSiteVerification: '',
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function sourceLabel(source: unknown): string {
  if (source === 'database') return 'saved here'
  if (source === 'environment') return 'set by an environment variable'
  return 'not set'
}

function Field({ id, label, hint, error, children, className = '' }: {
  id: string; label: string; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string
}) {
  return (
    <div className={`space-y-2 ${className}`}>
      <Label htmlFor={id} className="text-sm font-medium text-[#0f172a]">{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-rose-600" role="alert">{error}</p>
      ) : hint ? (
        <p className="text-xs text-[#66789C]">{hint}</p>
      ) : null}
    </div>
  )
}

/** Status of outgoing email as the server sees it right now. */
function DeliveryBanner({ provider, from, host }: { provider: 'smtp' | 'resend' | 'none'; from: string; host: string }) {
  if (provider === 'none') {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <MailX className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="text-sm text-amber-900">
          <p className="font-semibold">Outgoing email is switched off</p>
          <p className="mt-0.5">Alerts still appear under the bell icon, but no email leaves the portal until the SMTP server details below are saved.</p>
        </div>
      </div>
    )
  }
  if (provider === 'resend') {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
        <div className="text-sm text-blue-900">
          <p className="font-semibold">Emails are sent through the Resend API from {from}</p>
          <p className="mt-0.5">Saving SMTP details below switches every email to your own mail server and sender address.</p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
      <div className="text-sm text-emerald-900">
        <p className="font-semibold">Outgoing email is on</p>
        <p className="mt-0.5">Application updates, interview invitations, offers and announcements are sent from <span className="font-semibold break-all">{from}</span> through {host}.</p>
      </div>
    </div>
  )
}

/**
 * Email and Google settings (administrators). Everything on this screen is stored in the site
 * settings table, so the sender address and mail server can be changed later without a redeploy.
 */
export function EmailSettingsView() {
  const user = useAuthStore((state) => state.user)
  const [form, setForm] = useState<Record<TextKey, string>>(EMPTY_FORM)
  /** Values as last saved or loaded — used to send only the changed keys. */
  const [saved, setSaved] = useState<Record<TextKey, string>>(EMPTY_FORM)
  const [smtpSecure, setSmtpSecure] = useState(false)
  const [emailRequireVerified, setEmailRequireVerified] = useState(false)
  const [meta, setMeta] = useState<Record<string, unknown>>({})
  const [delivery, setDelivery] = useState<SettingsResponse['email']>({ provider: 'none', configured: false, from: '', replyTo: '' })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState<'smtp' | 'ga' | null>(null)
  const [clearing, setClearing] = useState<SecretKey | null>(null)
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<TestResult | null>(null)

  const apply = useCallback((data: SettingsResponse) => {
    const values = data.settings || {}
    const next = { ...EMPTY_FORM }
    for (const key of Object.keys(EMPTY_FORM) as TextKey[]) {
      const value = values[key]
      next[key] = typeof value === 'string' ? value : ''
    }
    // Secrets are never returned: an empty field means "keep the stored value".
    next.smtpPassword = ''
    next.gaServiceAccountJson = ''
    setForm(next)
    setSaved(next)
    setSmtpSecure(values.smtpSecure === true)
    setEmailRequireVerified(values.emailRequireVerified === true)
    setMeta(values)
    setDelivery(data.email || { provider: 'none', configured: false, from: '', replyTo: '' })
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const response = await apiFetch('/api/admin/settings')
      if (!response.ok) throw await errorFromResponse(response)
      apply((await response.json()) as SettingsResponse)
    } catch (error) {
      setLoadError(apiErrorMessage(error, 'Could not load the email settings'))
    } finally {
      setLoading(false)
    }
  }, [apply])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!testTo && user?.email) setTestTo(user.email)
  }, [user?.email, testTo])

  const set = (key: TextKey) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((current) => ({ ...current, [key]: event.target.value }))
    if (fieldError?.field === key) setFieldError(null)
  }

  /** Changed non-secret keys plus any typed secret, so untouched values are never overwritten. */
  const patchFor = (keys: TextKey[]) => {
    const patch: Record<string, string | boolean> = {}
    for (const key of keys) {
      if ((SECRETS as string[]).includes(key)) {
        if (form[key]) patch[key] = form[key]
      } else if (form[key] !== saved[key]) {
        patch[key] = form[key]
      }
    }
    return patch
  }

  const save = async (section: 'smtp' | 'ga') => {
    const patch = patchFor(section === 'smtp' ? SMTP_FIELDS : GA_FIELDS)
    if (section === 'smtp' && smtpSecure !== (meta.smtpSecure === true)) patch.smtpSecure = smtpSecure
    if (section === 'smtp' && emailRequireVerified !== (meta.emailRequireVerified === true)) patch.emailRequireVerified = emailRequireVerified
    if (Object.keys(patch).length === 0) {
      toast.message('Nothing to save — this section has no changes')
      return
    }
    setSaving(section)
    setFieldError(null)
    try {
      const response = await apiFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ settings: patch }) })
      const data = (await response.json().catch(() => ({}))) as SettingsResponse & { error?: string; field?: string }
      if (!response.ok) {
        if (data.field) setFieldError({ field: data.field, message: data.error || 'Invalid value' })
        throw new Error(data.error || `Could not save the settings (${response.status})`)
      }
      apply(data)
      toast.success(section === 'smtp' ? 'Email settings saved' : 'Google settings saved')
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Could not save the settings'))
    } finally {
      setSaving(null)
    }
  }

  const clearSecret = async (key: SecretKey, label: string) => {
    setClearing(key)
    try {
      const response = await apiFetch('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ settings: {}, clearKeys: [key] }) })
      const data = (await response.json().catch(() => ({}))) as SettingsResponse & { error?: string }
      if (!response.ok) throw new Error(data.error || `Could not remove the ${label} (${response.status})`)
      apply(data)
      setTestResult(null)
      toast.success(`${label} removed`)
    } catch (error) {
      toast.error(apiErrorMessage(error, `Could not remove the ${label}`))
    } finally {
      setClearing(null)
    }
  }

  const sendTest = async () => {
    if (!EMAIL_RE.test(testTo.trim())) {
      toast.error('Enter the email address the test message should go to')
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      // The form is saved first, so the test goes out with exactly what is on screen.
      const settings = patchFor(SMTP_FIELDS)
      if (smtpSecure !== (meta.smtpSecure === true)) settings.smtpSecure = smtpSecure
      const response = await apiFetch('/api/admin/settings?action=test-email', {
        method: 'POST',
        body: JSON.stringify({ to: testTo.trim(), settings }),
      })
      const data = (await response.json().catch(() => ({}))) as { sent?: boolean; from?: string; provider?: string; error?: string }
      if (!response.ok) throw new Error(data.error || `The test email failed (${response.status})`)
      if (!data.sent) {
        setTestResult({ ok: false, text: data.error || 'The test email was not sent.' })
      } else {
        setTestResult({ ok: true, text: `Test email delivered to ${testTo.trim()} from ${data.from || 'the saved sender address'}. Check the inbox (and the spam folder the first time).` })
      }
      await load()
    } catch (error) {
      setTestResult({ ok: false, text: apiErrorMessage(error, 'The test email could not be sent') })
    } finally {
      setTesting(false)
    }
  }

  const fromPreview = `${form.smtpFromName.trim() || '3 Boxes Jobs'} <${form.smtpFromEmail.trim() || 'noreply@3boxeshrms.com'}>`
  const passwordSource = sourceLabel(meta.smtpPasswordSource)
  const serviceAccountSource = sourceLabel(meta.gaServiceAccountJsonSource)
  const errorFor = (key: string) => (fieldError?.field === key ? fieldError.message : null)

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#0f172a]">Email &amp; Google</h2>
          <p className="text-sm text-[#66789C]">Outgoing mail server, sender address and Google Analytics — editable here, effective immediately.</p>
        </div>
        <Link href="/analytics" className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#E4E8EC] px-3 py-1.5 text-sm font-medium text-[#014217] hover:bg-[#014217]/10">
          <BarChart3 className="h-4 w-4" /> Open Analytics page
        </Link>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((index) => <div key={index} className="h-40 rounded-xl bg-[#F3F4F6] animate-pulse" />)}
        </div>
      ) : loadError ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{loadError}</div>
      ) : (
        <>
          <DeliveryBanner provider={delivery.provider} from={delivery.from} host={form.smtpHost ? `${form.smtpHost}:${form.smtpPort}` : ''} />

          {/* Outgoing email server */}
          <Card className="border-[#E4E8EC]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0f172a] flex items-center gap-2">
                <MailCheck className="h-4 w-4 text-[#014217]" /> Outgoing email (SMTP)
              </CardTitle>
              <CardDescription className="text-xs text-[#66789C]">
                Details are supplied by your email provider for the mailbox that sends the portal's alerts.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field id="smtp-host" label="SMTP server (host)" error={errorFor('smtpHost')} className="sm:col-span-2"
                  hint="For example smtp.your-provider.com. Without a host no email is sent.">
                  <Input id="smtp-host" value={form.smtpHost} onChange={set('smtpHost')} placeholder="smtp.example.com" className="h-9 text-sm bg-white border-[#E4E8EC]" autoComplete="off" />
                </Field>
                <Field id="smtp-port" label="Port" error={errorFor('smtpPort')} hint="587 (STARTTLS) or 465 (SSL).">
                  <Input id="smtp-port" value={form.smtpPort} onChange={set('smtpPort')} inputMode="numeric" className="h-9 text-sm bg-white border-[#E4E8EC]" autoComplete="off" />
                </Field>
              </div>
              <div className="flex items-start justify-between gap-4 rounded-lg border border-[#E4E8EC] bg-[#F9FAFB] p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0f172a]">Encrypt the whole connection (SSL/TLS)</p>
                  <p className="text-xs text-[#66789C]">On for port 465. Leave off for 587 and 25: the connection is upgraded to TLS automatically and never falls back to plain text.</p>
                </div>
                <Switch checked={smtpSecure} onCheckedChange={setSmtpSecure} aria-label="Encrypt the whole connection (SSL/TLS)" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field id="smtp-user" label="SMTP username" error={errorFor('smtpUser')} hint="Usually the sending mailbox. Leave empty only if the server needs no sign-in.">
                  <Input id="smtp-user" value={form.smtpUser} onChange={set('smtpUser')} placeholder="noreply@3boxeshrms.com" className="h-9 text-sm bg-white border-[#E4E8EC]" autoComplete="off" />
                </Field>
                <Field id="smtp-password" label="SMTP password / app password" error={errorFor('smtpPassword')}
                  hint={
                    meta.smtpPasswordSet
                      ? `A password is ${passwordSource}. Leave the box empty to keep it, or type a new one to replace it.`
                      : 'No password is stored yet.'
                  }>
                  <div className="flex gap-2">
                    <Input id="smtp-password" type={showPassword ? 'text' : 'password'} value={form.smtpPassword} onChange={set('smtpPassword')}
                      placeholder={meta.smtpPasswordSet ? '•••••••• (kept)' : 'Enter password'} className="h-9 text-sm bg-white border-[#E4E8EC]" autoComplete="new-password" />
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0 text-[#66789C]" aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((value) => !value)}>
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                    {meta.smtpPasswordSet && (
                      <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0 text-rose-600 hover:text-rose-700" aria-label="Remove stored password" title="Remove stored password"
                        disabled={clearing === 'smtpPassword'} onClick={() => void clearSecret('smtpPassword', 'SMTP password')}>
                        {clearing === 'smtpPassword' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </Button>
                    )}
                  </div>
                </Field>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field id="smtp-from-name" label="Sender name" error={errorFor('smtpFromName')} hint="Shown before the address in the inbox.">
                  <Input id="smtp-from-name" value={form.smtpFromName} onChange={set('smtpFromName')} placeholder="3 Boxes Jobs" maxLength={80} className="h-9 text-sm bg-white border-[#E4E8EC]" />
                </Field>
                <Field id="smtp-from-email" label="Sender email address" error={errorFor('smtpFromEmail')}
                  hint="Alerts are sent from this address. Use one on your own domain (3boxeshrms.com) so the messages pass spam filters.">
                  <Input id="smtp-from-email" type="email" value={form.smtpFromEmail} onChange={set('smtpFromEmail')} placeholder="noreply@3boxeshrms.com" className="h-9 text-sm bg-white border-[#E4E8EC]" autoComplete="off" />
                </Field>
              </div>
              <Field id="smtp-reply-to" label="Reply-to address (optional)" error={errorFor('smtpReplyTo')} className="sm:max-w-md"
                hint="Where replies go when a user answers an alert. Empty means replies are not redirected.">
                <Input id="smtp-reply-to" type="email" value={form.smtpReplyTo} onChange={set('smtpReplyTo')} placeholder="support@3boxeshrms.com" className="h-9 text-sm bg-white border-[#E4E8EC]" autoComplete="off" />
              </Field>

              <div className="flex items-start justify-between gap-4 rounded-lg border border-[#E4E8EC] bg-[#F9FAFB] p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0f172a]">Only email verified addresses</p>
                  <p className="text-xs text-[#66789C]">Skip users who have not verified their email address. Off by default, so no alert is silently dropped.</p>
                </div>
                <Switch checked={emailRequireVerified} onCheckedChange={setEmailRequireVerified} aria-label="Only email verified addresses" />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                <p className="text-xs text-[#66789C]">
                  Emails will be sent as <span className="font-semibold text-[#0f172a]">{fromPreview}</span>
                </p>
                <Button className="text-white text-sm bg-[#014217] hover:bg-[#066722] self-start sm:self-auto" disabled={saving !== null} onClick={() => void save('smtp')}>
                  {saving === 'smtp' ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />} Save email settings
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Test email */}
          <Card className="border-[#E4E8EC]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0f172a] flex items-center gap-2">
                <Send className="h-4 w-4 text-[#014217]" /> Send a test email
              </CardTitle>
              <CardDescription className="text-xs text-[#66789C]">
                Saves the form above, opens a connection to the server and delivers one message, so a mistake shows up here instead of in a user's inbox.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1">
                  <Label htmlFor="test-to" className="sr-only">Send the test email to</Label>
                  <Input id="test-to" type="email" value={testTo} onChange={(event) => setTestTo(event.target.value)} placeholder="you@example.com"
                    className="h-9 text-sm bg-white border-[#E4E8EC]" autoComplete="off" />
                </div>
                <Button className="text-white text-sm bg-[#014217] hover:bg-[#066722]" disabled={testing || saving !== null || !form.smtpHost.trim()} onClick={() => void sendTest()}>
                  {testing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />} Save &amp; send test email
                </Button>
              </div>
              {testResult && (
                <div role="status"
                  className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${testResult.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
                  {testResult.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                  <span>{testResult.text}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Google Analytics + Search Console verification */}
          <Card className="border-[#E4E8EC]">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold text-[#0f172a] flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#014217]" /> Google Analytics &amp; Search Console
              </CardTitle>
              <CardDescription className="text-xs text-[#66789C]">
                The Google tag (GTM-…) or Measurement ID (G-…) adds Google Analytics to every public page — one of the two is enough, they are aliases of the same tag. The property ID and service account let the Analytics page read your Google Analytics figures.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge className={`${meta.gaMeasurementId || meta.gaGoogleTagId ? 'bg-emerald-50 text-emerald-700' : 'bg-[#F3F4F6] text-[#66789C]'} border-0 rounded-full`}>
                  {meta.gaMeasurementId || meta.gaGoogleTagId
                    ? `Website tracking on (${String(meta.gaGoogleTagId || meta.gaMeasurementId)})`
                    : 'Website tracking off — no Measurement ID or Google tag ID saved'}
                </Badge>
                <Badge className={`${meta.gaPropertyId && meta.gaServiceAccountJsonSet ? 'bg-emerald-50 text-emerald-700' : 'bg-[#F3F4F6] text-[#66789C]'} border-0 rounded-full`}>
                  {meta.gaPropertyId && meta.gaServiceAccountJsonSet ? 'Analytics page can read Google Analytics data' : 'Analytics page shows portal figures only'}
                </Badge>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field id="ga-measurement-id" label="Google Analytics Measurement ID" error={errorFor('gaMeasurementId')}
                  hint="Looks like G-XXXXXXXXXX (Google Analytics → Admin → Data streams). Saves add the tracking code to every page.">
                  <Input id="ga-measurement-id" value={form.gaMeasurementId} onChange={set('gaMeasurementId')} placeholder="G-XXXXXXXXXX" className="h-9 text-sm bg-white border-[#E4E8EC] font-mono" autoComplete="off" />
                </Field>
                <Field id="ga-google-tag-id" label="Google tag ID (optional)" error={errorFor('gaGoogleTagId')}
                  hint="The GTM-XXXXXXX code Google shows under “Google tag” in your Analytics install instructions. When saved, the site loads this tag; leave empty to use the Measurement ID only.">
                  <Input id="ga-google-tag-id" value={form.gaGoogleTagId} onChange={set('gaGoogleTagId')} placeholder="GTM-XXXXXXX" className="h-9 text-sm bg-white border-[#E4E8EC] font-mono" autoComplete="off" />
                </Field>
                <Field id="ga-property-id" label="GA4 property ID" error={errorFor('gaPropertyId')}
                  hint="Digits only (Google Analytics → Admin → Property settings). Needed for the Analytics page.">
                  <Input id="ga-property-id" value={form.gaPropertyId} onChange={set('gaPropertyId')} placeholder="123456789" inputMode="numeric" className="h-9 text-sm bg-white border-[#E4E8EC] font-mono" autoComplete="off" />
                </Field>
              </div>
              <Field id="ga-service-account" label="Google service-account key (JSON)" error={errorFor('gaServiceAccountJson')}
                hint={
                  meta.gaServiceAccountJsonSet
                    ? `A key is ${serviceAccountSource}. Leave the box empty to keep it, or paste a new file to replace it.`
                    : 'Paste the whole JSON file downloaded from Google Cloud. It is encrypted before it is stored and never shown again.'
                }>
                <div className="flex gap-2">
                  <Textarea id="ga-service-account" value={form.gaServiceAccountJson} onChange={set('gaServiceAccountJson')} rows={4}
                    placeholder={meta.gaServiceAccountJsonSet ? '{ … } (kept)' : '{ "type": "service_account", "client_email": "…", "private_key": "…" }'}
                    className="text-xs font-mono bg-white border-[#E4E8EC]" autoComplete="off" spellCheck={false} />
                  {meta.gaServiceAccountJsonSet && (
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0 text-rose-600 hover:text-rose-700" aria-label="Remove stored service-account key" title="Remove stored service-account key"
                      disabled={clearing === 'gaServiceAccountJson'} onClick={() => void clearSecret('gaServiceAccountJson', 'Service-account key')}>
                      {clearing === 'gaServiceAccountJson' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
              </Field>
              <Field id="google-site-verification" label="Google site verification (optional)" error={errorFor('googleSiteVerification')} className="sm:max-w-md"
                hint="The content value of the meta tag Google Search Console gives you, or the whole tag.">
                <Input id="google-site-verification" value={form.googleSiteVerification} onChange={set('googleSiteVerification')} className="h-9 text-sm bg-white border-[#E4E8EC] font-mono" autoComplete="off" />
              </Field>

              <ol className="space-y-2 rounded-lg border border-[#E4E8EC] bg-[#F9FAFB] p-4 text-xs text-[#0f172a] list-decimal pl-8">
                <li>In Google Cloud: create a project and enable the <span className="font-semibold">Google Analytics Data API</span>.</li>
                <li>Create a service account and download its JSON key file.</li>
                <li>In Google Analytics → Admin → Property access management, add the service account's email as <span className="font-semibold">Viewer</span>.</li>
                <li>Paste the key here together with the property ID and save. The Analytics page then shows visitors, sessions and traffic sources from Google Analytics.</li>
              </ol>

              <div className="flex justify-end">
                <Button className="text-white text-sm bg-[#014217] hover:bg-[#066722]" disabled={saving !== null} onClick={() => void save('ga')}>
                  {saving === 'ga' ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />} Save Google settings
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
