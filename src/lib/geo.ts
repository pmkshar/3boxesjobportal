/**
 * Country + location taxonomy for the job search — the single source shared
 * by the find-jobs UI (country tabs, location dropdown) and the jobs API
 * (country scoping, multi-keyword location matching).
 *
 * The board is India-first: the Country tab defaults to India, and the
 * location dropdown lists Indian states/metros with the city keywords that
 * appear in job location text. Kenya stays available from the tab (SEO
 * content targets it); "All countries" lifts the country filter entirely.
 */

export interface LocationOption {
  label: string
  /** Location-text keywords that match jobs inside this state/city. */
  keywords: string[]
}

export const COUNTRY_TABS = [
  { code: 'IN', label: 'India' },
  { code: 'KE', label: 'Kenya' },
  { code: 'ALL', label: 'All countries' },
] as const

export const INDIA_LOCATIONS: LocationOption[] = [
  { label: 'Mumbai', keywords: ['Mumbai', 'Navi Mumbai', 'Thane'] },
  { label: 'Delhi NCR', keywords: ['Delhi', 'New Delhi', 'NCR', 'Gurugram', 'Gurgaon', 'Noida', 'Ghaziabad', 'Faridabad'] },
  { label: 'Bengaluru', keywords: ['Bengaluru', 'Bangalore', 'Banglore'] },
  { label: 'Hyderabad', keywords: ['Hyderabad', 'Secunderabad'] },
  { label: 'Chennai', keywords: ['Chennai'] },
  { label: 'Pune', keywords: ['Pune'] },
  { label: 'Kolkata', keywords: ['Kolkata', 'Calcutta', 'Howrah'] },
  { label: 'Ahmedabad', keywords: ['Ahmedabad', 'Gandhinagar'] },
  { label: 'Andhra Pradesh', keywords: ['Andhra Pradesh', 'Visakhapatnam', 'Vijayawada', 'Guntur', 'Tirupati'] },
  { label: 'Assam', keywords: ['Assam', 'Guwahati'] },
  { label: 'Bihar', keywords: ['Bihar', 'Patna'] },
  { label: 'Chandigarh', keywords: ['Chandigarh', 'Mohali', 'Panchkula'] },
  { label: 'Chhattisgarh', keywords: ['Chhattisgarh', 'Raipur', 'Bhilai'] },
  { label: 'Goa', keywords: ['Goa', 'Panaji'] },
  { label: 'Gujarat', keywords: ['Gujarat', 'Surat', 'Vadodara', 'Rajkot', 'Ahmedabad', 'Gandhinagar'] },
  { label: 'Haryana', keywords: ['Haryana', 'Gurugram', 'Gurgaon', 'Faridabad', 'Panipat'] },
  { label: 'Himachal Pradesh', keywords: ['Himachal', 'Shimla', 'Dharamshala'] },
  { label: 'Jammu & Kashmir', keywords: ['Jammu', 'Srinagar'] },
  { label: 'Jharkhand', keywords: ['Jharkhand', 'Ranchi', 'Jamshedpur'] },
  { label: 'Karnataka', keywords: ['Karnataka', 'Bengaluru', 'Bangalore', 'Mysuru', 'Mysore', 'Mangaluru', 'Mangalore', 'Hubli'] },
  { label: 'Kerala', keywords: ['Kerala', 'Kochi', 'Cochin', 'Thiruvananthapuram', 'Trivandrum', 'Kozhikode', 'Calicut'] },
  { label: 'Madhya Pradesh', keywords: ['Madhya Pradesh', 'Indore', 'Bhopal', 'Jabalpur', 'Gwalior'] },
  { label: 'Maharashtra', keywords: ['Maharashtra', 'Mumbai', 'Pune', 'Nagpur', 'Nashik', 'Thane', 'Navi Mumbai'] },
  { label: 'Odisha', keywords: ['Odisha', 'Bhubaneswar', 'Cuttack'] },
  { label: 'Punjab', keywords: ['Punjab', 'Ludhiana', 'Amritsar', 'Jalandhar', 'Mohali'] },
  { label: 'Rajasthan', keywords: ['Rajasthan', 'Jaipur', 'Jodhpur', 'Udaipur', 'Kota'] },
  { label: 'Tamil Nadu', keywords: ['Tamil Nadu', 'Chennai', 'Coimbatore', 'Madurai', 'Trichy', 'Tiruchirappalli', 'Salem'] },
  { label: 'Telangana', keywords: ['Telangana', 'Hyderabad', 'Secunderabad', 'Warangal'] },
  { label: 'Uttar Pradesh', keywords: ['Uttar Pradesh', 'Lucknow', 'Kanpur', 'Noida', 'Ghaziabad', 'Varanasi', 'Agra'] },
  { label: 'Uttarakhand', keywords: ['Uttarakhand', 'Dehradun', 'Haridwar'] },
  { label: 'West Bengal', keywords: ['West Bengal', 'Kolkata', 'Howrah', 'Durgapur', 'Siliguri'] },
  { label: 'Puducherry', keywords: ['Puducherry', 'Pondicherry'] },
  { label: 'Remote', keywords: ['Remote', 'Work from home', 'WFH'] },
]

