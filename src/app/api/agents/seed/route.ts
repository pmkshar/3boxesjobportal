import { NextResponse } from 'next/server'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

// POST /api/agents/seed - Create default AI agents in the REAL database (Prisma)
// This is safe to call on production — it only creates agent records (no fake stats)
export async function POST() {
  try {
    // Idempotent — only create agents that don't already exist
    const existingCount = await db.aIAgent.count().catch(() => 0)

    if (existingCount > 0) {
      const agents = await db.aIAgent.findMany()
      return NextResponse.json({
        message: 'Agents already exist in database',
        count: agents.length,
        agents: agents.map(a => ({ id: a.id, name: a.name, type: a.type, status: a.status })),
      })
    }

    // Create 4 default agents with ZERO stats (no fake metrics)
    const agentDefs = [
      {
        id: 'agent-company-001',
        name: 'Company Outreach Agent',
        type: 'ADMIN_OUTREACH_COMPANY',
        description: 'Sends real introduction emails to companies about 3 Boxes Jobs partnership opportunities. Uses Resend to actually deliver emails. Targets CorporateProfile records that haven\'t been invited yet.',
        dailyLimit: 50,
        status: 'ACTIVE',
        strategy: JSON.stringify({
          targetIndustry: 'Technology, Finance, Healthcare',
          emailTemplate: 'company_introduction',
          followUpInterval: '3_days',
          maxFollowUps: '3',
          source: 'CorporateProfile table (invitationSent=false)',
        }),
      },
      {
        id: 'agent-candidate-001',
        name: 'Candidate Outreach Agent',
        type: 'ADMIN_OUTREACH_CANDIDATE',
        description: 'Sends real personalized emails to job seekers encouraging them to onboard. Uses Resend to actually deliver emails. Targets JOB_SEEKER users that haven\'t been invited yet.',
        dailyLimit: 50,
        status: 'ACTIVE',
        strategy: JSON.stringify({
          emailTemplate: 'candidate_introduction',
          followUpInterval: '5_days',
          maxFollowUps: '2',
          includeJobRecommendations: 'true',
          source: 'User table (role=JOB_SEEKER, invitationSent=false)',
        }),
      },
      {
        id: 'agent-hr-001',
        name: 'HR Outreach Agent',
        type: 'ADMIN_OUTREACH_HR',
        description: 'Sends real introduction emails to HR managers and recruiters to onboard them as recruiting partners. Uses Resend to actually deliver emails. Targets HR_MANAGER and RECRUITER users.',
        dailyLimit: 50,
        status: 'ACTIVE',
        strategy: JSON.stringify({
          targetRoles: 'HR_MANAGER, RECRUITER',
          emailTemplate: 'hr_introduction',
          followUpInterval: '4_days',
          maxFollowUps: '2',
          source: 'User table (role in [HR_MANAGER, RECRUITER], invitationSent=false)',
        }),
      },
      {
        id: 'agent-dataentry-001',
        name: 'Data Entry Agent',
        type: 'ADMIN_DATA_ENTRY',
        description: 'Watches for resume uploads (ZIP/individual) and creates candidate profiles in the portal. Sends welcome emails with login credentials via Resend.',
        dailyLimit: 200,
        status: 'ACTIVE',
        strategy: JSON.stringify({
          autoCreateCandidates: 'true',
          sendWelcomeEmail: 'true',
          welcomeEmailTemplate: 'onboardingInvite',
          defaultPassword: 'Welcome@123',
          requireEmailVerification: 'false',
        }),
      },
    ]

    const created: Array<{ id: string; name: string; type: string; status: string }> = []
    for (const def of agentDefs) {
      try {
        const agent = await db.aIAgent.create({
          data: {
            id: def.id,
            name: def.name,
            type: def.type as any,
            description: def.description,
            status: def.status as any,
            strategy: def.strategy,
            dailyLimit: def.dailyLimit,
            dailySent: 0,
            dailyResetAt: new Date(),
            totalTasks: 0,
            totalSuccess: 0,
            totalFailed: 0,
            totalEmailsSent: 0,
            totalResponses: 0,
            totalConversions: 0,
            avgResponseRate: 0,
            createdBy: 'system',
          },
        })
        created.push({ id: agent.id, name: agent.name, type: agent.type, status: agent.status })
      } catch (e: any) {
        // Skip if already exists
        if (!e.message.includes('Unique constraint')) {
          console.error('Failed to create agent:', e.message)
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `Created ${created.length} agents in the database with zero stats. Run any agent to actually send real emails via Resend.`,
      count: created.length,
      agents: created.map(a => ({ id: a.id, name: a.name, type: a.type, status: a.status })),
    })
  } catch (error: any) {
    console.error('[agents/seed] Error:', error)
    return NextResponse.json({
      error: 'Failed to seed agents',
      details: error.message,
    }, { status: 500 })
  }
}
