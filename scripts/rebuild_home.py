#!/usr/bin/env python3
"""Rebuild HomePage hero + jobs section to match the JobBox index-4 template screenshot."""
import re

P = '/home/z/my-project/src/components/portal/HomePage.tsx'
s = open(P).read()

# ---------------------------------------------------------------- HERO -----
hero_re = re.compile(r'\{/\* ===== HERO.*?\*/\}\s*<section.*?</section>', re.S)
HERO = '''
      {/* ===== HERO — JobBox index-4 ===== */}
      <section className="relative bg-[#eff2fb] overflow-hidden">
        {/* soft decorative blobs */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-[#3c65f5]/10 rounded-full blur-3xl" />
          <div className="absolute bottom-0 -right-24 w-[30rem] h-[30rem] bg-[#e0e6f7]/60 rounded-full blur-3xl" />
        </div>

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 lg:pt-16 pb-12 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-center">
            {/* Left — headline, description, search bar (template block-banner) */}
            <div>
              <motion.h1
                initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }}
                className="text-4xl sm:text-[44px] lg:text-[48px] lg:leading-[60px] font-bold text-[#05264e]"
              >
                Get The{' '}
                <span className="relative inline-block">
                  <span className="absolute left-0 bottom-1 w-full h-[16px] bg-[#3c65f5] opacity-10" aria-hidden />
                  <span className="relative text-[#3c65f5]">Right Job</span>
                </span>
                <br className="hidden sm:block" /> You Deserve
              </motion.h1>
              <motion.p
                initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}
                className="mt-5 text-[15px] sm:text-base text-[#4f5e64] max-w-xl"
              >
                Search and apply to jobs across India with AI-powered matching, an ATS-friendly
                resume builder, AI mock interviews and skill gap analysis — free for every job seeker.
              </motion.p>

              {/* Search bar — template form-find: two selects + keyword + blue Search */}
              <motion.div
                initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25 }}
                className="mt-8 bg-white rounded-lg border border-[#e0e6f7] shadow-[0_12px_30px_-12px_rgba(10,42,105,0.18)] p-2 flex flex-col sm:flex-row items-stretch gap-2"
              >
                <div className="relative flex-1 sm:flex-none sm:w-[120px]">
                  <Clock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a0abb8] pointer-events-none" />
                  <select
                    value={searchExp}
                    onChange={(e) => setSearchExp(e.target.value)}
                    className="w-full h-11 pl-9 pr-7 rounded-md text-sm font-medium text-[#4f5e64] bg-gray-50 border-0 focus:outline-none focus:ring-2 focus:ring-[#3c65f5] appearance-none cursor-pointer"
                  >
                    <option value="">Experience</option>
                    <option>Fresher</option>
                    <option>1 year</option>
                    <option>2 years</option>
                    <option>3 years</option>
                    <option>5+ years</option>
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#a0abb8] pointer-events-none" />
                </div>
                <div className="relative flex-1 sm:flex-none sm:w-[150px]">
                  <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a0abb8] pointer-events-none" />
                  <select
                    value={searchLocation}
                    onChange={(e) => setSearchLocation(e.target.value)}
                    className="w-full h-11 pl-9 pr-7 rounded-md text-sm font-medium text-[#4f5e64] bg-gray-50 border-0 focus:outline-none focus:ring-2 focus:ring-[#3c65f5] appearance-none cursor-pointer"
                  >
                    <option value="">Location</option>
                    <option>All India</option>
                    <option>Bengaluru</option>
                    <option>Mumbai</option>
                    <option>Delhi NCR</option>
                    <option>Hyderabad</option>
                    <option>Chennai</option>
                    <option>Pune</option>
                    <option>Kolkata</option>
                    <option>Remote</option>
                  </select>
                  <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#a0abb8] pointer-events-none" />
                </div>
                <div className="relative flex-[1.5]">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a0abb8] pointer-events-none" />
                  <input
                    value={searchSkill}
                    onChange={(e) => setSearchSkill(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    placeholder="Your keyword..."
                    className="w-full h-11 pl-9 pr-3 rounded-md text-sm text-[#05264e] placeholder:text-[#a0abb8] bg-gray-50 border-0 focus:outline-none focus:ring-2 focus:ring-[#3c65f5]"
                  />
                </div>
                <button
                  onClick={handleSearch}
                  className="h-11 px-6 bg-[#3c65f5] hover:bg-[#05264e] text-white text-sm font-semibold rounded-md flex items-center justify-center gap-2 transition-colors flex-shrink-0"
                >
                  <Search className="h-4 w-4" /> Search
                </button>
              </motion.div>

              {/* Popular searches — template style: gray label + underlined links */}
              <motion.p
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }}
                className="mt-5 text-xs text-[#66789c]"
              >
                Popular Searches:{' '}
                {['Designer', 'Developer', 'Data Science', 'Marketing', 'Sales', 'Engineer'].map((t) => (
                  <button
                    key={t}
                    onClick={() => { setSearchSkill(t); setTimeout(handleSearch, 80) }}
                    className="underline underline-offset-2 text-[#4f5e64] hover:text-[#3c65f5] mx-1 font-medium"
                  >
                    {t}
                  </button>
                ))}
              </motion.p>
            </div>

            {/* Right — flat office illustration (template banner-imgs) */}
            <motion.div
              initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.3, duration: 0.6 }}
              className="relative hidden md:block"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/illustrations/hero.png"
                alt="Colleagues collaborating at work"
                className="w-full h-auto mix-blend-multiply select-none"
                draggable={false}
              />
            </motion.div>
          </div>
        </div>
      </section>
'''
s, n1 = hero_re.subn(HERO.strip() + '\n', s, count=1)
print('hero replaced:', n1)

