/**
 * AI Career Coach
 *
 * Provides personalized career advice, upskilling suggestions,
 * and salary insights using AI.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface CareerCoachInput {
  profile: {
    skills?: string[]
    experience?: number
    currentRole?: string
    education?: string
    goals?: string[]
    interests?: string[]
  }
  question: string
  context?: string
}

export interface CareerCoachResult {
  advice: string
  upskillingSuggestions: UpskillingSuggestion[]
  salaryInsights?: SalaryInsight
  careerPath?: CareerPathStep[]
  resources: ResourceLink[]
}

export interface UpskillingSuggestion {
  skill: string
  reason: string
  priority: 'high' | 'medium' | 'low'
  estimatedTime: string
}

export interface SalaryInsight {
  currentRange?: string
  potentialRange?: string
  marketTrend: 'growing' | 'stable' | 'declining'
  notes: string
}

export interface CareerPathStep {
  role: string
  timeline: string
  skillsNeeded: string[]
}

export interface ResourceLink {
  title: string
  type: 'article' | 'course' | 'book' | 'community'
  description: string
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert career coach and advisor. Provide personalized, actionable career guidance.

Based on the user's profile and question, provide:
1. **advice**: Detailed, personalized career advice (3-5 paragraphs)
2. **upskillingSuggestions**: Skills to learn with priority and timeline
3. **salaryInsights**: Current and potential salary info with market trends (optional)
4. **careerPath**: Suggested career progression steps (optional)
5. **resources**: Relevant resources (articles, courses, books, communities)

Return JSON:
{
  "advice": "detailed career advice",
  "upskillingSuggestions": [
    {
      "skill": "Skill name",
      "reason": "Why this skill matters",
      "priority": "high" | "medium" | "low",
      "estimatedTime": "Time to learn (e.g., '3-6 months')"
    }
  ],
  "salaryInsights": {
    "currentRange": "$X-$Y",
    "potentialRange": "$X-$Y",
    "marketTrend": "growing" | "stable" | "declining",
    "notes": "Market context and notes"
  },
  "careerPath": [
    {
      "role": "Next role",
      "timeline": "When to aim for this",
      "skillsNeeded": ["skills to develop"]
    }
  ],
  "resources": [
    {
      "title": "Resource title",
      "type": "article" | "course" | "book" | "community",
      "description": "Brief description"
    }
  ]
}

Be encouraging but realistic. Tailor advice to the specific profile and question.`

// ─── Career Coaching ────────────────────────────────────────────────

export async function getCareerAdvice(input: CareerCoachInput): Promise<CareerCoachResult> {
  const profileSummary = `
Skills: ${input.profile.skills?.join(', ') || 'Not specified'}
Experience: ${input.profile.experience || 'Not specified'} years
Current Role: ${input.profile.currentRole || 'Not specified'}
Education: ${input.profile.education || 'Not specified'}
Goals: ${input.profile.goals?.join(', ') || 'Not specified'}
Interests: ${input.profile.interests?.join(', ') || 'Not specified'}`

  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `User Profile:${profileSummary}

${input.context ? `Context: ${input.context}\n\n` : ''}Question: ${input.question}`,
    },
  ]

  const result = await chatCompletion(messages, {
    temperature: 0.6,
    maxTokens: 4096,
    responseFormat: 'json_object',
  })

  try {
    const parsed = JSON.parse(result.content)

    return {
      advice: parsed.advice || 'No advice generated.',
      upskillingSuggestions: Array.isArray(parsed.upskillingSuggestions)
        ? parsed.upskillingSuggestions.map((s: Record<string, unknown>) => ({
            skill: String(s.skill || ''),
            reason: String(s.reason || ''),
            priority: ['high', 'medium', 'low'].includes(s.priority as string)
              ? (s.priority as UpskillingSuggestion['priority'])
              : 'medium',
            estimatedTime: String(s.estimatedTime || ''),
          }))
        : [],
      salaryInsights: parsed.salaryInsights
        ? {
            currentRange: parsed.salaryInsights.currentRange
              ? String(parsed.salaryInsights.currentRange)
              : undefined,
            potentialRange: parsed.salaryInsights.potentialRange
              ? String(parsed.salaryInsights.potentialRange)
              : undefined,
            marketTrend: ['growing', 'stable', 'declining'].includes(
              parsed.salaryInsights.marketTrend as string
            )
              ? (parsed.salaryInsights.marketTrend as SalaryInsight['marketTrend'])
              : 'stable',
            notes: String(parsed.salaryInsights.notes || ''),
          }
        : undefined,
      careerPath: Array.isArray(parsed.careerPath)
        ? parsed.careerPath.map((s: Record<string, unknown>) => ({
            role: String(s.role || ''),
            timeline: String(s.timeline || ''),
            skillsNeeded: Array.isArray(s.skillsNeeded) ? s.skillsNeeded.map(String) : [],
          }))
        : undefined,
      resources: Array.isArray(parsed.resources)
        ? parsed.resources.map((r: Record<string, unknown>) => ({
            title: String(r.title || ''),
            type: ['article', 'course', 'book', 'community'].includes(r.type as string)
              ? (r.type as ResourceLink['type'])
              : 'article',
            description: String(r.description || ''),
          }))
        : [],
    }
  } catch {
    throw new Error('Failed to parse AI career coach response.')
  }
}
