/**
 * Field extraction from raw job-post text.
 *
 * The admin Data Sourcing module pastes or scrapes job posts from Instagram,
 * Facebook, LinkedIn or any web page. This module reads the plain text of the
 * post and pulls out the facts that map onto the portal: company name, the
 * roles/designations offered, required experience, contact person, e-mail,
 * phone, location and salary. Nothing is invented — every value either matches
 * a pattern in the text or stays empty for the admin to fill in.
 */

// ─── Patterns ─────────────────────────────────────────────────────

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g

const PHONE_RE = /(?:\+\d{1,3}[-.\s]?)?(?:\d{10}|\d{5}[-.\s]\d{5}|\d{3}[-.\s]\d{3}[-.\s]\d{4}|\d{3}[-.\s]\d{7})/g

/** Common designations seen in hiring posts; matched case-insensitively. */
const ROLE_KEYWORDS = [
  'software engineer', 'senior software engineer', 'full stack developer', 'frontend developer',
  'backend developer', 'web developer', 'mobile developer', 'app developer', 'flutter developer',
  'react native developer', 'react developer', 'angular developer', 'node js developer', 'php developer',
  'java developer', 'python developer', '.net developer', 'android developer', 'ios developer',
  'devops engineer', 'cloud engineer', 'data engineer', 'machine learning engineer', 'ai engineer',
  'data scientist', 'data analyst', 'business analyst', 'business development manager', 'bdm',
  'quality analyst', 'qa engineer', 'test engineer', 'automation tester', 'manual tester',
  'ui developer', 'ux designer', 'ui/ux designer', 'graphic designer', 'web designer',
  'product manager', 'project manager', 'program manager', 'scrum master', 'team lead', 'tech lead',
  'engineering manager', 'architect', 'solution architect', 'system administrator', 'network engineer',
  'database administrator', 'dba', 'security analyst', 'cyber security',
  'hr executive', 'hr manager', 'hr recruiter', 'recruiter', 'talent acquisition', 'technical recruiter',
  'sales executive', 'sales manager', 'marketing executive', 'marketing manager', 'digital marketing',
  'seo specialist', 'content writer', 'copywriter', 'social media manager', 'telecaller', 'telecalling',
  'business development executive', 'inside sales', 'field sales', 'account manager', 'key account manager',
  'accountant', 'junior accountant', 'senior accountant', 'accounts executive', 'finance manager',
  'financial analyst', 'accounts assistant', 'audit executive', 'article assistant',
  'operations executive', 'operations manager', 'logistics executive', 'supply chain',
  'customer support', 'customer care executive', 'call center executive', 'voice process', 'non voice process',
  'admin executive', 'office administrator', 'front office executive', 'receptionist', 'office assistant',
  'back office executive', 'data entry operator', 'computer operator', 'typing work',
  'production manager', 'production supervisor', 'plant manager', 'quality control', 'quality inspector',
  'maintenance engineer', 'civil engineer', 'mechanical engineer', 'electrical engineer', 'site engineer',
  'site supervisor', 'quantity surveyor', 'autocad draftsman', 'draftsman', 'surveyor',
  'nurse', 'staff nurse', 'pharmacist', 'medical representative', 'physiotherapist', 'lab technician',
  'teacher', 'trainer', 'faculty', 'academic counselor', 'counselor', 'content creator',
  'video editor', 'video editor cum graphic designer', 'photographer', 'cameraman',
  'driver', 'delivery boy', 'delivery partner', 'bike rider', 'field executive', 'warehouse helper',
  'store keeper', 'store manager', 'salesman', 'sales girl', 'shop assistant', 'floor manager',
  'chef', 'cook', 'waiter', 'housekeeping', 'security guard', 'guard', 'supervisor',
  'executive assistant', 'personal assistant', 'secretary', 'office manager',
  'intern', 'internship', 'trainee', 'fresher', 'graduate trainee', 'apprentice',
  'consultant', 'legal advisor', 'advocate', 'company secretary', 'cost accountant', 'chartered accountant',
  'purchase executive', 'procurement officer', 'store executive', 'dispatcher',
  'digital marketing executive', 'seo analyst', 'smm specialist', 'performance marketer',
]

