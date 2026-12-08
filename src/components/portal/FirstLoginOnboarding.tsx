'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuthStore } from '@/lib/store'
import { apiJson, apiErrorMessage } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ASSISTANT_NAME, openAssistant } from '@/lib/ismarq/shared'
import {
  ArrowLeft, Check, CheckCircle2, KeyRound, Loader2, LogOut, MessageCircle,
  Send, ThumbsDown, ThumbsUp, X,
} from 'lucide-react'

/**
 * First sign-in steps — shown once per account, right after the first successful login.
 *
 *   1. password       — required while the account still uses a password that was issued to
 *                       the user (invitation, admin reset). This step cannot be skipped.
 *   2. welcome        — everyone else: an optional "set your own password" (set-password),
 *                       then
 *   3. feedback       — "did signing in work?" A reported problem is mailed to the team by
 *                       /api/feedback, together with the user's comment.
 *
 * The login response marks the account with `mustChangePassword` and `firstLogin` in the auth
 * store; both are cleared here once the steps are done. The overlay sits above every portal
 * element, and "Chat with iSmarq AI" opens the support assistant on top of it.
 */

/** Set for the browser session once feedback was offered here, so the later popup stays quiet. */
const FEEDBACK_DISMISSED_KEY = '3boxes-feedback-dismissed'
const THANKS_DELAY_MS = 1800

/** `password` is the required step, `set-password` the optional one opened from the welcome. */
type Step = 'password' | 'set-password' | 'welcome' | 'feedback' | 'thanks'