export const KENYA_LOCATIONS: LocationOption[] = [
  { label: 'Nairobi', keywords: ['Nairobi'] },
  { label: 'Mombasa', keywords: ['Mombasa'] },
  { label: 'Kisumu', keywords: ['Kisumu'] },
  { label: 'Nakuru', keywords: ['Nakuru'] },
  { label: 'Eldoret', keywords: ['Eldoret'] },
  { label: 'Remote', keywords: ['Remote', 'Work from home', 'WFH'] },
]

const uniq = (list: string[]) => [...new Set(list.map((s) => s.trim()).filter(Boolean))]

/** Flat keyword lists the API matches against job location text, per country.
 *  Generic remote/WFH terms are deliberately NOT country keywords — a remote
 *  job belongs to the home board, not to every country. */
export const INDIA_KEYWORDS = uniq([
  ...INDIA_LOCATIONS.flatMap((o) => o.keywords),
  'India', 'Bharat',
])
export const KENYA_KEYWORDS = uniq([
  ...KENYA_LOCATIONS.filter((o) => o.label !== 'Remote').flatMap((o) => o.keywords),
  'Kenya',
])

export const COUNTRY_KEYWORDS: Record<'IN' | 'KE', string[]> = {
  IN: INDIA_KEYWORDS,
  KE: KENYA_KEYWORDS,
}

/** The board's home country: its tab includes every job not explicitly
 *  located in another country (unknown, empty or remote location text). */
export const DEFAULT_COUNTRY = 'IN'

/** Keywords of the OTHER countries — a job whose location mentions one of
 *  these is foreign and excluded from the home board. */
export const OTHER_COUNTRY_KEYWORDS: Record<string, string[]> = {
  IN: KENYA_KEYWORDS,
  KE: INDIA_KEYWORDS,
}

/** Location dropdown options for the selected country tab. */
export function locationOptionsFor(country: string): LocationOption[] {
  if (country === 'KE') return KENYA_LOCATIONS
  if (country === 'ALL') {
    return [...INDIA_LOCATIONS, ...KENYA_LOCATIONS.filter((k) => !INDIA_LOCATIONS.some((i) => i.label === k.label))]
  }
  return INDIA_LOCATIONS
}

/**
 * API location keywords for a chosen dropdown label (or raw typed/GPS text):
 * known labels expand to their keyword group; anything else is matched as-is.
 */
export function locationKeywordsFor(label: string, country: string): string[] {
  const l = label.trim()
  if (!l) return []
  const opt = locationOptionsFor(country).find((o) => o.label.toLowerCase() === l.toLowerCase())
  return opt ? opt.keywords : [l]
}

/** Whether a detected GPS city belongs to the board's country (IN or KE). */
export function cityMatchesCountry(city: string, country: 'IN' | 'KE'): boolean {
  const c = city.toLowerCase()
  return COUNTRY_KEYWORDS[country].some((k) => {
    const kk = k.toLowerCase()
    return c.includes(kk) || kk.includes(c)
  })
}
