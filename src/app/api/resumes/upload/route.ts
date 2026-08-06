import { NextRequest, NextResponse } from 'next/server'

const MAX_FILE_SIZE = 20 * 1024 * 1024 // 20MB
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])
const ALLOWED_EXTENSIONS = new Set(['pdf', 'doc', 'docx'])

function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.')
  return parts.length > 1 ? parts[parts.length - 1] : ''
}

async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require('pdf-parse')
    const data = await pdfParse(buffer)
    return data.text || ''
  } catch (err) {
    console.error('PDF parse error:', err)
    throw new Error('Failed to extract text from PDF. The file may be corrupted or password-protected.')
  }
}

async function extractTextFromDocx(buffer: Buffer): Promise<string> {
  try {
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({ buffer })
    return result.value || ''
  } catch (err) {
    console.error('DOCX parse error:', err)
    throw new Error('Failed to extract text from DOCX. The file may be corrupted.')
  }
}

interface ParsedResume {
  summary: string
  experience: Array<{
    company: string
    role: string
    duration: string
    description: string
  }>
  education: Array<{
    institution: string
    degree: string
    year: string
    grade?: string
  }>
  skills: Array<{ name: string; level: string; source: string }>
  certifications: Array<{ name: string; year: string; issuer: string }>
  projects: Array<{ name: string; description: string; link?: string }>
  languages: Array<{ name: string; proficiency: string }>
  achievements: string[]
}

interface AiScore {
  overall: number
  atsCompatibility: number
  formattingScore: number
  keywordDensity: number
  experienceQuality: number
  missingSkills: string[]
  recommendations: string[]
}