export function FirstLoginOnboarding() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const user = useAuthStore((state) => state.user)
  const updateUser = useAuthStore((state) => state.updateUser)

  const [step, setStep] = useState<Step | null>(null)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState('')

  const [comment, setComment] = useState('')
  const [sendingFeedback, setSendingFeedback] = useState(false)
  const [feedbackError, setFeedbackError] = useState('')
  const [reportedIssue, setReportedIssue] = useState(false)
  const [issueChosen, setIssueChosen] = useState(false)

  const thanked = useRef(false)
  // The account whose steps are open. Once open, the steps stay until the user finishes them,
  // even when a flag is already cleared (the thank-you screen must still be seen).
  const activeFor = useRef<string | null>(null)

  // Staff accounts run the portals — onboarding steps must never gate the operator's
  // console (they were reported as blocking every click behind a full-screen backdrop).
  // They can set a new password any time from their profile/settings page.
  const isStaff = isAuthenticated && !!user && (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN')
  // The password must be replaced only when it was the way in — never for Google or phone OTP.
  const enforced = isAuthenticated && !!user && !isStaff && user.mustChangePassword === true && user.hasPassword !== false
  const needsWelcome = isAuthenticated && !!user && !isStaff && user.firstLogin === true
  const open = step !== null
  const onPasswordStep = step === 'password' || step === 'set-password'

  useEffect(() => {
    if (!isAuthenticated || !user) {
      activeFor.current = null
      setStep(null)
      return
    }
    if (enforced) {
      activeFor.current = user.id
      setStep('password')
      return
    }
    if (needsWelcome) {
      if (activeFor.current !== user.id) {
        activeFor.current = user.id
        setStep('welcome')
      } else {
        // Coming out of the required password step: on to the welcome step.
        setStep((current) => (current === 'password' ? 'welcome' : current))
      }
      return
    }
    // `firstLogin` was cleared while the steps were open — keep what is open, except a
    // required password step of an account that signed in before (nothing else to ask).
    if (activeFor.current !== user.id) setStep(null)
    else setStep((current) => (current === 'password' ? null : current))
  }, [enforced, needsWelcome, isAuthenticated, user])

  // Feedback is offered here, so the general popup must not ask again in this browser session.
  useEffect(() => {
    if (!open) return
    try { window.sessionStorage.setItem(FEEDBACK_DISMISSED_KEY, '1') } catch { /* storage blocked */ }
  }, [open])

  // Keep the page behind the overlay still while the steps are open.
  useEffect(() => {
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [open])

  const close = useCallback(() => {
    setStep(null)
    if (user?.firstLogin) updateUser({ firstLogin: false })
  }, [updateUser, user])

  // Escape closes the optional steps only; the required password step stays.
  useEffect(() => {
    if (!open || enforced) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, enforced, close])

  // The account is marked as welcomed as soon as the thank-you screen is reached, so a closed
  // tab at that point does not bring the steps back.
  useEffect(() => {
    if (step !== 'thanks' || thanked.current) return
    thanked.current = true
    updateUser({ firstLogin: false })
  }, [step, updateUser])

  // Without a reported problem the thank-you screen closes by itself.
  useEffect(() => {
    if (step !== 'thanks' || reportedIssue) return
    const timer = setTimeout(close, THANKS_DELAY_MS)
    return () => clearTimeout(timer)
  }, [step, reportedIssue, close])

  const rules = [
    { label: 'At least 8 characters', ok: newPassword.length >= 8 },
    { label: 'An uppercase letter', ok: /[A-Z]/.test(newPassword) },
    { label: 'A lowercase letter', ok: /[a-z]/.test(newPassword) },
    { label: 'A number', ok: /[0-9]/.test(newPassword) },
  ]
  const passwordReady = rules.every((rule) => rule.ok)

  const signOut = () => {
    useAuthStore.getState().logout()
    window.location.assign('/login')
  }

  const savePassword = async () => {
    setPasswordError('')
    if (newPassword !== confirmPassword) {
      setPasswordError('The two new passwords do not match.')
      return
    }
    setSavingPassword(true)
    try {
      await apiJson('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      updateUser({ mustChangePassword: false })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      if (step === 'set-password') setStep('feedback')
      // Otherwise the effect above moves from the required password step on.
    } catch (error) {
      setPasswordError(apiErrorMessage(error, 'Could not change the password. Please try again.'))
    } finally {
      setSavingPassword(false)
    }
  }

  const sendFeedback = async (liked: boolean, text: string) => {
    setSendingFeedback(true)
    setFeedbackError('')
    try {
      await apiJson('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({ liked, comment: text || undefined, source: 'first-login' }),
      })
      setReportedIssue(!liked)
      setStep('thanks')
    } catch (error) {
      setFeedbackError(apiErrorMessage(error, 'Could not send your feedback. Please try again.'))
    } finally {
      setSendingFeedback(false)
    }
  }

  if (!step || !user) return null

  const firstName = user.name?.split(' ')[0] || 'there'
  const required = step === 'password'
  const canClose = !required && !savingPassword && !sendingFeedback

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4 bg-[#0E0E23]/70"
      onClick={() => { if (!enforced) close() }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="First sign-in"
        className="relative w-full max-w-md max-h-[94dvh] overflow-y-auto bg-white sm:rounded-2xl rounded-t-2xl shadow-2xl"
      >
        {/* On the password steps a light card overlaps the band; the other steps start with plain text, */}
        {/* which must stay below the band to remain readable. */}
        <div className={`bg-[#0E0E23] px-6 pt-5 text-white ${onPasswordStep ? 'pb-10' : 'pb-6'}`}>
          {canClose && (
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="absolute right-3 top-3 rounded-full p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
          <p className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#9fb3e0]">3 Boxes Jobs</p>
          <h2 className="mt-1 pr-8 text-xl font-bold leading-snug">
            {onPasswordStep && 'Choose a new password'}
            {step === 'welcome' && `Welcome, ${firstName}!`}
            {step === 'feedback' && 'How was signing in?'}
            {step === 'thanks' && 'Thank you!'}
          </h2>
        </div>

        <div className={`px-6 pb-6 space-y-5 ${onPasswordStep ? '-mt-6' : 'mt-5'}`}>
          {onPasswordStep && (
            <>
              <div className="rounded-xl bg-[#f4f6fb] p-4 text-sm text-[#334155] leading-relaxed">
                {required
                  ? user.firstLogin
                    ? 'You signed in with the temporary password from your invitation e-mail. Replace it with a password only you know — it takes a minute and keeps your account safe.'
                    : 'Your account still uses a password that was issued to you. Please replace it with a password only you know.'
                  : 'Replace the password you were given with one only you know. You can also do this later from your profile.'}
              </div>

              <form
                className="space-y-4"
                onSubmit={(event) => { event.preventDefault(); if (passwordReady && !savingPassword) void savePassword() }}
              >
                <div className="space-y-1.5">
                  <Label htmlFor="first-login-current">Current password</Label>
                  <Input
                    id="first-login-current"
                    type="password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    placeholder="The password you just signed in with"
                    autoComplete="current-password"
                    autoFocus
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="first-login-new">New password</Label>
                  <Input
                    id="first-login-new"
                    type="password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="At least 8 characters"
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="first-login-confirm">Repeat new password</Label>
                  <Input
                    id="first-login-confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    placeholder="Type it again"
                    autoComplete="new-password"
                    required
                  />
                </div>

                <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  {rules.map((rule) => (
                    <li key={rule.label} className={`flex items-center gap-1.5 ${rule.ok ? 'text-green-700' : 'text-[#7F839A]'}`}>
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${rule.ok ? 'bg-green-600 text-white' : 'border border-[#cbd5e1]'}`}>
                        {rule.ok && <Check className="h-3 w-3" />}
                      </span>
                      {rule.label}
                    </li>
                  ))}
                </ul>

                {passwordError && (
                  <p className="text-sm text-rose-600">
                    {passwordError}
                    {/current password is incorrect/i.test(passwordError) && (
                      <>
                        {' '}
                        <a href="/reset-password" className="underline">Forgot it? Reset it by e-mail</a>
                      </>
                    )}
                  </p>
                )}

                <div className="flex items-center gap-3 pt-1">
                  {required ? (
                    <Button type="button" variant="ghost" className="text-[#7F839A]" onClick={signOut} disabled={savingPassword}>
                      <LogOut className="h-4 w-4" /> Sign out
                    </Button>
                  ) : (
                    <Button type="button" variant="ghost" className="text-[#7F839A]" onClick={() => setStep('welcome')} disabled={savingPassword}>
                      <ArrowLeft className="h-4 w-4" /> Back
                    </Button>
                  )}
                  <Button type="submit" className="ml-auto text-white bg-[#4d7cff] hover:bg-[#2f52d9]" disabled={!passwordReady || savingPassword}>
                    {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                    Save new password
                  </Button>
                </div>
              </form>

              <button
                type="button"
                onClick={openAssistant}
                className="flex items-center gap-2 text-sm text-[#4d7cff] hover:underline"
              >
                <MessageCircle className="h-4 w-4" /> Need help? Chat with {ASSISTANT_NAME}
              </button>
            </>
          )}

          {step === 'welcome' && (
            <>
              {/* Offered only while the account still carries the invitation password. */}
              {user.mustChangePassword === true ? (
                <>
                  <p className="text-sm text-[#334155] leading-relaxed">
                    This is your first time on 3 Boxes Jobs. Two quick things before you start — you can skip either one.
                  </p>
                  {user.hasPassword !== false && (
                    <button
                      type="button"
                      onClick={() => setStep('set-password')}
                      className="w-full rounded-xl border border-[#e0e6f7] bg-[#f4f6fb] hover:border-[#4d7cff] transition-colors p-4 text-left"
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold text-[#0E0E23]">
                        <KeyRound className="h-4 w-4 text-[#4d7cff]" /> Set your own password
                      </span>
                      <span className="mt-1 block text-xs text-[#7F839A]">
                        Replace the password you were given with one only you know.
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <p className="text-sm text-[#334155] leading-relaxed">
                  This is your first time on 3 Boxes Jobs. One quick thing before you start — you can skip it.
                </p>
              )}

              <Button
                className="w-full text-white bg-[#0E0E23] hover:bg-[#4d7cff]"
                onClick={() => setStep('feedback')}
              >
                Continue
              </Button>
              <button type="button" onClick={close} className="mx-auto block text-xs text-[#7F839A] hover:underline">
                Not now
              </button>
            </>
          )}

          {step === 'feedback' && (
            <>
              <p className="text-sm text-[#334155] leading-relaxed">
                Did everything work, or did you run into a problem? Your answer goes straight to the team that runs the portal.
              </p>

              {!issueChosen ? (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={sendingFeedback}
                    onClick={() => void sendFeedback(true, '')}
                    className="rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 transition-colors p-4 text-left space-y-1.5"
                  >
                    {sendingFeedback ? <Loader2 className="h-5 w-5 animate-spin text-blue-600" /> : <ThumbsUp className="h-5 w-5 text-blue-600" />}
                    <p className="text-sm font-semibold text-blue-900">All good</p>
                    <p className="text-xs text-blue-700">Signing in worked</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIssueChosen(true)}
                    className="rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 transition-colors p-4 text-left space-y-1.5"
                  >
                    <ThumbsDown className="h-5 w-5 text-amber-600" />
                    <p className="text-sm font-semibold text-amber-900">I faced an issue</p>
                    <p className="text-xs text-amber-700">Tell us what went wrong</p>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <Textarea
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    rows={4}
                    maxLength={2000}
                    placeholder="For example: the password from the e-mail did not work, or a page did not load."
                    className="text-sm bg-white border-[#E4E7F0]"
                    autoFocus
                  />
                  <Button
                    className="w-full text-white bg-[#4d7cff] hover:bg-[#2f52d9]"
                    disabled={sendingFeedback}
                    onClick={() => void sendFeedback(false, comment.trim())}
                  >
                    {sendingFeedback ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send to the team
                  </Button>
                </div>
              )}

              {feedbackError && <p className="text-sm text-rose-600">{feedbackError}</p>}

              <button
                type="button"
                onClick={() => { close(); openAssistant() }}
                className="flex items-center gap-2 text-sm text-[#4d7cff] hover:underline"
              >
                <MessageCircle className="h-4 w-4" /> Rather chat? Ask {ASSISTANT_NAME}
              </button>
              <button type="button" onClick={close} className="mx-auto block text-xs text-[#7F839A] hover:underline">
                Skip
              </button>
            </>
          )}

          {step === 'thanks' && (
            <div className="flex flex-col items-center gap-3 py-1 text-center">
              <CheckCircle2 className="h-10 w-10 text-green-600" />
              <p className="text-base font-semibold text-[#0E0E23]">
                {reportedIssue ? 'We received your message' : 'Your feedback has been recorded'}
              </p>
              <p className="text-sm text-[#7F839A]">
                {reportedIssue
                  ? 'The team will look into it and reach you by e-mail. You are all set to use the portal.'
                  : 'You are all set — enjoy the portal.'}
              </p>
              {reportedIssue && (
                <Button variant="outline" className="border-[#4d7cff] text-[#4d7cff]" onClick={() => { close(); openAssistant() }}>
                  <MessageCircle className="h-4 w-4" /> Chat with {ASSISTANT_NAME}
                </Button>
              )}
              <Button className="text-white bg-[#0E0E23] hover:bg-[#4d7cff]" onClick={close}>Done</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
