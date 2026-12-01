/**
 * Vision OCR for the admin Data Sourcing module.
 *
 * Reads the text of an image — Instagram/Facebook post screenshots, resume
 * scans — through a vision-language model. Two providers, first configured
 * wins:
 *  1. Z-AI vision (glm-4.6v) — credentials come from ZAI_API_KEY +
 *     ZAI_BASE_URL env vars, or the SDK's own .z-ai-config file when one is
 *     present (local dev sandboxes).
 *  2. OpenAI vision (gpt-4o-mini) — when only OPENAI_API_KEY is set.
 *
 * Images are passed as base64 data URLs; no bytes ever leave the request
 * except to the configured model provider.
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export type VisionProvider = 'z-ai' | 'openai'

const TRANSCRIBE_PROMPT = [
  'Transcribe EVERY piece of text you can see, exactly as written,',
  'preserving the original line breaks. Include headings, names, e-mail',
  'addresses, phone numbers, cities and salaries. Do not summarise, do not',
  'add commentary — output the raw text only.',
].join(' ')

/** True when at least one vision provider can be used in this process. */
export function visionConfigured(): boolean {
  return visionProvider() !== null
}

/** The provider that would be used, or null when none is configured. */
export function visionProvider(): VisionProvider | null {
  if (process.env.ZAI_API_KEY && process.env.ZAI_BASE_URL) return 'z-ai'
  // The SDK also reads a .z-ai-config file (cwd → home → /etc); present in
  // local dev sandboxes, absent on Vercel.
  for (const dir of [process.cwd(), os.homedir(), '/etc']) {
    try {
      const file = path.join(dir, '.z-ai-config')
      if (fs.existsSync(file)) {
        const config = JSON.parse(fs.readFileSync(file, 'utf-8')) as { baseUrl?: string; apiKey?: string }
        if (config.baseUrl && config.apiKey) return 'z-ai'
      }
    } catch { /* unreadable config files are skipped */ }
  }
  if (process.env.OPENAI_API_KEY) return 'openai'
  return null
}

/** Human-readable setup hint for the admin UI when vision is not available. */
export function visionSetupHint(): string {
  return 'Image reading needs a vision model. Add ZAI_API_KEY + ZAI_BASE_URL (or OPENAI_API_KEY) to the Vercel environment variables — until then, copy the post text and use “Extract from Text”, or type the details manually.'
}

interface VisionResult {
  provider: VisionProvider
  text: string
}

/** Minimal structural type for the parts of the Z-AI client this module uses. */
type VisionContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }

interface ZAIClient {
  chat: {
    completions: {
      createVision: (body: {
        model: string
        messages: Array<{ role: 'user'; content: VisionContentPart[] }>
        thinking?: { type: 'disabled' | 'enabled' }
      }) => Promise<{ choices?: Array<{ message?: { content?: string } }> }>
    }
  }
}

/** Runs one vision call against the Z-AI gateway (env config or config file). */
async function zaiVision(dataUrl: string, prompt: string): Promise<string> {
  const { default: ZAI } = await import('z-ai-web-dev-sdk')
  const envConfig = process.env.ZAI_API_KEY && process.env.ZAI_BASE_URL
    ? { apiKey: process.env.ZAI_API_KEY, baseUrl: process.env.ZAI_BASE_URL }
    : undefined
  // The SDK's constructor is typed private (its factory reads a config file);
  // at runtime it accepts the config object directly, which is what lets a
  // Vercel deployment authenticate through environment variables.
  const ZAIWithConfig = ZAI as unknown as new (config: { baseUrl: string; apiKey: string }) => ZAIClient
  const zai: ZAIClient = envConfig ? new ZAIWithConfig(envConfig) : await ZAI.create()
  const response = await zai.chat.completions.createVision({
    model: 'glm-4.6v',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
    thinking: { type: 'disabled' },
  })
  return response?.choices?.[0]?.message?.content ?? ''
}

