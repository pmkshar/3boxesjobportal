/**
 * AI Job Fit Evaluator
 *
 * Evaluates how well a candidate profile fits a specific job description.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface CandidateProfile {
  skills?: string[]
  experience?: number // years
  education?: string
  currentRole?: string
  summary?: string
  values?: string[]
  location?: string
}

export interface JobFitResult {
  overallFit: number
  skillMatch: number
  experienceMatch: number
  missingSkills: string[]
  strengths: string[]
  recommendations: string[]
  cultureFit?: number
  growthPotential?: number
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert talent matching analyst.

Evaluate how well a candidate fits a specific job. Provide scores (0-100) and analysis:

- **overallFit**: Weighted overall fit score
- **skillMatch**: How well candidate's skills match job requirements
- **experienceMatch**: How well experience level and background match
- **cultureFit**: Estimated culture/values alignment (0-100, optional)
- **growthPotential**: Potential for growth in the role (0-100, optional)
- **missingSkills**: Skills the job requires but candidate lacks
- **strengths**: Candidate's strong points for this role
- **recommendations**: Suggestions for improving fit

Weight: skillMatch 35%, experienceMatch 30%, cultureFit 20%, growthPotential 15%

Return JSON:
{
  "overallFit": 0-100,
  "skillMatch": 0-100,
  "experienceMatch": 0-100,
  "missingSkills": ["skill1"],
  "strengths": ["strength1"],
  "recommendations": ["rec1"],
  "cultureFit": 0-100,
  "growthPotential": 0-100
}`

// ─── Evaluate Job Fit ───────────────────────────────────────────────

export async function evaluateJobFit(
  candidateProfile: CandidateProfile,
  jobDescription: string
): Promise<JobFitResult> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Candidate Profile:
Skills: ${candidateProfile.skills?.join(', ') || 'Not specified'}
Experience: ${candidateProfile.experience || 'Not specified'} years
Education: ${candidateProfile.education || 'Not specified'}
Current Role: ${candidateProfile.currentRole || 'Not specified'}
Summary: ${candidateProfile.summary || 'Not provided'}
Values: ${candidateProfile.values?.join(', ') || 'Not specified'}
Location: ${candidateProfile.location || 'Not specified'}

Job Description:
${jobDescription}`,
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
      overallFit: clamp(parsed.overallFit),
      skillMatch: clamp(parsed.skillMatch),
      experienceMatch: clamp(parsed.experienceMatch),
      missingSkills: Array.isArray(parsed.missingSkills) ? parsed.missingSkills.map(String) : [],
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.map(String) : [],
      cultureFit: parsed.cultureFit != null ? clamp(parsed.cultureFit) : undefined,
      growthPotential: parsed.growthPotential != null ? clamp(parsed.growthPotential) : undefined,
    }
  } catch {
    throw new Error('Failed to parse AI job fit evaluation response.')
  }
}

function clamp(value: unknown): number {
  const num = Number(value)
  if (isNaN(num)) return 50
  return Math.max(0, Math.min(100, Math.round(num)))
}