/** City list for location sniffing when no "location:" label exists. */
const CITY_KEYWORDS = [
  'bangalore', 'bengaluru', 'mumbai', 'navi mumbai', 'thane', 'delhi', 'new delhi', 'ncr', 'gurgaon',
  'gurugram', 'noida', 'ghaziabad', 'faridabad', 'hyderabad', 'secunderabad', 'pune', 'chennai',
  'kolkata', 'ahmedabad', 'jaipur', 'indore', 'bhopal', 'nagpur', 'surat', 'vadodara', 'rajkot',
  'coimbatore', 'kochi', 'kerala', 'trivandrum', 'chandigarh', 'lucknow', 'kanpur', 'patna',
  'guwahati', 'bhubaneswar', 'visakhapatnam', 'vijayawada', 'mangalore', 'mysore', 'dehradun',
  'ranchi', 'raipur', 'jodhpur', 'udaipur', 'nasik', 'nashik', 'aurangabad', 'solapur', 'kolhapur',
  'hubli', 'belgaum', 'salem', 'madurai', 'trichy', 'tirupati', 'warangal', 'amritsar', 'ludhiana',
]

/** Roles carry an experience range such as "2-4 years", "3+ years" or "fresher". */
const EXP_RANGE_RE = /(\d{1,2})\s*(?:-|to|–)\s*(\d{1,2})\s*(?:\+)?\s*(?:years?|yrs?)/i
const EXP_MIN_RE = /(\d{1,2})\s*(?:\+)?\s*(?:years?|yrs?)\s*(?:of)?\s*(?:experience|exp)/i
const EXP_LEADING_RE = /(?:experience|exp)\s*[:\-]\s*(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\s*(?:years?|yrs?)?/i

const SALARY_RE = /(?:salary|stipend|ctc|pay|package)\s*[:\-]?\s*([^.\n]{3,80})/i

function firstMatch(text: string, regex: RegExp): string | null {
  const m = text.match(regex)
  return m ? m[0].trim() : null
}

/** Escapes a keyword for safe use inside a RegExp. */
function escapeRe(keyword: string): string {
  return keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// ─── Extraction ───────────────────────────────────────────────────

export interface ExtractedJob {
  companyName: string
  jobRoles: string
  experienceMin: number | null
  experienceMax: number | null
  contactPerson: string
  contactEmail: string
  contactPhone: string
  location: string
  salary: string
  jobDescription: string
  /** Field names the extractor actually found — surfaced in the UI for trust. */
  found: string[]
}

/**
 * Reads the facts of a job post out of its plain text. Values are only set
 * when a pattern matches; the admin reviews and corrects everything anyway.
 */
export function extractJobFromText(rawText: string): ExtractedJob {
  const text = rawText.replace(/\r/g, '')
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const found: string[] = []
  const result: ExtractedJob = {
    companyName: '',
    jobRoles: '',
    experienceMin: null,
    experienceMax: null,
    contactPerson: '',
    contactEmail: '',
    contactPhone: '',
    location: '',
    salary: '',
    jobDescription: '',
    found,
  }

  // E-mail — first address in the text (posts usually list one).
  const emails = [...text.matchAll(EMAIL_RE)].map(m => m[0])
  if (emails.length > 0) {
    result.contactEmail = emails[0].toLowerCase()
    found.push('contactEmail')
  }

  // Phone — prefer a number near "contact"/"call"/"whatsapp" wording, else the first match.
  const phones = [...text.matchAll(PHONE_RE)].map(m => m[0].trim()).filter(p => p.replace(/\D/g, '').length >= 10)
  if (phones.length > 0) {
    let best = phones[0]
    for (const line of lines) {
      if (/contact|call|whatsapp|phone|mobile/i.test(line)) {
        const inLine = [...line.matchAll(PHONE_RE)].map(m => m[0].trim()).find(p => p.replace(/\D/g, '').length >= 10)
        if (inLine) { best = inLine; break }
      }
    }
    result.contactPhone = best
    found.push('contactPhone')
  }

  // Contact person — "Contact: Ramesh Kumar", "HR: Priya", "Contact person - …".
  const personPatterns = [
    /(?:contact\s*person|contact|hr\s*(?:name|contact)?|attn|attention|reach\s*out\s*to|apply\s*(?:to|at)?|coordinator)\s*[:\-–]\s*([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,2})/i,
    /([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){1,2})\s*[,(\[]\s*(?:hr|recruiter|hiring)/i,
  ]
  for (const pattern of personPatterns) {
    const m = text.match(pattern)
    if (m && m[1] && !/\d/.test(m[1]) && !/^(call|whatsapp|email|phone|mobile)$/i.test(m[1].trim())) {
      result.contactPerson = m[1].trim().slice(0, 100)
      found.push('contactPerson')
      break
    }
  }

  // Roles / designations — every known keyword present in the text, most specific first.
  const lower = text.toLowerCase()
  const seen: string[] = []
  const sorted = [...ROLE_KEYWORDS].sort((a, b) => b.length - a.length)
  for (const keyword of sorted) {
    if (seen.length >= 4) break
    const pattern = /[^a-z]/.test(keyword)
      ? new RegExp(`(?<![a-z0-9])${escapeRe(keyword.toLowerCase())}(?![a-z0-9])`, 'i')
      : new RegExp(`\\b${escapeRe(keyword.toLowerCase())}\\b`, 'i')
    if (pattern.test(lower) && !seen.some(s => s.includes(keyword) || keyword.includes(s))) {
      seen.push(keyword.replace(/\b\w/g, c => c.toUpperCase()))
    }
  }
  if (seen.length > 0) {
    result.jobRoles = seen.join(', ')
    found.push('jobRoles')
  }

  // Experience — a "2-4 years" range wins, then "experience: 2-4 yrs", then "3+ years".
  const range = text.match(EXP_RANGE_RE) || text.match(EXP_LEADING_RE)
  if (range) {
    result.experienceMin = Math.min(parseInt(range[1]), parseInt(range[2]))
    result.experienceMax = Math.max(parseInt(range[1]), parseInt(range[2]))
    found.push('experience')
  } else {
    const min = text.match(EXP_MIN_RE)
    if (min) {
      result.experienceMin = parseInt(min[1])
      result.experienceMax = parseInt(min[1])
      found.push('experience')
    }
  }
  if (result.experienceMin === null && /\b(fresher|freshers|no experience|entry level|0 year)\b/i.test(text)) {
    result.experienceMin = 0
    result.experienceMax = 1
    found.push('experience')
  }

  // Company — an explicit label first, then meta hints, then the e-mail domain.
  const companyPatterns = [
    /(?:company|organisation|organization|firm|hiring\s*for|client)\s*[:\-–]\s*([A-Z][A-Za-z0-9&.,'\- ]{1,60})/,
    /(?:we\s+are|join)\s+([A-Z][A-Za-z0-9&'\-]+(?:\s+[A-Z][A-Za-z0-9&'\-]+){0,2})\s*[,.\n]/,
  ]
  for (const pattern of companyPatterns) {
    const m = text.match(pattern)
    if (m && m[1] && !/^(us|the|our|a|an)$/i.test(m[1].trim())) {
      result.companyName = m[1].trim().replace(/[.,;]$/, '').slice(0, 100)
      found.push('companyName')
      break
    }
  }
  if (!result.companyName && result.contactEmail) {
    const domain = result.contactEmail.split('@')[1]
    if (domain && !/gmail\.com|yahoo\.com|hotmail\.com|outlook\.com|icloud\.com|rediffmail/i.test(domain)) {
      const label = domain.split('.')[0].replace(/[-_]/g, ' ')
      result.companyName = label.replace(/\b\w/g, c => c.toUpperCase())
      found.push('companyName')
    }
  }

  // Location — a label first, else a known city name in the text.
  const locationMatch = text.match(/(?:location|job location|city|place|based (?:in|at)|work location)\s*[:\-–]\s*([A-Za-z0-9 ,/&()\-]{2,60})/i)
  if (locationMatch) {
    result.location = locationMatch[1].trim().slice(0, 80)
    found.push('location')
  } else {
    for (const city of CITY_KEYWORDS) {
      if (new RegExp(`\\b${escapeRe(city)}\\b`, 'i').test(lower)) {
        result.location = city.replace(/\b\w/g, c => c.toUpperCase())
        found.push('location')
        break
      }
    }
  }

  // Salary — keep the raw wording; the admin cleans it up if needed.
  const salary = firstMatch(text, SALARY_RE)
  if (salary) {
    result.salary = salary.replace(/^(salary|stipend|ctc|pay|package)\s*[:\-]?\s*/i, '').trim().slice(0, 80)
    if (result.salary) found.push('salary')
  }

  // Description — the most substantial lines of the post (excluding contact noise).
  const descLines = lines
    .filter(l => l.length > 25 && !EMAIL_RE.test(l) && !/^wa\.me|bit\.ly|tinyurl/i.test(l))
    .slice(0, 12)
  if (descLines.length > 0) {
    result.jobDescription = descLines.join('\n').slice(0, 4000)
  }

  return result
}

/** Human-readable summary of what the extractor found, shown in the admin UI. */
export function describeExtraction(extracted: ExtractedJob): string {
  if (extracted.found.length === 0) return 'No fields could be read — fill them in manually.'
  return `Detected: ${extracted.found.join(', ')}`
}
