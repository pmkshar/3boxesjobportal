/**
 * AI Service Layer — Public API
 *
 * Re-exports all AI service modules for convenient imports.
 */

export { chatCompletion, generateEmbedding, getAvailableProviders, getDefaultProvider } from './provider'
export type { AIProvider, ChatMessage, ChatCompletionOptions, ChatCompletionResult, EmbeddingResult } from './provider'

export { parseResume } from './resume-parser'
export type { ParsedResume, EducationEntry, ExperienceEntry, ProjectEntry } from './resume-parser'

export { scoreResume } from './resume-scorer'
export type { ResumeScoreResult } from './resume-scorer'

export { generateJobDescription } from './jd-generator'
export type { JDInput, JDOutput } from './jd-generator'

export { rankCandidates } from './candidate-ranker'
export type { JobDetails, CandidateProfile, CandidateRankResult } from './candidate-ranker'

export { evaluateInterviewAnswer, evaluateMultipleAnswers } from './interview-evaluator'
export type { InterviewEvaluationInput, InterviewEvaluationResult } from './interview-evaluator'

export { analyzeSkillGaps } from './skill-gap-analyzer'
export type { SkillGapInput, SkillGapResult, SkillGap, CourseRecommendation, CertificationRecommendation } from './skill-gap-analyzer'

export { evaluateJobFit } from './job-fit-evaluator'
export type { CandidateProfile as JobFitCandidateProfile, JobFitResult } from './job-fit-evaluator'

export { getCareerAdvice } from './career-coach'
export type { CareerCoachInput, CareerCoachResult, UpskillingSuggestion, SalaryInsight, CareerPathStep, ResourceLink } from './career-coach'

export { predictSalary } from './salary-predictor'
export type { SalaryPredictInput, SalaryPredictResult, SalaryFactor, LocationComparison } from './salary-predictor'

export { validateAuth, checkAiRateLimit, aiErrorResponse, parseJsonBody } from './route-helpers'
