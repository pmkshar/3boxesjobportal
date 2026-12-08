'use client'

/**
 * Shared job-listing card list for the employer dashboards.
 *
 *  - CORPORATE passes title="Company Jobs": every listing of the company, each
 *    card showing who posted it ("Posted by").
 *  - RECRUITER passes title="My Jobs": only the listings they posted themselves.
 */

import { useTheme } from '@/lib/theme'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Briefcase, MapPin, Clock, Users, UserCheck } from 'lucide-react'

export function MyJobsList({ jobs, onRefresh, title = 'My Jobs', emptyText = 'No jobs posted yet' }: {
  jobs: any[]
  onRefresh: () => void
  title?: string
  emptyText?: string
}) {
  const { theme } = useTheme()

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-[#0E0E23]">{title} ({jobs.length})</h2>
        <Button size="sm" className="bg-[var(--theme-primary)] hover:bg-[var(--theme-primary-hover)] text-white text-xs rounded-lg" onClick={onRefresh}>
          Refresh
        </Button>
      </div>
      {jobs.length === 0 ? (
        <div className="text-center py-16 text-[#7F839A]">
          <Briefcase className="h-12 w-12 mx-auto mb-3 text-gray-300" />
          <p className="text-sm">{emptyText}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <div key={job.id} className="stat-card-hover bg-white rounded-xl p-4 border border-[#E4E7F0]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center border border-[#E4E7F0]" style={{ background: `linear-gradient(135deg, ${theme.primary}1A 0%, ${theme.primaryRing}1A 100%)` }}>
                    <Briefcase className="h-5 w-5 text-[var(--theme-primary)]" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[#0E0E23]">{job.title}</h3>
                    <div className="flex flex-wrap gap-3 mt-1 text-xs text-[#7F839A]">
                      <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{job.location || 'Remote'}</span>
                      <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{new Date(job.postedDate).toLocaleDateString()}</span>
                      <span className="flex items-center gap-1"><Users className="h-3 w-3" />{job.applications?.length ?? job.applicationCount ?? 0} apps</span>
                      {job.postedBy?.name && (
                        <span className="flex items-center gap-1"><UserCheck className="h-3 w-3" />Posted by {job.postedBy.name}</span>
                      )}
                    </div>
                  </div>
                </div>
                <Badge variant="outline" className={`text-[10px] h-5 px-2 border-0 font-medium ${
                  job.status === 'ACTIVE' ? 'bg-[var(--theme-primary-light)] text-[var(--theme-primary)]' : 'bg-[#EAEDF7] text-[#7F839A]'
                }`}>{job.status}</Badge>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
