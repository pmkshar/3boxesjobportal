/**
 * iSmarq AI — the support assistant of 3 Boxes Jobs.
 *
 * Constants shared by the floating widget (client) and the support routes (server).
 * This file must stay free of server-only imports.
 */

export const ASSISTANT_NAME = 'iSmarq AI'
/** Short on purpose: the header of the 380px panel gives the subtitle about 210px. */
export const ASSISTANT_TAGLINE = 'AI support'
export const DEFAULT_SUPPORT_EMAIL = 'support@3boxesjobs.com'

/** Window event that opens the assistant — dispatched by the first-login steps. */
export const OPEN_ASSISTANT_EVENT = 'ismarq:open'

export function openAssistant(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_ASSISTANT_EVENT))
}

/** The account type an answer is written for. */
export type Audience = 'JOB_SEEKER' | 'CORPORATE' | 'RECRUITER' | 'HR_MANAGER' | 'ADMIN' | 'GUEST'

export function audienceFromRole(role?: string | null): Audience {
  switch (role) {
    case 'JOB_SEEKER':
    case 'CORPORATE':
    case 'RECRUITER':
    case 'HR_MANAGER':
      return role
    case 'ADMIN':
    case 'SUPER_ADMIN':
      return 'ADMIN'
    default:
      return 'GUEST'
  }
}

/** Shown first, so the user can ask something with one tap. */
export function quickRepliesFor(audience: Audience): string[] {
  switch (audience) {
    case 'JOB_SEEKER':
      return ['How do I find jobs?', 'How do I apply?', 'Where do I add my CV?', 'I forgot my password']
    case 'CORPORATE':
      return ['How do I post a job?', 'Where do I see applications?', 'What does a plan cost?', 'How is my company verified?']
    case 'RECRUITER':
    case 'HR_MANAGER':
      return ['How do I find candidates?', 'Where do I see my jobs?', 'What does a plan cost?', 'I forgot my password']
    default:
      return ['How do I find jobs?', 'How do I post a job?', 'What does a plan cost?', 'I forgot my password']
  }
}

export const SUPPORT_CATEGORIES = [
  { value: 'sign-in', label: 'Sign-in or password' },
  { value: 'jobs', label: 'Finding or applying to jobs' },
  { value: 'posting', label: 'Posting a job or applications' },
  { value: 'account', label: 'My account or profile' },
  { value: 'billing', label: 'Plan or billing' },
  { value: 'other', label: 'Something else' },
] as const

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]['value']

export function supportCategoryLabel(value: string): string {
  return SUPPORT_CATEGORIES.find((category) => category.value === value)?.label ?? 'Something else'
}

/** Typed after the assistant offered a support request: taken as "yes, raise it". */
const YES_WORDS = new Set([
  'yes', 'yeah', 'yep', 'yup', 'yea', 'ya', 'sure', 'ok', 'okay', 'pls', 'please', 'do it', 'raise it',
  'raise one', 'go ahead', 'please do', 'yes please', 'ok please', 'sure please', 'ok do it',
])

export function isYesAnswer(text: string): boolean {
  const cleaned = text.toLowerCase().replace(/[^\w\s]|_/g, '').replace(/\s+/g, ' ').trim()
  return YES_WORDS.has(cleaned)
}
