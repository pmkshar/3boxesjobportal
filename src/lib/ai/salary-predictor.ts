/**
 * AI Salary Predictor
 *
 * Predicts salary ranges based on skills, experience, industry, location, and role.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface SalaryPredictInput {
  skills?: string[]
  experience?: number // years
  industry?: string
  location?: string
  role?: string
  education?: string
  companySize?: 'startup' | 'small' | 'medium' | 'large' | 'enterprise'
}

export interface SalaryPredictResult {
  predictedMin: number
  predictedMax: number
  median: number
  marketTrend: 'growing' | 'stable' | 'declining'
  percentile25: number
  percentile75: number
  factors: SalaryFactor[]
  negotiationTips: string[]
  comparisonByLocation: LocationComparison[]
}

export interface SalaryFactor {
  factor: string
  impact: 'positive' | 'negative' | 'neutral'
  description: string
}

export interface LocationComparison {
  location: string
  median: number
  range: string
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert compensation analyst and salary data specialist.

Predict salary ranges based on the provided parameters. Use your knowledge of current market rates, regional differences, and industry trends.

Return JSON:
{
  "predictedMin": number (annual USD),
  "predictedMax": number (annual USD),
  "median": number (annual USD),
  "marketTrend": "growing" | "stable" | "declining",
  "percentile25": number (25th percentile annual USD),
  "percentile75": number (75th percentile annual USD),
  "factors": [
    {
      "factor": "Factor name",
      "impact": "positive" | "negative" | "neutral",
      "description": "How this factor affects salary"
    }
  ],
  "negotiationTips": ["specific negotiation strategies"],
  "comparisonByLocation": [
    {
      "location": "City/Country",
      "median": number,
      "range": "$X-$Y"
    }
  ]
}

Guidelines:
- All values in annual USD
- Be realistic and data-driven
- Include 3-5 key factors that influence the salary
- Provide comparison across 3-4 major locations
- Give actionable negotiation tips`

// ─── Predict Salary ─────────────────────────────────────────────────

export async function predictSalary(input: SalaryPredictInput): Promise<SalaryPredictResult> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Predict salary for:

Skills: ${input.skills?.join(', ') || 'Not specified'}
Experience: ${input.experience || 'Not specified'} years
Industry: ${input.industry || 'Technology'}
Location: ${input.location || 'Not specified'}
Role: ${input.role || 'Not specified'}
Education: ${input.education || 'Not specified'}
Company Size: ${input.companySize || 'Not specified'}`,
    },
  ]

  const result = await chatCompletion(messages, {
    temperature: 0.3,
    maxTokens: 2048,
    responseFormat: 'json_object',
  })

  try {
    const parsed = JSON.parse(result.content)

    return {
      predictedMin: Math.max(0, Number(parsed.predictedMin) || 50000),
      predictedMax: Math.max(0, Number(parsed.predictedMax) || 150000),
      median: Math.max(0, Number(parsed.median) || 100000),
      marketTrend: ['growing', 'stable', 'declining'].includes(parsed.marketTrend as string)
        ? (parsed.marketTrend as SalaryPredictResult['marketTrend'])
        : 'stable',
      percentile25: Math.max(0, Number(parsed.percentile25) || 70000),
      percentile75: Math.max(0, Number(parsed.percentile75) || 130000),
      factors: Array.isArray(parsed.factors)
        ? parsed.factors.map((f: Record<string, unknown>) => ({
            factor: String(f.factor || ''),
            impact: ['positive', 'negative', 'neutral'].includes(f.impact as string)
              ? (f.impact as SalaryFactor['impact'])
              : 'neutral',
            description: String(f.description || ''),
          }))
        : [],
      negotiationTips: Array.isArray(parsed.negotiationTips)
        ? parsed.negotiationTips.map(String)
        : [],
      comparisonByLocation: Array.isArray(parsed.comparisonByLocation)
        ? parsed.comparisonByLocation.map((l: Record<string, unknown>) => ({
            location: String(l.location || ''),
            median: Math.max(0, Number(l.median) || 0),
            range: String(l.range || ''),
          }))
        : [],
    }
  } catch {
    throw new Error('Failed to parse AI salary prediction response.')
  }
}
