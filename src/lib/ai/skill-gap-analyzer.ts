/**
 * AI Skill Gap Analyzer
 *
 * Analyzes skill gaps between a user's current skills and a target role,
 * providing recommendations, courses, certifications, and estimated time.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface SkillGapInput {
  currentSkills: { name: string; proficiency: number }[]
  targetRole: string
  experience?: number // years
  industry?: string
}

export interface SkillGapResult {
  gaps: SkillGap[]
  recommendations: string[]
  courses: CourseRecommendation[]
  certifications: CertificationRecommendation[]
  estimatedTime: string
  matchScore: number
}

export interface SkillGap {
  skill: string
  currentLevel: number
  requiredLevel: number
  gap: number
  priority: 'critical' | 'important' | 'nice-to-have'
}

export interface CourseRecommendation {
  name: string
  platform: string
  duration: string
  url?: string
  coversSkills: string[]
}

export interface CertificationRecommendation {
  name: string
  provider: string
  coversSkills: string[]
  estimatedCost?: string
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert career advisor and skill gap analyst.

Analyze the gap between the user's current skills and what's required for the target role.

Return JSON:
{
  "gaps": [
    {
      "skill": "Skill name",
      "currentLevel": 0-100,
      "requiredLevel": 0-100,
      "gap": 0-100 (difference),
      "priority": "critical" | "important" | "nice-to-have"
    }
  ],
  "recommendations": ["strategic recommendations for closing gaps"],
  "courses": [
    {
      "name": "Course name",
      "platform": "Platform (Udemy, Coursera, LinkedIn Learning, etc.)",
      "duration": "Estimated duration (e.g., '4 weeks')",
      "url": "URL if known (optional)",
      "coversSkills": ["skills this course covers"]
    }
  ],
  "certifications": [
    {
      "name": "Certification name",
      "provider": "Provider organization",
      "coversSkills": ["skills this cert validates"],
      "estimatedCost": "Cost if known (optional)"
    }
  ],
  "estimatedTime": "Estimated time to close all critical gaps (e.g., '6-9 months')",
  "matchScore": 0-100 (current fit for the target role)
}

Guidelines:
- Priority: "critical" = must-have for the role, "important" = strongly preferred, "nice-to-have" = helpful
- Suggest real, well-known courses and certifications
- Be realistic about timelines
- Match score should reflect how ready the person is for the target role`

// ─── Analyze Skill Gaps ─────────────────────────────────────────────

export async function analyzeSkillGaps(input: SkillGapInput): Promise<SkillGapResult> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Analyze skill gaps for:

Current Skills:
${input.currentSkills.map((s) => `- ${s.name}: ${s.proficiency}%`).join('\n')}

Target Role: ${input.targetRole}
Experience: ${input.experience || 'Not specified'} years
Industry: ${input.industry || 'Not specified'}`,
    },
  ]

  const result = await chatCompletion(messages, {
    temperature: 0.3,
    maxTokens: 4096,
    responseFormat: 'json_object',
  })

  try {
    const parsed = JSON.parse(result.content)

    return {
      gaps: Array.isArray(parsed.gaps)
        ? parsed.gaps.map((g: Record<string, unknown>) => ({
            skill: String(g.skill || ''),
            currentLevel: Number(g.currentLevel) || 0,
            requiredLevel: Number(g.requiredLevel) || 0,
            gap: Number(g.gap) || 0,
            priority: ['critical', 'important', 'nice-to-have'].includes(g.priority as string)
              ? (g.priority as SkillGap['priority'])
              : 'important',
          }))
        : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.map(String) : [],
      courses: Array.isArray(parsed.courses)
        ? parsed.courses.map((c: Record<string, unknown>) => ({
            name: String(c.name || ''),
            platform: String(c.platform || ''),
            duration: String(c.duration || ''),
            url: c.url ? String(c.url) : undefined,
            coversSkills: Array.isArray(c.coversSkills) ? c.coversSkills.map(String) : [],
          }))
        : [],
      certifications: Array.isArray(parsed.certifications)
        ? parsed.certifications.map((c: Record<string, unknown>) => ({
            name: String(c.name || ''),
            provider: String(c.provider || ''),
            coversSkills: Array.isArray(c.coversSkills) ? c.coversSkills.map(String) : [],
            estimatedCost: c.estimatedCost ? String(c.estimatedCost) : undefined,
          }))
        : [],
      estimatedTime: parsed.estimatedTime || '3-6 months',
      matchScore: Math.max(0, Math.min(100, Number(parsed.matchScore) || 50)),
    }
  } catch {
    throw new Error('Failed to parse AI skill gap analysis response.')
  }
}
