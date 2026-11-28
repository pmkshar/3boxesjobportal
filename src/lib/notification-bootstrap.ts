/**
 * First-run alerts derived from the real database.
 *
 * The notification centre shows alerts created by real events (application
 * submitted, interview scheduled, offer answered…). On a portal where nothing
 * has triggered yet every bell is empty and looks broken. So when a signed-in
 * user opens their notifications and has none at all, a few REAL alerts are
 * derived from the current database state — once for that user.
 *
 * Everything below is a live count from PostgreSQL; nothing is invented.
 */

import type { NotificationType } from '@/lib/notify'

interface BootstrapAlert {
  title: string
  message: string
  type?: NotificationType
  link?: string
}

const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'HR_MANAGER', 'INTERVIEWER']

function plural(count: number, singular: string, pluralForm?: string): string {
  return `${count} ${count === 1 ? singular : (pluralForm || `${singular}s`)}`
}

/**
 * Creates the first alerts for a user who has none. Safe to call on every
 * GET /api/notifications — it returns immediately once the user has any.
 * Failures are swallowed by the caller's try/catch; the list still loads.
 */
export async function ensureBootstrapNotifications(userId: string, role: string): Promise<void> {
  const { db } = await import('@/lib/db')
  const { notifyUser } = await import('@/lib/notify')

  const existing = await db.notification.count({ where: { userId } })
  if (existing > 0) return

  const alerts: BootstrapAlert[] = []

  if (ADMIN_ROLES.includes(role)) {
    const twoWeeksAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
    const [unverifiedCompanies, pendingApplications, newUsers, activeJobs, totalUsers] = await Promise.all([
      db.corporateProfile.count({ where: { isVerified: false } }),
      db.application.count({ where: { status: { in: ['APPLIED', 'SCREENING'] } } }),
      db.user.count({ where: { createdAt: { gte: twoWeeksAgo } } }),
      db.job.count({ where: { status: 'ACTIVE' } }),
      db.user.count(),
    ])

    alerts.push({
      title: 'Notification centre is live',
      message: 'Alerts for applications, interviews, offers, job posts and new registrations will appear here from now on.',
      type: 'info',
      link: '/notifications',
    })
    if (unverifiedCompanies > 0) {
      alerts.push({
        title: plural(unverifiedCompanies, 'company') + ' awaiting verification',
        message: `${plural(unverifiedCompanies, 'company')} ${unverifiedCompanies === 1 ? 'is' : 'are'} pending verification. Review them to make their jobs visible.`,
        type: 'warning',
        link: '/company-verification',
      })
    }
    if (pendingApplications > 0) {
      alerts.push({
        title: plural(pendingApplications, 'application') + ' awaiting review',
        message: `${plural(pendingApplications, 'application')} ${pendingApplications === 1 ? 'is' : 'are'} in APPLIED or SCREENING status right now.`,
        type: 'info',
        link: '/analytics',
      })
    }
    if (newUsers > 0) {
      alerts.push({
        title: plural(newUsers, 'new registration') + ' in the last 14 days',
        message: `${plural(newUsers, 'user')} ${newUsers === 1 ? 'has' : 'have'} joined the portal in the last 14 days (total ${totalUsers}).`,
        type: 'info',
        link: '/users',
      })
    }
    alerts.push({
      title: plural(activeJobs, 'active job') + ' on the portal',
      message: `${plural(activeJobs, 'job')} ${activeJobs === 1 ? 'is' : 'are'} open for applications right now.`,
      type: 'success',
      link: '/analytics',
    })
  } else if (role === 'JOB_SEEKER') {
    const [activeJobs, profile] = await Promise.all([
      db.job.count({ where: { status: 'ACTIVE' } }),
      db.jobSeekerProfile.findFirst({ where: { userId } }),
    ])

    alerts.push({
      title: 'Welcome to 3 Boxes Jobs',
      message: 'Application updates, interview invitations and offer decisions will show up here.',
      type: 'success',
      link: '/candidate/notifications',
    })
    alerts.push({
      title: plural(activeJobs, 'open job') + ' right now',
      message: `${plural(activeJobs, 'job')} ${activeJobs === 1 ? 'is' : 'are'} accepting applications.`,
      type: 'info',
      link: '/candidate/jobs',
    })
    const profileMissing = !profile || !profile.headline || !profile.skills || !profile.education
    if (profileMissing) {
      alerts.push({
        title: 'Your profile is incomplete',
        message: 'Add your headline, skills and education to appear in employer searches and AI matching.',
        type: 'warning',
        link: '/candidate/profile',
      })
    }
  } else if (role === 'CORPORATE') {
    const corporate = await db.corporateProfile.findUnique({
      where: { userId },
      select: { id: true, companyName: true, isVerified: true },
    })
    const [myJobs, myApplications, totalCandidates] = await Promise.all([
      corporate ? db.job.count({ where: { corporateId: corporate.id, status: 'ACTIVE' } }) : Promise.resolve(0),
      corporate ? db.application.count({ where: { job: { corporateId: corporate.id } } }) : Promise.resolve(0),
      db.user.count({ where: { role: 'JOB_SEEKER' } }),
    ])

    alerts.push({
      title: corporate?.companyName ? `Welcome, ${corporate.companyName}` : 'Welcome to 3 Boxes Jobs',
      message: 'New applications, scheduled interviews and offer answers for your jobs will show up here.',
      type: 'success',
      link: '/employer/notifications',
    })
    if (!corporate?.isVerified) {
      alerts.push({
        title: 'Company verification pending',
        message: 'Your company is not verified yet. Verified companies get the trust badge and better visibility.',
        type: 'warning',
        link: '/employer/profile',
      })
    }
    alerts.push({
      title: `${plural(myApplications, 'application')} on your jobs`,
      message: myApplications > 0
        ? `Candidates have applied to your jobs (${plural(myJobs, 'active job')} live).`
        : `No applications yet — ${plural(myJobs, 'active job')} live. Applications will appear here.`,
      type: myApplications > 0 ? 'info' : 'info',
      link: '/employer/applications',
    })
    alerts.push({
      title: plural(totalCandidates, 'candidate') + ' on the portal',
      message: `${plural(totalCandidates, 'job seeker')} ${totalCandidates === 1 ? 'is' : 'are'} looking for opportunities.`,
      type: 'info',
      link: '/employer/find-candidates',
    })
  } else if (role === 'RECRUITER') {
    const totalCandidates = await db.user.count({ where: { role: 'JOB_SEEKER' } })
    alerts.push({
      title: 'Welcome to 3 Boxes Jobs',
      message: 'Interviews you schedule and offers you manage will show up here.',
      type: 'success',
      link: '/recruiter/notifications',
    })
    alerts.push({
      title: plural(totalCandidates, 'candidate') + ' available',
      message: `${plural(totalCandidates, 'job seeker')} ${totalCandidates === 1 ? 'is' : 'are'} on the portal right now.`,
      type: 'info',
      link: '/recruiter/search',
    })
  }

  for (const alert of alerts) {
    // In-app only (no emailTemplate): the welcome set never emails anyone.
    await notifyUser(userId, {
      title: alert.title,
      message: alert.message,
      type: alert.type || 'info',
      link: alert.link,
    })
  }
}
