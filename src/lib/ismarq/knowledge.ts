/**
 * Knowledge base of iSmarq AI — the support assistant of 3 Boxes Jobs.
 *
 * Every answer below states something read from the portal's own code (menu labels, limits,
 * flows), so the assistant never guesses. A question is matched by keyword patterns: the first
 * pattern of an intent must match for it to be a candidate, every further pattern that matches
 * adds a point, and an intent aimed at the user's account type gets one extra point. When
 * nothing matches, the chat route falls back to the AI model — or, when none is configured,
 * offers a support request.
 *
 * Keep this file free of server-only imports so the answers can be unit-tested anywhere.
 */

import { type Audience, quickRepliesFor } from './shared'

export interface AnswerContext {
  audience: Audience
  /** The question in lower case with punctuation removed. */
  question: string
  firstName?: string
}

export interface AssistantIntent {
  id: string
  /** The first pattern must match for the intent to be a candidate; each matching pattern adds a point. */
  patterns: RegExp[]
  /** Account types this intent is aimed at — a matching user gets one extra point. */
  audiences?: Audience[]
  /** When set, the intent only answers for these account types. */
  only?: Audience[]
  answer: (context: AnswerContext) => string
  /** Suggestions shown under the answer; the assistant's standard ones are used when omitted. */
  quickReplies?: string[]
  /** The answer ends by offering a support request. */
  offerRequest?: boolean
}

// ─── Pattern helpers ──────────────────────────────────────────────
// Fragments are matched from a word boundary as prefixes, so "passw" covers password / passwd
// and "verif" covers verify / verified / verification.

function any(fragments: string[]): RegExp {
  return new RegExp(String.raw`\b(?:${fragments.join('|')})`)
}

/** Both keyword groups inside the same clause, in either order. */
function near(first: string, second: string, gap = 30): RegExp {
  return new RegExp(
    String.raw`(?:\b(?:${first})[^.?!\n]{0,${gap}}\b(?:${second}))|(?:\b(?:${second})[^.?!\n]{0,${gap}}\b(?:${first}))`
  )
}

/** Any of the given patterns matching. */
function either(...patterns: RegExp[]): RegExp {
  return new RegExp(patterns.map((pattern) => `(?:${pattern.source})`).join('|'))
}