/** Same task through OpenAI's vision model when that is the configured key. */
async function openaiVision(dataUrl: string, prompt: string): Promise<string> {
  const { default: OpenAI } = await import('openai')
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  const response = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    max_tokens: 2000,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ],
  })
  return response.choices[0]?.message?.content ?? ''
}

/**
 * Reads text out of an image with the given prompt (`prompt` defaults to a
 * plain transcription instruction). `dataUrl` is a full
 * `data:<mime>;base64,…` URL. Throws a descriptive error when no provider is
 * configured or every configured provider fails.
 */
export async function visionReadText(dataUrl: string, prompt = TRANSCRIBE_PROMPT): Promise<VisionResult> {
  const provider = visionProvider()
  if (!provider) {
    const error = new Error(visionSetupHint())
    error.name = 'VisionNotConfigured'
    throw error
  }

  const order: VisionProvider[] = provider === 'z-ai' ? ['z-ai', 'openai'] : ['openai', 'z-ai']
  const failures: string[] = []
  for (const candidate of order) {
    const available = candidate === 'z-ai'
      ? !!(process.env.ZAI_API_KEY && process.env.ZAI_BASE_URL) || hasZaiConfigFile()
      : !!process.env.OPENAI_API_KEY
    if (!available) continue
    try {
      const text = candidate === 'z-ai' ? await zaiVision(dataUrl, prompt) : await openaiVision(dataUrl, prompt)
      if (text.trim()) return { provider: candidate, text: text.trim() }
      failures.push(`${candidate}: empty response`)
    } catch (err: unknown) {
      failures.push(`${candidate}: ${err instanceof Error ? err.message : 'failed'}`)
    }
  }
  throw new Error(`Could not read the image (${failures.join('; ')}). Try a clearer screenshot or paste the text instead.`)
}

function hasZaiConfigFile(): boolean {
  for (const dir of [process.cwd(), os.homedir(), '/etc']) {
    try {
      const file = path.join(dir, '.z-ai-config')
      if (!fs.existsSync(file)) continue
      const config = JSON.parse(fs.readFileSync(file, 'utf-8')) as { baseUrl?: string; apiKey?: string }
      if (config.baseUrl && config.apiKey) return true
    } catch { /* skip */ }
  }
  return false
}

// ─── Structured extraction from a job-post image ──────────────────

export interface VisionJobFields {
  companyName?: string
  jobRoles?: string
  contactPerson?: string
  contactEmail?: string
  contactPhone?: string
  location?: string
  salary?: string
  experienceMin?: number | null
  experienceMax?: number | null
  jobDescription?: string
  fullText?: string
}

const JOB_FIELDS_INSTRUCTION = [
  'This is a screenshot of a hiring / job post. Read it and answer with ONLY a',
  'JSON object (no markdown fence, no commentary) with these keys:',
  'companyName, jobRoles (comma-separated designations), contactPerson,',
  'contactEmail, contactPhone, location, salary, experienceMin (number or null),',
  'experienceMax (number or null), jobDescription (the requirement text),',
  'fullText (every piece of text in the image, with line breaks).',
  'Use an empty string when a value is not in the image — never invent one.',
].join(' ')

/** Pulls the first balanced JSON object out of a model reply. */
export function parseJsonReply(reply: string): VisionJobFields | null {
  const start = reply.indexOf('{')
  if (start === -1) return null
  let depth = 0
  for (let i = start; i < reply.length; i++) {
    if (reply[i] === '{') depth++
    else if (reply[i] === '}') {
      depth--
      if (depth === 0) {
        try {
          return JSON.parse(reply.slice(start, i + 1)) as VisionJobFields
        } catch {
          return null
        }
      }
    }
  }
  return null
}

/** The strict-JSON prompt used for job-post screenshots. */
export function jobFieldsPrompt(): string {
  return JOB_FIELDS_INSTRUCTION
}
