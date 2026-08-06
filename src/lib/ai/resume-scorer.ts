/**
 * AI Resume Scorer
 *
 * Scores a resume across multiple dimensions using AI:
 * ATS compatibility, missing skills, formatting, keyword density,
 * experience quality, and overall score.
 */

import { chatCompletion, type ChatMessage } from './provider'
import type { ParsedResume } from './resume-parser'

// ─── Types ──────────────────────────────────────────────────────────

export interface ResumeScoreResult {
  overallScore: number
  atsCompatibility: number
  missingSkills: string[]
  formattingScore: number
  keywordDensity: number
  experienceQuality: number
  recommendations: string[]
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert resume scorer and ATS (Applicant Tracking System) specialist.

Analyze the resume data and optionally a job description, then score the resume across these dimensions (each 0-100):

1. **atsCompatibility**: How well the resume is structured for ATS parsing (section headers, formatting, no graphics/tables)
2. **formattingScore**: Overall formatting quality (consistency, readability, length, structure)
3. **keywordDensity**: Relevance and density of industry keywords and action verbs
4. **experienceQuality**: Quality of experience descriptions (quantified achievements, impact, relevance)

Also identify:
- **missingSkills**: Skills commonly expected for the role but missing from the resume
- **recommendations**: Specific, actionable improvement suggestions

Return JSON:
{
  "overallScore": 0-100,
  "atsCompatibility": 0-100,
  "missingSkills": ["skill1", "skill2"],
  "formattingScore": 0-100,
  "keywordDensity": 0-100,
  "experienceQuality": 0-100,
  "recommendations": ["suggestion1", "suggestion2"]
}

Scoring guidelines:
- 90-100: Exceptional, top-tier candidate
- 75-89: Strong, well-qualified
- 60-74: Good, meets requirements
- 40-59: Fair, needs improvement
- 0-39: Weak, significant gaps`

// ─── Score Resume ───────────────────────────────────────────────────

export async function scoreResume(
  resumeData: ParsedResume,
  jobDescription?: string
): Promise<ResumeScoreResult> {
  const jobContext = jobDescription
    ? `\n\nTarget Job Description:\n${jobDescription}`
    : '\n\nNo specific job description provided — score for general employability.'

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Score the following resume data:${jobContext}\n\nResume Data:\n${JSON.stringify(resumeData, null, 2)}`,
    },
  ]

  const result = await chatCompletion(messages, {
    temperature: 0.2,
    maxTokens: 2048,
    responseFormat: 'json_object',
  })

  try {
    const parsed = JSON.parse(result.content)

    return {
      overallScore: clampScore(parsed.overallScore),
      atsCompatibility: clampScore(parsed.atsCompatibility),
      missingSkills: Array.isArray(parsed.missingSkills) ? parsed.missingSkills : [],
      formattingScore: clampScore(parsed.formattingScore),
      keywordDensity: clampScore(parsed.keywordDensity),
      experienceQuality: clampScore(parsed.experienceQuality),
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
    }
  } catch {
    throw new Error('Failed to parse AI resume scoring response.')
  }
}

function clampScore(value: unknown): number {
  const num = Number(value)
  if (isNaN(num)) return 50
  return Math.max(0, Math.min(100, Math.round(num)))
}