const WORDS = {
  password: String.raw`pass ?w|passcodes?|credentials?`,
  login: String.raw`log ?ins?|logged|sign ?ins?|signed|accounts?|otp|2 ?fa|two ?factor|authenticator`,
  trouble: String.raw`cant|cannot|can not|unable|wont|will not|not able|fail|error|problem|troubl|issue|stuck|lock|reject|invalid|incorrect|wrong|denied|not work|no longer|doesnt|didnt`,
  forgot: String.raw`forgot|forgotten|forget|reset|recover|lost|expired`,
  change: String.raw`chang|updat|set|new|edit|renew`,
  jobs: String.raw`jobs?\b|vacanc|opening|positions?`,
  // "see(?!k)" keeps "job seekers" from being read as a request to see jobs.
  find: String.raw`find|search|look|browse|filter|locat|country|state|city|near|where|show|see(?!k)|view|india|kenya|remote`,
  post: String.raw`post|publish|creat|adding|add|upload|list`,
  profile: String.raw`profile|accounts?`,
  edit: String.raw`edit|updat|chang|complet|delet|clos|remov|deactivat|detail|photo|pictur|name|number|address`,
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/n't\b/g, 'nt')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

// ─── Answer building blocks ───────────────────────────────────────

const isSeeker = (audience: Audience) => audience === 'JOB_SEEKER'
const isHiring = (audience: Audience) =>
  audience === 'CORPORATE' || audience === 'RECRUITER' || audience === 'HR_MANAGER'

const SIGN_IN_FIRST = ' You need to be signed in to do that.'
const RAISE = ' I can raise a support request for you — it goes straight to our team by e-mail.'

// ─── Intents ──────────────────────────────────────────────────────
// Order matters: the first listed intent wins when two score equally, so the more specific
// ones come first.

const INTENTS: AssistantIntent[] = [
  {
    id: 'forgot_password',
    patterns: [
      near(WORDS.forgot, `${WORDS.password}|${WORDS.login}`, 25),
      any(['forgot ?passw', 'reset ?passw', 'passw ?reset', 'reset link', 'password recovery', 'recover (?:my )?account']),
    ],
    answer: () =>
      'You can reset it yourself:\n' +
      '1. On the login page click “Forgot password?”\n' +
      '2. Enter your e-mail address and submit\n' +
      '3. Open the reset link in the e-mail and choose a new password\n' +
      'For security, a new reset link can be requested only once every 10 minutes. If the e-mail does not arrive, check the spam folder and make sure you used the address you registered with.' +
      RAISE,
    offerRequest: true,
  },
  {
    id: 'login_problem',
    patterns: [near(WORDS.trouble, `${WORDS.password}|${WORDS.login}`, 35)],
    answer: ({ question }) => {
      if (/\block|too many|attempts?\b/.test(question)) {
        return (
          'After too many failed attempts the account is locked for 15 minutes. Wait 15 minutes and try again, or reset the password with “Forgot password?” on the login page — a new password also ends the lock.' +
          RAISE
        )
      }
      if (/\botp|2 ?fa|two ?factor|authenticator|code\b/.test(question)) {
        return (
          'If you are asked for a 6-digit code, open the authenticator app linked to your account and type the code it shows now — a code only works for a short time, so use a fresh one. New accounts are instead asked for the 6-digit code that was e-mailed to confirm the e-mail address.' +
          RAISE
        )
      }
      return (
        'A few things to check:\n' +
        '• Use the e-mail address you registered with\n' +
        '• Make sure Caps Lock is off and there is no space at the end of the password\n' +
        '• If the password may be wrong, reset it with “Forgot password?” on the login page\n' +
        'If it still does not work, tell me exactly what happens and which message you see.' +
        RAISE
      )
    },
    offerRequest: true,
  },
  {
    id: 'mail_not_received',
    patterns: [
      near(
        '(?:not|dont|didnt|havent|doesnt|wont|never) ?(?:receiv|get|arriv|come)|no (?:e ?mail|mail|code|otp|sms)|spam|resend',
        'e ?mails?|mails?|otp|sms|code|invit',
        25
      ),
    ],
    answer: () =>
      'If an e-mail or code from 3 Boxes Jobs does not arrive:\n' +
      '• Check the spam or junk folder\n' +
      '• Make sure the address or phone number on the account is correct\n' +
      '• Request a new one — a password reset link can be requested once every 10 minutes\n' +
      'If an invitation, reset link or sign-in code is still missing, tell me the e-mail address concerned.' + RAISE,
    offerRequest: true,
  },
  {
    id: 'first_login',
    patterns: [
      any([
        'temp(?:orary)? ?passw',
        'first time',
        'first log',
        'first sign',
        'invit',
        'asked (?:me )?to (?:change|reset)',
        'forced? (?:me )?to (?:change|set|reset)',
        'must change',
        'have to (?:change|set)',
      ]),
    ],
    answer: ({ question }) => {
      // Someone holding an invitation does not register — the account already exists.
      if (/\binvit/.test(question) && !/passw/.test(question)) {
        return (
          'You do not need to register: the invitation e-mail means your account already exists. Sign in at 3boxesjobs.com/login with your e-mail address and the password from that e-mail; the portal then asks you to choose a password of your own.' +
          RAISE
        )
      }
      return (
        'That is expected. The first time you sign in with the password from your invitation e-mail, the portal asks you to choose your own password before you continue:\n' +
        '• “Current password” is the one from the invitation e-mail\n' +
        '• The new password needs at least 8 characters with an uppercase letter, a lowercase letter and a number\n' +
        'After that you are asked one quick question about how the sign-in went. Later sign-ins will not ask again.' +
        RAISE
      )
    },
    offerRequest: true,
  },
  {
    id: 'change_password',
    patterns: [near(WORDS.change, WORDS.password, 25)],
    answer: ({ audience }) =>
      audience === 'ADMIN'
        ? 'Open “My Profile” and use “Change Password”: enter your current password, then the new one (at least 8 characters with an uppercase letter, a lowercase letter and a number).'
        : 'Use “Forgot password?” on the login page: it e-mails you a reset link, and the link lets you choose a new password. The portal also asks you to set your own password the first time you sign in with one you were given.' +
          RAISE,
    offerRequest: true,
  },
  {
    id: 'register',
    patterns: [
      any([
        'regist',
        'sign ?up',
        'create (?:an |a )?(?:new )?account',
        'new account',
        'join\\b',
        'open (?:an |a )?(?:new )?account',
        'make (?:an |a )?(?:new )?account',
      ]),
    ],
    answer: () =>
      'Open 3boxesjobs.com/register (or “Register Free” on the login page), pick the account type — “Job Seeker”, “Corporate” for a company (it asks for the company name) or “Recruiter” — enter your name, e-mail address and a password, and submit. A 6-digit code is then e-mailed to you: type it on the same screen to confirm your e-mail address, then sign in. If the code does not arrive, check the spam folder.' +
      RAISE,
    quickReplies: ['How do I find jobs?', 'How do I post a job?'],
    offerRequest: true,
  },
  {
    id: 'my_jobs',
    only: ['CORPORATE', 'RECRUITER', 'HR_MANAGER'],
    patterns: [near('my|posted|own|manag|edit|close|delet|updat', 'jobs?', 15)],
    answer: ({ audience }) =>
      audience === 'CORPORATE'
        ? 'Open “Company Jobs” in the left menu to see every job you posted, edit one, close it or post a new one with “Post Job”.'
        : 'Open “My Jobs” in the left menu to see and manage the jobs you work on; “Pipeline” shows where each candidate stands.',
    quickReplies: ['How do I post a job?', 'Where do I see applications?'],
  },
  {
    id: 'find_candidates',
    patterns: [near('find|search|look|filter|shortlist|rank', 'candidat|applicant|resumes?|cv|talent|people', 25)],
    answer: ({ audience }) =>
      isHiring(audience)
        ? 'Open “Find Candidates” in the left menu to search and filter candidates. “AI Ranking” ranks the applicants of a job, and “Resume Screening” checks their CVs.'
        : 'Finding candidates is for employer and recruiter accounts. Register at 3boxesjobs.com/register with the “Corporate” or “Recruiter” account type to use it.',
    quickReplies: ['Where do I see applications?', 'What does a plan cost?'],
  },
  {
    id: 'post_job',
    patterns: [near(WORDS.post, WORDS.jobs, 25), any(['post (?:a |an )?job', 'job post'])],
    audiences: ['CORPORATE'],
    answer: ({ audience }) => {
      if (audience === 'CORPORATE') {
        return (
          'Open “Post Job” in the left menu, fill in the title, description, location and requirements, and submit. Your jobs then appear under “Company Jobs”, and the people who apply under “Applications”. Your plan sets how many jobs you can post — the Free plan allows 3 job postings.'
        )
      }
      if (isHiring(audience)) {
        return (
          'Jobs are posted from a company (employer) account, with “Post Job” in its left menu. A recruiter account works on existing jobs through “My Jobs”, “Find Candidates”, “Pipeline”, “Interviews” and “Offers”. Need a job posted from your recruiter account?' +
          RAISE
        )
      }
      return (
        'Jobs are posted from a company account. Register at 3boxesjobs.com/register choosing “Corporate”, sign in, and open “Post Job” in the left menu to add the title, description, location and requirements. The Free plan allows 3 job postings.'
      )
    },
    quickReplies: ['Where do I see applications?', 'What does a plan cost?'],
  },
  {
    id: 'find_jobs',
    patterns: [
      near(WORDS.find, WORDS.jobs, 25),
      any(['find jobs', 'job search', 'search jobs', 'jobs near', 'job board']),
    ],
    audiences: ['JOB_SEEKER'],
    answer: ({ audience }) =>
      (isHiring(audience)
        ? 'Job search is for job seeker accounts — your account posts jobs and finds candidates. For job seekers: open'
        : 'Open') +
      ' “Find Jobs” in the left menu (or 3boxesjobs.com/find-jobs), type a job title or skill in the search box, pick a location — an Indian state or city such as Tamil Nadu or Delhi NCR — and press Search. The board shows jobs in India by default; use the country tab to switch to Kenya or all countries. To apply for a job you need to be signed in.',
    quickReplies: ['How do I apply?', 'Where do I add my CV?'],
  },
  {
    id: 'apply',
    patterns: [
      any(['appl']),
      any(['status', 'track', 'withdraw', 'see', 'view', 'check', 'where', 'how (?:do|can) i']),
      any(['applications?', 'status']),
    ],
    answer: ({ audience, question }) => {
      // The portal has no "withdraw" button on an application.
      if (/\bwithdraw|cancel|take back/.test(question)) {
        return (
          'There is no self-service option to withdraw an application. Raise a support request with the job title, and the team withdraws it for you.' +
          RAISE
        )
      }
      if (isHiring(audience)) {
        return (
          'Open “Applications” in the left menu to see everyone who applied to your jobs and to move an application forward (screening, shortlist, interview, offer). “Find Candidates” lets you search for people who have not applied yet.'
        )
      }
      return (
        'Open a job and click “Apply Now”. You must be signed in first, and adding your CV under “CV Manager” makes applying quicker. Every job you applied to is listed under “Applications” in the left menu, together with its current status.' +
        (isSeeker(audience) ? '' : SIGN_IN_FIRST)
      )
    },
  },
  {
    id: 'pricing',
    patterns: [
      any(['pric', 'plan', 'cost', 'subscri', 'bill', 'pay', 'charges?', 'fees?', 'how much', 'enterprise', 'starter', 'pro\\b', 'free\\b', 'upgrade', 'limit', 'quota', 'how many']),
      near('how many|limit|quota', 'jobs?|post|applications?', 20),
    ],
    answer: ({ audience }) =>
      'Job seekers use 3 Boxes Jobs free of charge. Employers and recruiters choose a plan on the “Pricing” page in the left menu: the Free plan includes 3 job postings and 50 applications a month, and the Starter, Pro and Enterprise plans raise those limits. The current prices are shown on that page, with 20% off on yearly billing.' +
      (audience === 'GUEST' ? ' The Pricing page is inside the portal, so sign in to see it.' : ''),
    quickReplies: ['How do I post a job?', 'How do I find jobs?'],
  },
  {
    id: 'cv_resume',
    patterns: [any(['cv\\b', 'resume\\b', 'curriculum']), any(['upload', 'add', 'creat', 'build', 'edit', 'updat', 'save', 'format', 'ats', 'attach', 'where', 'how'])],
    answer: ({ audience }) =>
      (isHiring(audience)
        ? 'For employers and recruiters, CVs arrive with the applications under “Applications”; “Resume Screening” checks them against a job. For a job seeker:'
        : 'Open') +
      ' “CV Manager” in the left menu to add your CV or build one — PDF, DOC and DOCX are accepted. The CV also feeds the AI tools such as “AI Interview”, “Job Fit” and “Skill Gap”, so keep it current.',
  },
  {
    id: 'interview',
    patterns: [any(['interview'])],
    answer: ({ audience }) =>
      isHiring(audience)
        ? 'Open “Interviews” in the left menu to schedule an interview with a candidate, and “Offers” to send an offer letter. The candidate is notified by e-mail and under “Notifications”.'
        : '“AI Interview” in the left menu lets you practise: answer the questions and read the feedback. Interviews a company schedules for you appear under “Interviews & Offers”, with the date, time and meeting link.' +
          (isSeeker(audience) ? '' : SIGN_IN_FIRST),
  },
  {
    id: 'company_verification',
    patterns: [
      near('verif', 'compan|employer|business|organi|badge|kyc|profile', 30),
      any(['kyc', 'get verified', 'verified badge']),
    ],
    answer: ({ audience }) =>
      (isHiring(audience)
        ? 'Company verification is done by the admin team. Complete your details on the “Company Profile” page and submit them for verification; you are notified as soon as it is approved, or if something is missing. A verified company shows the verified badge.'
        : 'Companies are verified by the admin team from the “Company Profile” page of the company account; the result is notified by e-mail and under “Notifications”.') +
      ' If your verification has been waiting for long,' + RAISE,
    offerRequest: true,
  },
  {
    id: 'email_verification',
    patterns: [near('verif', 'e ?mail|phone|number|otp|code', 20)],
    answer: () =>
      'New accounts confirm their e-mail address the first time they sign in: a 6-digit code is e-mailed to you and the login page asks for it. If the code does not arrive, check the spam folder and request a new one. Your phone number can be confirmed with an SMS code under “My Profile”.' +
      RAISE,
    offerRequest: true,
  },
  {
    id: 'account_profile',
    // "edit my profile" or "change my phone number / e-mail address".
    patterns: [
      either(
        near(WORDS.profile, WORDS.edit, 25),
        near('e ?mail|phone|number|photo|avatar|pictur|location|bio|name', 'chang|updat|edit', 20)
      ),
    ],
    answer: ({ audience, question }) => {
      const page = audience === 'CORPORATE' ? '“Company Profile”' : '“My Profile”'
      if (/\bdelet|clos|remov|deactivat/.test(question)) {
        return 'There is no self-service option for closing an account. Raise a support request and the team will take care of it from the admin side.' + RAISE
      }
      if (/\be ?mail\b/.test(question)) {
        return (
          'The e-mail address is the sign-in of the account, so it cannot be changed by yourself. Raise a support request from this chat and the team changes it for you.' +
          RAISE
        )
      }
      return `Open ${page} in the left menu to update your name, phone number, location and short bio. The same page lists your recent sign-ins and devices, and lets you confirm your phone number.`
    },
    offerRequest: true,
  },
  {
    id: 'notifications',
    patterns: [
      new RegExp(
        String.raw`\b(?:notif|alerts?|bell)|(?:\b(?:get|receiv|send|stop|turn)[^.?!\n]{0,15}\b(?:e ?mails?|sms))|(?:\b(?:e ?mails?|sms)[^.?!\n]{0,15}\b(?:get|receiv|send|stop|turn))`
      ),
    ],
    answer: ({ audience }) =>
      (audience === 'GUEST'
        ? 'Notifications live inside the portal: sign in, then open'
        : 'Open') +
      ' “Notifications” in the left menu to see everything that concerns you — applications, interviews, offers and announcements. Important changes are e-mailed to you as well.',
  },
  {
    id: 'ai_features',
    patterns: [any(['ai\\b', 'skill gap', 'job fit', 'resume screen', 'artificial', 'match(?:ing)? score', 'chatbot'])],
    answer: ({ audience }) => {
      const seekerTools = 'Job seekers have “AI Interview” for mock interviews with feedback, “Job Fit” and “Skill Gap” to compare a CV with a job, and “AI Buddy” for guidance.'
      const hiringTools = 'Employers and recruiters have “AI Ranking”, which ranks applicants for a job, and “Resume Screening”.'
      if (isSeeker(audience)) return seekerTools
      if (isHiring(audience)) return hiringTools + (audience === 'CORPORATE' ? '' : ' “AI Ranking” is in your left menu.')
      return `${seekerTools} ${hiringTools} Each one is a page in the left menu.`
    },
  },
  {
    id: 'feedback',
    patterns: [any(['feedback', 'suggest', 'complain', 'report (?:a )?(?:bug|problem|issue)', 'bug', 'improve'])],
    answer: () =>
      'Thank you for helping us improve. The “How is your experience?” question after you sign in sends your answer to the admin team, and for anything specific you can raise a support request here — it goes by e-mail to ' +
      'support@3boxesjobs.com.',
    offerRequest: true,
  },
  {
    id: 'support',
    patterns: [
      any([
        'support',
        'contact',
        'speak to',
        'talk to',
        'human',
        'person\\b',
        'agent\\b',
        'call\\b',
        'phone number',
        'helpline',
        'customer care',
        'executive',
        'your team',
        'the team',
        'ticket',
        'raise (?:a )?request',
      ]),
    ],
    answer: () =>
      'I can raise a support request for you. Click “Raise a support request” below, describe what you need, and it goes straight to our team by e-mail at support@3boxesjobs.com — they reply to your e-mail address.',
    offerRequest: true,
  },
  {
    id: 'capabilities',
    patterns: [
      any([
        'what can (?:you|u) do',
        'who are (?:you|u)',
        '(?:are|r) (?:you|u) (?:a )?(?:bot|human|ai|robot|real)',
        '(?:your|ur) name',
        'how (?:do|can) (?:you|u) help',
        'help me',
        'need help',
      ]),
    ],
    answer: ({ firstName }) =>
      `I'm iSmarq AI, the support assistant of 3 Boxes Jobs. I can:\n• explain how to find and apply to jobs, post a job and manage applications\n• help with your account, password and sign-in\n• tell you about the plans on the Pricing page\n• raise a support request that is e-mailed to support@3boxesjobs.com\nJust ask in your own words${firstName ? `, ${firstName}` : ''}.`,
  },
  {
    id: 'mobile_app',
    patterns: [
      any([
        'mobile app',
        'android',
        'ios\\b',
        'iphone|ipad',
        'play store',
        'app store',
        'apk\\b',
        'install(?!ed) (?:the |your )?(?:app|3 ?boxes)',
        'download (?:the |your )?app',
      ]),
    ],
    answer: () =>
      'The home page offers three ways to use 3 Boxes Jobs on a phone:\n' +
      '• “Download Android App” — an installation file you open on your phone (uninstall an older copy first)\n' +
      '• “Install as Web App” — adds the site to the home screen, where it opens like an app\n' +
      '• The iOS app for the App Store is coming soon\n' +
      'Everything also works in the phone’s browser at 3boxesjobs.com.',
  },
  {
    id: 'about',
    patterns: [any(['about (?:the )?(?:site|portal|company|3 ?boxes|you|platform)', 'what is 3 ?boxes', 'who (?:are|is) (?:3 ?boxes|you)', 'tell me more', 'ismarq'])],
    answer: () =>
      '3 Boxes Jobs is an AI-powered job portal for jobs in India. Job seekers search and apply with AI matching, a resume builder, AI mock interviews and skill-gap analysis; employers and recruiters post jobs, rank applicants and manage interviews and offers. The About page has the full story: 3boxesjobs.com/about.',
  },
  {
    id: 'thanks',
    patterns: [any(['thanks', 'thank you', 'thx', 'ty\\b', 'appreciate'])],
    answer: () => "You're welcome! Ask me anything else about the portal — and if something is not working, I can raise a support request for you.",
  },
  {
    id: 'greeting',
    patterns: [any(['hi\\b', 'hii+', 'hello', 'hey\\b', 'heyas?', 'good (?:morning|afternoon|evening)', 'namaste', 'greetings?'])],
    answer: ({ firstName }) =>
      `Hello${firstName ? ` ${firstName}` : ''}! I can answer questions about finding and applying to jobs, posting a job, your account and password, and plans — and if something is not working, I can raise a support request for you. What would you like to know?`,
  },
]

// ─── Matching ─────────────────────────────────────────────────────

/** The intent that best answers the question, or null when the knowledge base has nothing. */
export function matchIntent(rawQuestion: string, audience: Audience): AssistantIntent | null {
  const question = normalise(rawQuestion)
  if (!question) return null
  const wordCount = question.split(' ').length

  let best: { intent: AssistantIntent; score: number } | null = null
  for (const intent of INTENTS) {
    // "Hi" alone is a greeting; a longer sentence that starts with "Hi, I can't log in" is a question.
    if (intent.id === 'greeting' && wordCount > 4) continue
    if (intent.only && !intent.only.includes(audience)) continue
    if (!intent.patterns[0].test(question)) continue
    let score = 1
    for (const pattern of intent.patterns.slice(1)) {
      if (pattern.test(question)) score += 1
    }
    if (intent.audiences?.includes(audience)) score += 1
    if (!best || score > best.score) best = { intent, score }
  }
  return best?.intent ?? null
}

/** Suggestions for the answer just given: the intent's own, else the standard ones minus the question asked. */
export function quickRepliesAfter(intent: AssistantIntent | null, audience: Audience, question: string): string[] {
  if (intent?.quickReplies?.length) return intent.quickReplies
  const asked = normalise(question)
  return quickRepliesFor(audience).filter((reply) => normalise(reply) !== asked)
}

/** Facts the AI model is allowed to rely on, in the same order as the answers above. */
export const PORTAL_FACTS = [
  'Job seeker left menu: Dashboard, Find Jobs, Applications, Interviews & Offers, Tracker, CV Manager, AI Interview, AI Buddy, Skill Gap, Job Fit, Training, Analytics, Notifications, My Profile.',
  'Employer left menu: Dashboard, Post Job, Company Jobs, Applications, Find Candidates, AI Ranking, Resume Screening, Interviews, Offers, Pricing, Company Profile, Analytics, Notifications.',
  'Recruiter left menu: Dashboard, My Jobs, Find Candidates, AI Ranking, Pipeline, Interviews, Offers, Pricing, Analytics, Notifications, My Profile.',
  'Find Jobs lists jobs in India by default; a country tab switches to Kenya or all countries; the location filter has Indian states and cities. Applying (button "Apply Now") needs a signed-in account.',
  'First sign-in with an invitation password: the user must choose a new password (at least 8 characters with an uppercase letter, a lowercase letter and a number), then answers a quick feedback question.',
  'Forgot password: "Forgot password?" on the login page e-mails a reset link; a new link can be requested once every 10 minutes.',
  'After too many failed attempts an account is locked for 15 minutes.',
  'Two-factor sign-in uses a 6-digit code from an authenticator app. New accounts confirm their e-mail address with a 6-digit code.',
  'Plans: Free (3 job postings, 50 applications a month), Starter, Pro and Enterprise; 20% off on yearly billing. Current prices are on the Pricing page in the left menu. Job seekers use the portal free.',
  'CV Manager accepts PDF, DOC and DOCX files.',
  'Registration (3boxesjobs.com/register): account types Job Seeker, Corporate (company name required) and Recruiter; name, e-mail address and password; a 6-digit code e-mailed after registering confirms the e-mail address.',
  'Users update their own name, phone number, location and bio on "My Profile" (employers: "Company Profile"). The e-mail address cannot be changed by the user; the team does it after a support request. Accounts cannot be closed by the user.',
  'Applications cannot be withdrawn by the user; the team does it after a support request.',
  'Mobile: the home page offers "Download Android App" (installation file), "Install as Web App" and "App Store (Coming Soon)" for iOS.',
  'Support requests raised in the chat are e-mailed to support@3boxesjobs.com.',
]
