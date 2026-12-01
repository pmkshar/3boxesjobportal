/**
 * IP geolocation + device parsing for login awareness.
 *
 * Resolution order (fastest first):
 *   1. Vercel geo headers (`x-vercel-ip-city` etc.) — set by the edge on every production
 *      request, zero extra latency.
 *   2. ipwho.is lookup for the client IP (free, no key) — used on non-Vercel hosts and for
 *      the IP → city mapping the headers do not cover. Fails soft (nulls) after 2.5 s.
 *
 * The browser/user-agent strings are parsed with small regexes — no extra dependency.
 */

export interface LoginGeo {
  ip: string | null
  city: string | null
  region: string | null
  country: string | null
  device: string | null
  browser: string | null
  os: string | null
  userAgent: string | null
}

function isPrivateIp(ip: string): boolean {
  return /^(10\.|127\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|::1|fc|fd)/i.test(ip)
}

export function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return request.headers.get('x-real-ip') || null
}

async function lookupIpWhoIs(ip: string): Promise<{ city: string | null; region: string | null; country: string | null } | null> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      signal: controller.signal,
      headers: { 'User-Agent': '3boxesjobs-login-geo' },
    })
    clearTimeout(timer)
    if (!res.ok) return null
    const data = (await res.json()) as { success?: boolean; city?: string; region?: string; country?: string }
    if (data.success === false) return null
    return { city: data.city || null, region: data.region || null, country: data.country || null }
  } catch {
    return null
  }
}

function parseUserAgent(ua: string): { device: string; browser: string; os: string } {
  const device = /mobile|iphone|android.*mobile/i.test(ua)
    ? 'Mobile'
    : /ipad|tablet/i.test(ua)
      ? 'Tablet'
      : 'Desktop'
  let browser = 'Unknown browser'
  if (/edg\//i.test(ua)) browser = 'Edge'
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera'
  else if (/chrome\//i.test(ua) && !/chromium/i.test(ua)) browser = 'Chrome'
  else if (/firefox\//i.test(ua)) browser = 'Firefox'
  else if (/safari\//i.test(ua)) browser = 'Safari'
  else if (/curl|postman|node/i.test(ua)) browser = 'API client'
  let os = 'Unknown OS'
  if (/windows/i.test(ua)) os = 'Windows'
  else if (/android/i.test(ua)) os = 'Android'
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS'
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS'
  else if (/linux/i.test(ua)) os = 'Linux'
  return { device, browser, os }
}

/** Resolve where a login request came from. Never throws — unknowns become nulls. */
export async function resolveLoginGeo(request: Request): Promise<LoginGeo> {
  const userAgent = request.headers.get('user-agent') || null
  const parsed = userAgent ? parseUserAgent(userAgent) : { device: null, browser: null, os: null }

  const ip = getClientIp(request)
  let city = request.headers.get('x-vercel-ip-city')
  let region = request.headers.get('x-vercel-ip-country-region')
  let country = request.headers.get('x-vercel-ip-country')

  // Vercel sets these as URI-encoded values.
  city = city ? safeDecode(city) : null
  region = region ? safeDecode(region) : null
  country = country ? safeDecode(country) : null

  if ((!city || !country) && ip && !isPrivateIp(ip)) {
    const fallback = await lookupIpWhoIs(ip)
    if (fallback) {
      city = city || fallback.city
      region = region || fallback.region
      country = country || fallback.country
    }
  }

  return {
    ip,
    city,
    region,
    country,
    device: parsed.device,
    browser: parsed.browser,
    os: parsed.os,
    userAgent,
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** "Bengaluru, India" style label; falls back to whatever parts exist. */
export function formatGeoLabel(geo: { city?: string | null; region?: string | null; country?: string | null }): string {
  const parts = [geo.city, geo.region, geo.country].filter((v): v is string => !!v)
  return parts.length ? parts.slice(0, 3).join(', ') : 'Unknown location'
}
