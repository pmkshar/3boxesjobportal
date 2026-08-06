/**
 * AI Interview Evaluator
 *
 * Evaluates interview answers using AI for scoring and feedback.
 * Replaces hardcoded scoring logic in AiInterviewView.tsx.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface InterviewEvaluationInput {
  question: string
  answer: string
  jobRole: string
  difficulty: 'junior' | 'mid' | 'senior' | 'lead'
  category?: 'technical' | 'behavioral' | 'situational' | 'culture_fit'
}

export interface InterviewEvaluationResult {
  score: number
  technicalAccuracy: number
  communicationScore: number
  feedback: string
  suggestions: string[]
  strengths: string[]
  weaknesses: string[]
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert interview evaluator and technical assessor.

Evaluate the candidate's interview answer based on:
1. **Technical Accuracy** (0-100): Is the answer technically correct? Does it demonstrate depth of knowledge appropriate for the difficulty level?
2. **Communication Score** (0-100): Is the answer well-structured, clear, and concise? Does the candidate communicate effectively?
3. **Overall Score** (0-100): Weighted combination considering both technical merit and communication quality for the given difficulty level.

Difficulty expectations:
- junior: Basic understanding, some gaps acceptable
- mid: Solid understanding, few gaps, can apply concepts
- senior: Deep understanding, best practices, trade-off awareness
- lead: Strategic thinking, mentoring ability, system-level perspective

Return JSON:
{
  "score": 0-100,
  "technicalAccuracy": 0-100,
  "communicationScore": 0-100,
  "feedback": "2-3 sentence overall assessment",
  "suggestions": ["specific improvement suggestions"],
  "strengths": ["what they did well"],
  "weaknesses": ["areas needing improvement"]
}

Be constructive, specific, and fair. Even partial answers deserve some credit.`

// ─── Evaluate Interview Answer ──────────────────────────────────────

export async function evaluateInterviewAnswer(
  input: InterviewEvaluationInput
): Promise<InterviewEvaluationResult> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Job Role: ${input.jobRole}
Difficulty: ${input.difficulty}
Category: ${input.category || 'general'}

Question: ${input.question}

Candidate's Answer: ${input.answer}`,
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
      score: clampScore(parsed.score),
      technicalAccuracy: clampScore(parsed.technicalAccuracy),
      communicationScore: clampScore(parsed.communicationScore),
      feedback: parsed.feedback || 'No feedback provided.',
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
      weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses : [],
    }
  } catch {
    throw new Error('Failed to parse AI interview evaluation response.')
  }
}

/**
 * evaluateMultipleAnswers — Batch evaluate multiple Q&A pairs and return aggregated results.
 */
export async function evaluateMultipleAnswers(
  inputs: InterviewEvaluationInput[]
): Promise<{ evaluations: InterviewEvaluationResult[]; averageScore: number }> {
  // Evaluate in parallel (up to 5 at a time to avoid rate limits)
  const batchSize = 5
  const evaluations: InterviewEvaluationResult[] = []

  for (let i = 0; i < inputs.length; i += batchSize) {
    const batch = inputs.slice(i, i + batchSize)
    const results = await Promise.all(batch.map((input) => evaluateInterviewAnswer(input)))
    evaluations.push(...results)
  }

  const averageScore =
    evaluations.length > 0
      ? Math.round(evaluations.reduce((sum, e) => sum + e.score, 0) / evaluations.length)
      : 0

  return { evaluations, averageScore }
}

function clampScore(value: unknown): number {
  const num = Number(value)
  if (isNaN(num)) return 50
  return Math.max(0, Math.min(100, Math.round(num)))
}
