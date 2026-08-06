/**
 * AI Resume Parser
 *
 * Extracts structured data from resume text using AI.
 * Supports output as JSON with typed fields.
 */

import { chatCompletion, type ChatMessage } from './provider'

// ─── Types ──────────────────────────────────────────────────────────

export interface ParsedResume {
  name: string
  email: string
  phone: string
  skills: string[]
  education: EducationEntry[]
  experience: ExperienceEntry[]
  companies: string[]
  projects: ProjectEntry[]
  certifications: string[]
  summary: string
}

export interface EducationEntry {
  institution: string
  degree: string
  field: string
  year: string
  gpa?: string
}

export interface ExperienceEntry {
  company: string
  role: string
  duration: string
  description: string
  highlights: string[]
}

export interface ProjectEntry {
  name: string
  description: string
  technologies: string[]
  link?: string
}

// ─── System Prompt ──────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an expert resume parser. Extract structured information from the resume text provided.

Return a JSON object with exactly this structure:
{
  "name": "Full name of the person",
  "email": "Email address (empty string if not found)",
  "phone": "Phone number (empty string if not found)",
  "skills": ["array of technical and soft skills mentioned"],
  "education": [
    {
      "institution": "School/University name",
      "degree": "Degree type (BSc, MSc, PhD, etc.)",
      "field": "Field of study",
      "year": "Graduation year or timeframe",
      "gpa": "GPA if mentioned (optional)"
    }
  ],
  "experience": [
    {
      "company": "Company name",
      "role": "Job title/role",
      "duration": "Time period (e.g., '2020-2023')",
      "description": "Brief description of responsibilities",
      "highlights": ["Key achievements or responsibilities"]
    }
  ],
  "companies": ["Array of unique company names from experience"],
  "projects": [
    {
      "name": "Project name",
      "description": "Brief project description",
      "technologies": ["Technologies used"],
      "link": "URL if available (optional)"
    }
  ],
  "certifications": ["Array of certifications mentioned"],
  "summary": "A 2-3 sentence professional summary based on the resume content"
}

Rules:
- Extract ALL skills mentioned (technical, tools, frameworks, languages, soft skills)
- Be thorough with experience details
- If a field is not found in the resume, use an empty string or empty array
- Standardize skill names (e.g., "JS" → "JavaScript", "TS" → "TypeScript")
- For dates, use a consistent format`

// ─── Parse Resume ───────────────────────────────────────────────────

export async function parseResume(resumeText: string): Promise<ParsedResume> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: `Parse the following resume text and return structured JSON:\n\n${resumeText}`,
    },
  ]

  const result = await chatCompletion(messages, {
    temperature: 0.1,
    maxTokens: 4096,
    responseFormat: 'json_object',
  })

  try {
    const parsed = JSON.parse(result.content)

    // Validate and provide defaults for missing fields
    return {
      name: parsed.name || '',
      email: parsed.email || '',
      phone: parsed.phone || '',
      skills: Array.isArray(parsed.skills) ? parsed.skills : [],
      education: Array.isArray(parsed.education) ? parsed.education : [],
      experience: Array.isArray(parsed.experience) ? parsed.experience : [],
      companies: Array.isArray(parsed.companies) ? parsed.companies : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      certifications: Array.isArray(parsed.certifications) ? parsed.certifications : [],
      summary: parsed.summary || '',
    }
  } catch {
    throw new Error('Failed to parse AI response as valid resume data. The AI returned non-JSON output.')
  }
}