# ------------------------------------------------------- LATEST JOBS POST -----
jobs_re = re.compile(r'\{/\* ===== FEATURED JOBS.*?\*/\}\s*<section.*?</section>', re.S)
JOBS = '''
      {/* ===== LATEST JOBS POST — JobBox index-4 card grid ===== */}
      <section className="py-16 bg-white relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative">
          <div className="text-center mb-8">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#05264e]">Latest Jobs Post</h2>
            <p className="mt-2 text-sm sm:text-base text-[#66789c]">Explore the different types of available jobs to apply. Discover which job is right for you.</p>
          </div>

          {/* Category pill tabs (template: first active with blue border) */}
          <div className="flex flex-wrap justify-center gap-2.5 mb-10">
            <button
              onClick={() => setActiveCat('All')}
              className={`inline-flex items-center gap-2 border rounded-md px-4 py-2 text-xs font-semibold transition-all ${
                activeCat === 'All'
                  ? 'bg-[#eff2fb] border-[#3c65f5] text-[#05264e]'
                  : 'bg-white border-[#e0e6f7] text-[#4f5e64] hover:border-[#3c65f5] hover:text-[#3c65f5]'
              }`}
            >
              <Briefcase className="h-3.5 w-3.5" /> All
            </button>
            {jobCategoriesConfig.slice(0, 6).map((cat) => (
              <button
                key={cat.label}
                onClick={() => setActiveCat(cat.label)}
                className={`inline-flex items-center gap-2 border rounded-md px-4 py-2 text-xs font-semibold transition-all ${
                  activeCat === cat.label
                    ? 'bg-[#eff2fb] border-[#3c65f5] text-[#05264e]'
                    : 'bg-white border-[#e0e6f7] text-[#4f5e64] hover:border-[#3c65f5] hover:text-[#3c65f5]'
                }`}
              >
                <cat.icon className="h-3.5 w-3.5" /> {cat.label}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} className="animate-pulse border border-[#e0e6f7] rounded-lg overflow-hidden">
                  <CardContent className="p-0">
                    <div className="h-[190px] bg-[#eff2fb]" />
                    <div className="p-5 space-y-3">
                      <div className="h-4 bg-[#eff2fb] rounded w-3/4" />
                      <div className="h-3 bg-[#eff2fb] rounded w-1/2" />
                      <div className="h-3 bg-[#eff2fb] rounded w-2/3" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="text-center py-12 bg-[#f8faff] rounded-lg border border-[#e0e6f7]">
              <Briefcase className="h-12 w-12 mx-auto mb-3 text-[#e0e6f7]" />
              <p className="text-lg font-semibold text-[#05264e]">No jobs available yet</p>
              <p className="text-sm text-[#66789c] mt-1">Check back soon for new opportunities</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredJobs.slice(0, 6).map((job, i) => (
                <Card
                  key={job.id}
                  className="hover-up group cursor-pointer border border-[#e0e6f7] bg-white rounded-lg overflow-hidden shadow-none hover:shadow-[0_10px_20px_-5px_rgba(10,42,105,0.08)] hover:border-[#b4c0e0]"
                  onClick={() => { window.location.href = '/find-jobs' }}
                >
                  <CardContent className="p-0">
                    {/* Illustration cover with job-type badge (template card) */}
                    <div className="relative h-[190px] overflow-hidden bg-[#eff2fb]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={coverFor(job)}
                        alt=""
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <span
                        className="absolute top-3 left-3 text-[10px] font-bold text-white px-2.5 py-1 rounded uppercase tracking-wide shadow-sm"
                        style={{ backgroundColor: (job.jobType || '').toLowerCase().includes('free') ? '#198754' : '#3c65f5' }}
                      >
                        {job.jobType || 'Fulltime'}
                      </span>
                    </div>
                    <div className="p-5">
                      <h3 className="font-bold text-[15px] text-[#05264e] leading-snug mb-2.5 line-clamp-2 group-hover:text-[#3c65f5] transition-colors">
                        {job.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 mb-3">
                        <span className="inline-flex items-center gap-1 bg-[#e0e6f7] text-[#3c65f5] rounded px-2 py-1 text-[10px] font-semibold">
                          <MapPin className="h-3 w-3" /> {job.location || 'Remote'}
                        </span>
                        {(job.skills || '').split(',').filter(Boolean).slice(0, 2).map((sk: string) => (
                          <span key={sk} className="inline-flex items-center bg-[#e0e6f7] text-[#3c65f5] rounded px-2 py-1 text-[10px] font-semibold">
                            {sk.trim()}
                          </span>
                        ))}
                      </div>
                      <p className="text-xs text-[#66789c] leading-relaxed line-clamp-2 mb-3">
                        {job.description || 'Apply now and take the next step in your career.'}
                      </p>
                      <div className="flex items-center justify-between pt-3 border-t border-[#e0e6f7]">
                        <span className="font-bold text-[#3c65f5] text-sm">{formatSalary(job.salaryMin, job.salaryMax)}</span>
                        <span className="text-[11px] text-[#66789c]">{job.postedDate ? timeAgo(job.postedDate) : 'Recently'}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="text-center mt-8">
            <Link href="/find-jobs">
              <Button className="bg-[#3c65f5] hover:bg-[#05264e] text-white font-semibold px-8 h-11 rounded-md shadow-sm">
                Browse All Jobs <ArrowRight className="h-4 w-4 ml-2" />
              </Button>
            </Link>
          </div>
        </div>
      </section>
'''
s, n2 = jobs_re.subn(JOBS.strip() + '\n', s, count=1)
print('jobs section replaced:', n2)

