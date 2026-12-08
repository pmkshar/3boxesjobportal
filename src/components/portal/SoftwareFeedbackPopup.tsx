'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuthStore } from '@/lib/store'
import { apiJson, apiErrorMessage } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { CheckCircle2, Loader2, MessageSquareHeart, ThumbsDown, ThumbsUp } from 'lucide-react'

/** Asked this many seconds after the user lands in the portal, so it never blocks their first screen. */
const ASK_DELAY_MS = 6000
/** Suppresses a dismissed popup for the rest of the browser session (asked again after the next login). */
const DISMISS_KEY = '3boxes-feedback-dismissed'

type Step = 'asking' | 'comment' | 'saving' | 'thanks'

/**
 * Post-login software-feedback popup — shown once per signed-in user (their answer is stored
 * server-side), on every portal (candidate, corporate, recruiter, admin). "How is your
 * experience?" Yes records a like; No asks what should be better and stores the comment.
 * Answers land in Admin → Software Feedback.
 */
export function SoftwareFeedbackPopup() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const user = useAuthStore((state) => state.user)
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<Step>('asking')
  const [submitting, setSubmitting] = useState(false)
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const askedFor = useRef<string | null>(null)

  useEffect(() => () => { timers.current.forEach(clearTimeout) }, [])

  // `firstLoginSteps` is true while the first-login steps are open or pending: they ask for
  // the feedback themselves, and this popup is checked again once they are done.
  const ask = useCallback((userId: string, firstLoginSteps: boolean) => {
    if (firstLoginSteps) return
    if (askedFor.current === userId) return
    askedFor.current = userId
    if (typeof window !== 'undefined' && window.sessionStorage.getItem(DISMISS_KEY)) return

    void (async () => {
      try {
        const status = await apiJson<{ given: boolean }>(`/api/feedback?cb=${Date.now()}`)
        if (status.given) return
      } catch {
        return // Status unknown (or signed out) — do not nag.
      }
      timers.current.push(setTimeout(() => {
        setStep('asking')
        setComment('')
        setError('')
        setOpen(true)
      }, ASK_DELAY_MS))
    })()
  }, [])

  const firstLoginSteps = Boolean(user?.firstLogin || user?.mustChangePassword)
  useEffect(() => {
    if (isAuthenticated && user?.id) ask(user.id, firstLoginSteps)
    if (!isAuthenticated) {
      askedFor.current = null
      timers.current.forEach(clearTimeout)
      timers.current = []
      setOpen(false)
    }
  }, [isAuthenticated, user?.id, firstLoginSteps, ask])

  const submit = useCallback(async (liked: boolean, text: string) => {
    setSubmitting(true)
    setError('')
    try {
      await apiJson('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({ liked, comment: text || undefined }),
      })
      setStep('thanks')
      timers.current.push(setTimeout(() => setOpen(false), 2200))
    } catch (err) {
      setStep(liked ? 'asking' : 'comment')
      setError(apiErrorMessage(err, 'Could not save your feedback. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }, [])

  const dismiss = useCallback(() => {
    setOpen(false)
    try { window.sessionStorage.setItem(DISMISS_KEY, '1') } catch { /* storage blocked — will re-ask */ }
  }, [])

  const firstName = user?.name?.split(' ')[0] || 'there'

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismiss() }}>
      <DialogContent className="max-w-md p-0 overflow-hidden gap-0">
        <div className="h-28 sm:h-32 w-full relative bg-[#0E0E23]">
          {/* Fallback colour block; the card image loads on top when reachable. */}
          <img
            src="/images/welcome-card.jpg"
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            onError={(e) => { (e.target as HTMLElement).style.display = 'none' }}
          />
          <div className="absolute inset-0 flex items-center justify-center">
            <p className="text-white font-semibold drop-shadow text-lg sm:text-xl px-4 text-center">Quick question, {firstName} 👋</p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {step === 'asking' && (
            <>
              <DialogHeader className="space-y-1.5 text-left">
                <DialogTitle className="flex items-center gap-2 text-lg text-[#0E0E23]">
                  <MessageSquareHeart className="h-5 w-5 text-[#0E0E23]" /> How is your experience using the software?
                </DialogTitle>
                <DialogDescription className="text-sm text-[#7F839A]">
                  Your answer helps us make 3 Boxes Jobs better for you.
                </DialogDescription>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void submit(true, '')}
                  className="rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 transition-colors p-4 text-left space-y-1.5"
                >
                  <ThumbsUp className="h-5 w-5 text-blue-600" />
                  <p className="text-sm font-semibold text-blue-900">Yes, it&apos;s good</p>
                  <p className="text-xs text-blue-700">I like using it</p>
                </button>
                <button
                  type="button"
                  onClick={() => setStep('comment')}
                  className="rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 transition-colors p-4 text-left space-y-1.5"
                >
                  <ThumbsDown className="h-5 w-5 text-amber-600" />
                  <p className="text-sm font-semibold text-amber-900">No, needs work</p>
                  <p className="text-xs text-amber-700">Tell us what to improve</p>
                </button>
              </div>
              {error && <p className="text-xs text-rose-600">{error}</p>}
            </>
          )}

          {step === 'comment' && (
            <>
              <DialogHeader className="space-y-1.5 text-left">
                <DialogTitle className="text-lg text-[#0E0E23]">Sorry to hear that — what should we improve?</DialogTitle>
                <DialogDescription className="text-sm text-[#7F839A]">
                  A sentence or two is plenty. We read every comment.
                </DialogDescription>
              </DialogHeader>
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={4}
                maxLength={2000}
                placeholder="What is not working well for you?"
                className="text-sm bg-white border-[#E4E7F0]"
                autoFocus
              />
              {error && <p className="text-xs text-rose-600">{error}</p>}
              <div className="flex items-center justify-between gap-3">
                <Button variant="link" className="text-xs text-[#7F839A] px-0" onClick={dismiss}>Not now</Button>
                <Button
                  className="text-white"
                  style={{ backgroundColor: '#0E0E23' }}
                  disabled={comment.trim().length < 3 || submitting}
                  onClick={() => void submit(false, comment.trim())}
                >
                  {submitting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Send feedback
                </Button>
              </div>
            </>
          )}

          {step === 'thanks' && (
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <CheckCircle2 className="h-10 w-10 text-blue-600" />
              <p className="text-base font-semibold text-[#0E0E23]">Thank you!</p>
              <p className="text-sm text-[#7F839A]">Your feedback has been recorded.</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
