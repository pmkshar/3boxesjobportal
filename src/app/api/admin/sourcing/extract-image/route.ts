/**
 * Admin Data Sourcing — extract job facts from a post image.
 *
 *   POST /api/admin/sourcing/extract-image   (multipart form: file, sourceUrl?)
 *
 * Instagram hiring posts are frequently a picture with the details painted
 * into it — no text to scrape or copy. This route reads the image through a
 * vision model (see src/lib/ai/vision.ts), asks it for the structured fields,
 * and falls back to the regex extractor over the transcribed text for
 * anything the model missed. Auth: SUPER_ADMIN or ADMIN bearer token.
 */

import { NextRequest, NextResponse } from 'next/server'
import { ADMIN_ROLES, requireAuth } from '@/lib/auth-helpers'
import { extractJobFromText, describeExtraction, type ExtractedJob } from '@/lib/sourcing/extract'
import { detectPlatform } from '@/lib/sourcing/scraper'
import { visionReadText, visionConfigured, visionSetupHint, jobFieldsPrompt, parseJsonReply } from '@/lib/ai/vision'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED = /\.(png|jpe?g|webp|gif)$/i

const clean = (value: unknown, max = 500): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request, ADMIN_ROLES)
  if (auth instanceof NextResponse) return auth

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid form data' }, { status: 400 })
  }

  const file = formData.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Attach the post image (screenshot)' }, { status: 400 })
  }
  if (!ALLOWED.test(file.name) && !file.type.startsWith('image/')) {
    return NextResponse.json({ error: 'Use an image file — .png, .jpg, .webp or .gif' }, { status: 415 })
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: 'Image is larger than 5 MB — crop it or take a smaller screenshot' }, { status: 413 })
  }

  const sourceUrl = String(formData.get('sourceUrl') || '').trim()
  const warnings: string[] = []

  const buffer = Buffer.from(await file.arrayBuffer())
  const mime = file.type || 'image/png'
  const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`

  let reply: string
  try {
    const result = await visionReadText(dataUrl, jobFieldsPrompt())
    reply = result.text
    if (result.provider === 'openai') warnings.push('Read through the OpenAI vision fallback.')
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Could not read the image'
    if (err instanceof Error && err.name === 'VisionNotConfigured') {
      return NextResponse.json({ error: message, hint: visionSetupHint(), configured: visionConfigured() }, { status: 501 })
    }
    return NextResponse.json({ error: message }, { status: 502 })
  }

  // The model answers with a JSON object; the transcription tail of the reply
  // (when it adds one) still lands in fullText for the regex fallback.
  const fields = parseJsonReply(reply)
  const fullText = clean(fields?.fullText, 50_000) || reply

  // Start from the regex extraction over everything the model read, then let
  // the model's structured answers win — both stay verifiable in the review form.
  const extracted: ExtractedJob = extractJobFromText(fullText)
  if (fields) {
    const modelValues: Array<[keyof ExtractedJob, unknown]> = [
      ['companyName', clean(fields.companyName, 120)],
      ['jobRoles', clean(fields.jobRoles, 300)],
      ['contactPerson', clean(fields.contactPerson, 120)],
      ['contactEmail', clean(fields.contactEmail, 200).toLowerCase()],
      ['contactPhone', clean(fields.contactPhone, 60)],
      ['location', clean(fields.location, 120)],
      ['salary', clean(fields.salary, 120)],
      ['jobDescription', clean(fields.jobDescription, 4000)],
    ]
    for (const [key, value] of modelValues) {
      if (typeof value === 'string' && value) {
        extracted[key] = value as never
        if (!extracted.found.includes(key as string)) extracted.found.push(key as string)
      }
    }
    const min = Number(fields.experienceMin)
    const max = Number(fields.experienceMax)
    if (Number.isFinite(min) && min >= 0 && min <= 60) extracted.experienceMin = Math.round(min)
    if (Number.isFinite(max) && max >= 0 && max <= 60) extracted.experienceMax = Math.round(max)
  } else {
    warnings.push('The model did not return structured fields — values below were read with the text patterns instead.')
  }

  if (!extracted.contactEmail && !extracted.contactPhone) {
    warnings.push('No e-mail or phone could be read from the image — type them in before converting the lead.')
  }
  if (extracted.found.length === 0) {
    warnings.push('The image may not contain readable hiring details — check the screenshot or paste the text instead.')
  }

  return NextResponse.json({
    platform: sourceUrl ? detectPlatform(sourceUrl) : 'instagram',
    method: 'image-vision',
    warnings,
    extracted,
    summary: describeExtraction(extracted),
    rawText: fullText.slice(0, 50_000),
    sourceUrl,
  })
}