# ------------------------------------------------------------ helpers -----
# activeCat state next to the other search states
old_state = "  const [searchExp, setSearchExp] = useState('')"
new_state = old_state + "\n  const [activeCat, setActiveCat] = useState('All')"
assert old_state in s
s = s.replace(old_state, new_state, 1)

# coverFor + filteredJobs helpers right after formatSalary definition block
marker = "const timeAgo = (dateStr: string) => {"
helpers = '''// Pick a JobBox-style illustration cover based on the job title/skills
const coverFor = (job: any) => {
  const hay = `${job.title || ''} ${job.skills || ''}`.toLowerCase()
  if (/(marketing|seo|content|brand|growth)/.test(hay)) return '/illustrations/job-4.png'
  if (/(data|ml|ai|analytic|science)/.test(hay)) return '/illustrations/job-5.png'
  if (/(mobile|flutter|android|ios|react native)/.test(hay)) return '/illustrations/job-6.png'
  if (/(design|ui|ux|graphic|front ?end|web)/.test(hay)) return '/illustrations/job-3.png'
  if (/(python|backend|node|java|full ?stack|developer|engineer)/.test(hay)) return '/illustrations/job-2.png'
  return '/illustrations/job-1.png'
}

const timeAgo = (dateStr: string) => {'''
assert marker in s
s = s.replace(marker, helpers, 1)

# filteredJobs computed inside the component — hook it to the fetch effect area:
anchor = "  const [activeCat, setActiveCat] = useState('All')"
computed = anchor + '''

  // Jobs filtered by the active category pill (keyword match like the category tiles)
  const filteredJobs = activeCat === 'All'
    ? jobs
    : jobs.filter((job: any) => {
        const cat = jobCategoriesConfig.find(c => c.label === activeCat)
        if (!cat) return true
        const hay = `${job.title || ''} ${job.skills || ''} ${job.description || ''}`.toLowerCase()
        return cat.keywords.some(k => hay.includes(k.toLowerCase()))
      })'''
s = s.replace(anchor, computed, 1)

# leftover green in category config
s = s.replace("color: 'bg-[#eff2fb] text-green-700 border-[#e0e6f7]'", "color: 'bg-[#eff2fb] text-[#3c65f5] border-[#e0e6f7]'")

open(P, 'w').write(s)
print('helpers + state patched, HomePage rebuilt')