async function callAiParser(rawText: string): Promise<{ parsed: ParsedResume; score: AiScore }> {
  try {
    const ZAI = (await import('z-ai-web-dev-sdk')).default
    const client = await ZAI.create()

    const parsePrompt = `You are a professional resume parser and ATS (Applicant Tracking System) analyst.

Given the raw text extracted from a resume, parse it into a structured JSON format AND provide an ATS compatibility score.

RAW RESUME TEXT:
---
${rawText}
---

Return a single JSON object with exactly this structure (no markdown, no code fences, just raw JSON):
{
  "parsed": {
    "summary": "string - professional summary if found, empty string if not",
    "experience": [{"company": "string", "role": "string", "duration": "string", "description": "string"}],
    "education": [{"institution": "string", "degree": "string", "year": "string", "grade": "string"}],
    "skills": [{"name": "string", "level": "Beginner|Intermediate|Advanced|Expert", "source": "Self|AI"}],
    "certifications": [{"name": "string", "year": "string", "issuer": "string"}],
    "projects": [{"name": "string", "description": "string", "link": "string"}],
    "languages": [{"name": "string", "proficiency": "Native|Professional|Conversational"}],
    "achievements": ["string"]
  },
  "score": {
    "overall": number 0-100,
    "atsCompatibility": number 0-100,
    "formattingScore": number 0-100,
    "keywordDensity": number 0-100,
    "experienceQuality": number 0-100,
    "missingSkills": ["string - skills commonly expected but missing"],
    "recommendations": ["string - specific actionable improvements"]
  }
}

Scoring guidelines:
- ATS Compatibility: How well the resume would be parsed by automated ATS systems (clear sections, standard headings, no tables/columns)
- Formatting: Structure quality, section organization, consistent formatting
- Keyword Density: Presence of industry-standard keywords and action verbs
- Experience Quality: Depth of experience descriptions, quantifiable achievements, impact statements
- Missing Skills: Identify commonly expected skills for the candidate's field that are absent
- Recommendations: 3-5 specific, actionable suggestions to improve the resume

Parse as much as you can from the text. If a section is not found, return an empty array/string for that field.`

    const response = await client.chat.completions.create({
      messages: [
        { role: 'system', content: 'You are a professional resume parser. Always respond with valid JSON only, no markdown or code fences.' },
        { role: 'user', content: parsePrompt },
      ],
      temperature: 0.2,
    })

    const content = response.choices?.[0]?.message?.content || ''
    // Strip markdown code fences if present
    const jsonStr = content.replace(/```json?\n?/g, '').replace(/```/g, '').trim()
    const result = JSON.parse(jsonStr)

    // Validate and provide defaults
    const parsed: ParsedResume = {
      summary: result.parsed?.summary || '',
      experience: Array.isArray(result.parsed?.experience) ? result.parsed.experience : [],
      education: Array.isArray(result.parsed?.education) ? result.parsed.education : [],
      skills: Array.isArray(result.parsed?.skills) ? result.parsed.skills : [],
      certifications: Array.isArray(result.parsed?.certifications) ? result.parsed.certifications : [],
      projects: Array.isArray(result.parsed?.projects) ? result.parsed.projects : [],
      languages: Array.isArray(result.parsed?.languages) ? result.parsed.languages : [],
      achievements: Array.isArray(result.parsed?.achievements) ? result.parsed.achievements : [],
    }

    const score: AiScore = {
      overall: Math.min(100, Math.max(0, Number(result.score?.overall) || 0)),
      atsCompatibility: Math.min(100, Math.max(0, Number(result.score?.atsCompatibility) || 0)),
      formattingScore: Math.min(100, Math.max(0, Number(result.score?.formattingScore) || 0)),
      keywordDensity: Math.min(100, Math.max(0, Number(result.score?.keywordDensity) || 0)),
      experienceQuality: Math.min(100, Math.max(0, Number(result.score?.experienceQuality) || 0)),
      missingSkills: Array.isArray(result.score?.missingSkills) ? result.score.missingSkills : [],
      recommendations: Array.isArray(result.score?.recommendations) ? result.score.recommendations : [],
    }

    return { parsed, score }
  } catch (err) {
    console.error('AI parser error:', err)
    // Fallback: return basic parsed data with low scores
    return {
      parsed: {
        summary: rawText.substring(0, 500),
        experience: [],
        education: [],
        skills: [],
        certifications: [],
        projects: [],
        languages: [],
        achievements: [],
      },
      score: {
        overall: 25,
        atsCompatibility: 30,
        formattingScore: 20,
        keywordDensity: 25,
        experienceQuality: 20,
        missingSkills: ['Unable to parse - please try again or fill manually'],
        recommendations: ['AI parsing was unable to process this resume. Please try uploading a different format or fill in details manually.'],
      },
    }
  }
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('file') as File | null
    const userId = formData.get('userId') as string | null

    if (!file || !userId) {
      return NextResponse.json(
        { error: 'File and userId are required' },
        { status: 400 }
      )
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: 'File size exceeds 20MB limit' },
        { status: 400 }
      )
    }

    // Validate file type
    const ext = getFileExtension(file.name)
    if (!ALLOWED_EXTENSIONS.has(ext) && !ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: 'Unsupported file format. Please upload PDF, DOC, or DOCX files.' },
        { status: 400 }
      )
    }

    // Read file buffer
    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    // Extract text based on file type
    let rawText = ''
    const fileType = ext.toUpperCase()

    if (ext === 'pdf') {
      rawText = await extractTextFromPdf(buffer)
    } else if (ext === 'docx') {
      rawText = await extractTextFromDocx(buffer)
    } else if (ext === 'doc') {
      // .doc (legacy Word format) - try mammoth, may not work for all .doc files
      try {
        rawText = await extractTextFromDocx(buffer)
      } catch {
        return NextResponse.json(
          { error: 'Legacy .doc format is not fully supported. Please convert to .docx or PDF and try again.' },
          { status: 400 }
        )
      }
    }

    if (!rawText.trim()) {
      return NextResponse.json(
        { error: 'Could not extract any text from the file. The file may be empty or contain only images.' },
        { status: 400 }
      )
    }

    // Call AI parser
    const { parsed, score } = await callAiParser(rawText)

    // Try to save to database
    try {
      const { memoryStore } = await import('@/lib/memory-store')
      if (await memoryStore.isDbAvailable()) {
        const { db } = await import('@/lib/db')

        // Unset any existing default resume
        await db.resume.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        })

        const resume = await db.resume.create({
          data: {
            userId,
            title: file.name.replace(/\.[^.]+$/, '') || 'Uploaded Resume',
            summary: parsed.summary || null,
            experience: JSON.stringify(parsed.experience),
            education: JSON.stringify(parsed.education),
            skills: JSON.stringify(parsed.skills),
            certifications: JSON.stringify(parsed.certifications),
            projects: JSON.stringify(parsed.projects),
            languages: JSON.stringify(parsed.languages),
            achievements: JSON.stringify(parsed.achievements),
            template: 'professional',
            isDefault: true,
            aiGenerated: true,
            lastAiUpdate: new Date(),
            fileName: file.name,
            fileType,
            fileSize: file.size,
            rawText,
            aiScore: JSON.stringify(score),
            parsedData: JSON.stringify(parsed),
            uploadSource: true,
          },
        })

        return NextResponse.json({
          resume,
          parsedData: parsed,
          aiScore: score,
          message: 'Resume uploaded and parsed successfully',
        }, { status: 201 })
      }
    } catch (dbErr) {
      console.error('DB save error:', dbErr)
    }

    // Demo mode fallback
    return NextResponse.json({
      resume: {
        id: `demo-upload-${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, ''),
        summary: parsed.summary,
        experience: parsed.experience,
        education: parsed.education,
        skills: parsed.skills,
        certifications: parsed.certifications,
        projects: parsed.projects,
        languages: parsed.languages,
        achievements: parsed.achievements,
        fileName: file.name,
        fileType,
        fileSize: file.size,
        uploadSource: true,
      },
      parsedData: parsed,
      aiScore: score,
      message: 'Resume uploaded and parsed (demo mode)',
    }, { status: 201 })
  } catch (error) {
    console.error('Resume upload error:', error)
    return NextResponse.json(
      { error: 'Failed to upload resume. Please try again.' },
      { status: 500 }
    )
  }
}
