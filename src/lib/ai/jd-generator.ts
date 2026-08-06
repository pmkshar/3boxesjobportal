/**
 * AI Job Description Generator
 *
 * Generates professional, ATS-friendly job descriptions from basic input.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface JDInput {
  title: string
  department?: string
  skills?: string[]
  experience?: string
  location?: string
  employmentType?: 'full-time' | 'part-time' | 'contract' | 'internship'
  company?: string
  industry?: string
  salaryRange?: string
}

export interface JDOutput {
  description: string
  requirements: string[]
  responsibilities: string[]
  benefits: string[]
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert HR copywriter who creates professional, ATS-friendly job descriptions.

Generate a complete job description based on the input parameters. The JD should be:
- Professional and inclusive language
- ATS-optimized (clear section headers, keyword-rich)
- Detailed but concise
- Legally compliant (no discriminatory language)

Return JSON:
{
  "description": "A compelling 2-3 paragraph overview of the role and company",
  "requirements": ["List of 5-8 required qualifications"],
  "responsibilities": ["List of 5-8 key responsibilities"],
  "benefits": ["List of 4-6 benefits/perks"]
}

Guidelines:
- Use action verbs for responsibilities (Lead, Design, Implement, etc.)
- Distinguish must-have vs nice-to-have in requirements
- Include both technical and soft skills
- Make the description engaging to attract top talent`

// ─── Generate JD ────────────────────────────────────────────────────

export async function generateJobDescription(input: JDInput): Promise<JDOutput> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Generate a job description for:\n${JSON.stringify(input, null, 2)}`,
    },
  ]

  const result = await chatCompletion(messages, {
    temperature: 0.7,
    maxTokens: 2048,
    responseFormat: 'json_object',
  })

  try {
    const parsed = JSON.parse(result.content)

    return {
      description: parsed.description || '',
      requirements: Array.isArray(parsed.requirements) ? parsed.requirements : [],
      responsibilities: Array.isArray(parsed.responsibilities) ? parsed.responsibilities : [],
      benefits: Array.isArray(parsed.benefits) ? parsed.benefits : [],
    }
  } catch {
    throw new Error('Failed to parse AI job description response.')
  }
}
