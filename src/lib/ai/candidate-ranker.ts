/**
 * AI Candidate Ranker
 *
 * Ranks candidates for a job using AI analysis of their profiles/resumes.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface JobDetails {
  title: string
  department?: string
  description?: string
  requiredSkills?: string[]
  experienceLevel?: string
  location?: string
}

export interface CandidateProfile {
  candidateId: string
  name: string
  skills?: string[]
  experience?: string
  education?: string
  summary?: string
  resumeText?: string
}

export interface CandidateRankResult {
  candidateId: string
  name: string
  overallScore: number
  skillMatch: number
  experienceMatch: number
  educationMatch: number
  cultureFit: number
  reasons: string[]
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert recruiter and talent analyst. Rank candidates for a job position.

For each candidate, provide scores (0-100) and reasoning:
- **skillMatch**: How well their skills match the job requirements
- **experienceMatch**: How relevant their experience level and background is
- **educationMatch**: How well their education aligns with the role
- **cultureFit**: Estimated culture fit based on background indicators
- **overallScore**: Weighted overall score (skillMatch 40%, experienceMatch 30%, educationMatch 15%, cultureFit 15%)
- **reasons**: 2-4 brief reasons for the score

Return JSON:
{
  "rankings": [
    {
      "candidateId": "id",
      "name": "name",
      "overallScore": 0-100,
      "skillMatch": 0-100,
      "experienceMatch": 0-100,
      "educationMatch": 0-100,
      "cultureFit": 0-100,
      "reasons": ["reason1", "reason2"]
    }
  ]
}

Rank from highest to lowest overallScore. Be fair and objective.`

// ─── Rank Candidates ───────────────────────────────────────────────

export async function rankCandidates(
  job: JobDetails,
  candidates: CandidateProfile[]
): Promise<CandidateRankResult[]> {
  if (!candidates.length) return []

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Job Position:\n${JSON.stringify(job, null, 2)}\n\nCandidates:\n${JSON.stringify(candidates, null, 2)}`,
    },
  ]

  const result = await chatCompletion(messages, {
    temperature: 0.2,
    maxTokens: 4096,
    responseFormat: 'json_object',
  })

  try {
    const parsed = JSON.parse(result.content)
    const rawRankings: unknown[] = Array.isArray(parsed.rankings) ? parsed.rankings : []

    return rawRankings
      .map((r) => {
        const item = r as Record<string, unknown>
        return {
          candidateId: String(item.candidateId || ''),
          name: String(item.name || ''),
          overallScore: clamp(item.overallScore),
          skillMatch: clamp(item.skillMatch),
          experienceMatch: clamp(item.experienceMatch),
          educationMatch: clamp(item.educationMatch),
          cultureFit: clamp(item.cultureFit),
          reasons: Array.isArray(item.reasons) ? item.reasons.map(String) : [],
        }
      })
      .sort((a, b) => b.overallScore - a.overallScore)
  } catch {
    throw new Error('Failed to parse AI candidate ranking response.')
  }
}

function clamp(value: unknown): number {
  const num = Number(value)
  if (isNaN(num)) return 50
  return Math.max(0, Math.min(100, Math.round(num)))
}
