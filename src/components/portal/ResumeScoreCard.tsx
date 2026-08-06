'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import {
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  TrendingUp,
  XCircle,
} from 'lucide-react'

export interface AiScoreData {
  overall: number
  atsCompatibility: number
  formattingScore: number
  keywordDensity: number
  experienceQuality: number
  missingSkills: string[]
  recommendations: string[]
}

function getScoreColor(score: number): string {
  if (score >= 80) return 'text-emerald-600'
  if (score >= 60) return 'text-amber-600'
  return 'text-red-600'
}

function getScoreBgColor(score: number): string {
  if (score >= 80) return 'bg-emerald-500'
  if (score >= 60) return 'bg-amber-500'
  return 'bg-red-500'
}

function getScoreLabel(score: number): string {
  if (score >= 80) return 'Excellent'
  if (score >= 60) return 'Good'
  if (score >= 40) return 'Fair'
  return 'Needs Work'
}

function getScoreRingColor(score: number): string {
  if (score >= 80) return '#10b981'
  if (score >= 60) return '#f59e0b'
  return '#ef4444'
}

interface ResumeScoreCardProps {
  score: AiScoreData
  compact?: boolean
}

export function ResumeScoreCard({ score, compact = false }: ResumeScoreCardProps) {
  const circumference = 2 * Math.PI * 54
  const offset = circumference - (score.overall / 100) * circumference
  const ringColor = getScoreRingColor(score.overall)

  if (compact) {
    return (
      <div className="flex items-center gap-3">
        <div className="relative h-12 w-12">
          <svg className="h-12 w-12 -rotate-90" viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="54" fill="none" stroke="#e5e7eb" strokeWidth="8" />
            <circle
              cx="60" cy="60" r="54" fill="none"
              stroke={ringColor} strokeWidth="8"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className={`text-sm font-bold ${getScoreColor(score.overall)}`}>
              {score.overall}
            </span>
          </div>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-900">Resume Score</p>
          <p className={`text-xs ${getScoreColor(score.overall)}`}>{getScoreLabel(score.overall)}</p>
        </div>
      </div>
    )
  }

  return (
    <Card className="border-gray-200">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <TrendingUp className="h-5 w-5 text-emerald-600" />
          AI Resume Score
        </CardTitle>
      </CardHeader>
      <CardContent className="p-4 pt-0 space-y-4">
        {/* Overall Score - Circular */}
        <div className="flex items-center justify-center py-2">
          <div className="relative h-32 w-32">
            <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="54" fill="none" stroke="#e5e7eb" strokeWidth="8" />
              <circle
                cx="60" cy="60" r="54" fill="none"
                stroke={ringColor} strokeWidth="8"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                strokeLinecap="round"
                className="transition-all duration-1000 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`text-3xl font-bold ${getScoreColor(score.overall)}`}>
                {score.overall}
              </span>
              <span className="text-xs text-gray-500">/ 100</span>
            </div>
          </div>
          <div className="ml-4">
            <p className={`text-lg font-semibold ${getScoreColor(score.overall)}`}>
              {getScoreLabel(score.overall)}
            </p>
            <p className="text-sm text-gray-500">Overall Score</p>
          </div>
        </div>

        <Separator />

        {/* Score Breakdown */}
        <div className="space-y-3">
          <ScoreBar label="ATS Compatibility" value={score.atsCompatibility} />
          <ScoreBar label="Formatting" value={score.formattingScore} />
          <ScoreBar label="Keyword Density" value={score.keywordDensity} />
          <ScoreBar label="Experience Quality" value={score.experienceQuality} />
        </div>

        <Separator />

        {/* Missing Skills */}
        {score.missingSkills && score.missingSkills.length > 0 && (
          <div>
            <p className="text-sm font-medium text-gray-900 flex items-center gap-1.5 mb-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Missing Skills
            </p>
            <div className="flex flex-wrap gap-1.5">
              {score.missingSkills.map((skill, i) => (
                <Badge
                  key={i}
                  variant="outline"
                  className="text-xs border-amber-300 text-amber-700 bg-amber-50"
                >
                  {skill}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* Recommendations */}
        {score.recommendations && score.recommendations.length > 0 && (
          <div>
            <p className="text-sm font-medium text-gray-900 flex items-center gap-1.5 mb-2">
              <Lightbulb className="h-4 w-4 text-emerald-500" />
              Recommendations
            </p>
            <ul className="space-y-1.5">
              {score.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2 text-sm text-gray-600">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 mt-0.5 shrink-0" />
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-sm text-gray-600">{label}</span>
        <span className={`text-sm font-medium ${getScoreColor(value)}`}>{value}%</span>
      </div>
      <div className="h-2 w-full rounded-full bg-gray-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${getScoreBgColor(value)}`}
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  )
}
