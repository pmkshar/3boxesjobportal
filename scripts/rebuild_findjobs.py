#!/usr/bin/env python3
"""Transform /find-jobs (JobSearchView) to the JobBox jobs-grid template layout."""
import re

# ---------------------------------------------------------- db-adapter.ts ---
P = 'src/lib/db-adapter.ts'
s = open(P).read()

old = """  search?: string
  jobType?: string"""
assert old in s, 'JobFilters interface not found'
s = s.replace(old, """  search?: string
  jobType?: string
  categories?: string[]""", 1)

old = "const { search = '', jobType, location, experienceMin, isRemote, skills, page = 1, limit = 10, corporateId, employerUserId, status = 'ACTIVE' } = filters"
assert old in s, 'getJobs destructure not found'
s = s.replace(old, "const { search = '', jobType, location, experienceMin, isRemote, skills, categories, page = 1, limit = 10, corporateId, employerUserId, status = 'ACTIVE' } = filters", 1)

old = """      if (search) {
        where.AND = [{
          OR: [
            { title: { contains: search } },
            { description: { contains: search } },
            { skills: { contains: search } },
            { location: { contains: search } },
          ],
        }]
      }"""
assert old in s, 'search where-block not found'
s = s.replace(old, """      const andBlocks: any[] = []
      if (search) {
        andBlocks.push({
          OR: [
            { title: { contains: search } },
            { description: { contains: search } },
            { skills: { contains: search } },
            { location: { contains: search } },
          ],
        })
      }
      if (categories && categories.length > 0) {
        andBlocks.push({
          OR: categories.flatMap((k) => [
            { title: { contains: k } },
            { description: { contains: k } },
            { skills: { contains: k } },
          ]),
        })
      }
      if (andBlocks.length > 0) where.AND = andBlocks""", 1)
open(P, 'w').write(s)
print('db-adapter patched')

# --------------------------------------------------------------- route.ts ---
P = 'src/app/api/jobs/route.ts'
s = open(P).read()
old = """      skills: searchParams.get('skills') || '',
      corporateId: searchParams.get('corporateId')?.trim() || undefined,"""
assert old in s, 'route getJobs params not found'
s = s.replace(old, """      skills: searchParams.get('skills') || '',
      categories: (searchParams.get('category') || '').split(',').map((c) => c.trim()).filter(Boolean),
      corporateId: searchParams.get('corporateId')?.trim() || undefined,""", 1)
open(P, 'w').write(s)
print('route patched')

# -------------------------------------------------------- JobSearchView.tsx ---
P = 'src/components/portal/JobSearchView.tsx'
s = open(P).read()

# --- module-level industry options + salary helper (after categoryOptions block)
marker = "const jobLevelOptions = ["
assert marker in s
helpers = '''// Industry groups — the API matches these keywords against title/description/skills
const industryOptions = [
  { label: 'IT & Software', keywords: ['React', 'Node', 'Python', 'TypeScript', 'AWS', 'Docker', 'Software', 'Developer'] },
  { label: 'Banking & Finance', keywords: ['CA', 'CFA', 'Accounting', 'Banking', 'Investment', 'Finance'] },
  { label: 'Healthcare', keywords: ['Doctor', 'Nurse', 'Pharma', 'Medical', 'Clinical', 'Healthcare'] },
  { label: 'Marketing', keywords: ['SEO', 'Content', 'Social Media', 'Brand', 'Growth', 'Marketing'] },
  { label: 'Education', keywords: ['Teacher', 'Professor', 'Trainer', 'Curriculum', 'Education'] },
  { label: 'Sales', keywords: ['B2B', 'B2C', 'Enterprise', 'SaaS', 'Revenue', 'Sales'] },
  { label: 'Engineering', keywords: ['Civil', 'Mechanical', 'Electrical', 'Project Mgmt', 'Engineering'] },
  { label: 'Data Science', keywords: ['ML', 'AI', 'Analytics', 'Python', 'Statistics', 'Data Science'] },
]

// Split salary into big text + small suffix (JobBox card style)
const salaryParts = (job: any) => {
  const fmt = (n: number) => n >= 100000 ? `${(n / 100000).toFixed(0)}L` : `${(n / 1000).toFixed(0)}K`
  if (job.salaryMin && job.salaryMax) return { big: `₹${fmt(job.salaryMin)} - ₹${fmt(job.salaryMax)}`, suffix: '/month' }
  if (job.salaryMin) return { big: `₹${fmt(job.salaryMin)}+`, suffix: '/month' }
  if (job.salaryMax) return { big: `Up to ₹${fmt(job.salaryMax)}`, suffix: '/month' }
  return { big: 'Not disclosed', suffix: '' }
}

const jobLevelOptions = ['''
s = s.replace(marker, helpers, 1)

# --- states: add pageSize + industryCounts next to the existing ones
old = "  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')"
assert old in s
s = s.replace(old, old + "\n  const [pageSize, setPageSize] = useState(12)\n  const [industryCounts, setIndustryCounts] = useState<Record<string, number>>({})", 1)

# --- loadJobs: overrides + category + pageSize
old = """  useEffect(() => { loadJobs() }, [page, jobType])

  const loadJobs = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        search, page: String(page), limit: '9',
        ...(jobType && jobType !== 'all' && { jobType }),
        ...(isRemote && { isRemote: 'true' }),
        ...(location && { location }),
        ...(experience && { experienceMin: experience }),
      })
      const res = await fetch(`/api/jobs?${params}`)
      if (res.ok) {
        const data = await res.json()
        setJobs(data.jobs || [])
        setTotalPages(data.totalPages || 1)
        setTotalJobs(data.total || (data.jobs || []).length)
      }
    } catch {} finally { setLoading(false) }
  }"""
assert old in s, 'loadJobs block not found'
new = """  useEffect(() => { loadJobs() }, [page, jobType, category, pageSize])

  // Read ?search= from the URL once (homepage category tiles link here with a keyword)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('search')
    if (q) setSearch(q)
  }, [])

  // Real per-industry counts (one light count query per industry)
  useEffect(() => {
    ;(async () => {
      const results: Record<string, number> = {}
      await Promise.all(industryOptions.map(async (ind) => {
        try {
          const res = await fetch(`/api/jobs?category=${encodeURIComponent(ind.keywords.join(','))}&limit=1`)
          if (res.ok) { const d = await res.json(); results[ind.label] = d.total || 0 }
        } catch {}
      }))
      setIndustryCounts(results)
    })()
  }, [])

  const loadJobs = async (overrides: { search?: string; location?: string; page?: number } = {}) => {
    setLoading(true)
    try {
      const effSearch = overrides.search ?? search
      const effLocation = overrides.location ?? location
      const effPage = overrides.page ?? page
      const params = new URLSearchParams({
        search: effSearch, page: String(effPage), limit: String(pageSize),
        ...(jobType && jobType !== 'all' && { jobType }),
        ...(isRemote && { isRemote: 'true' }),
        ...(effLocation && { location: effLocation }),
        ...(experience && { experienceMin: experience }),
        ...(category && { category: (industryOptions.find(i => i.label === category)?.keywords || [category]).join(',') }),
      })
      const res = await fetch(`/api/jobs?${params}`)
      if (res.ok) {
        const data = await res.json()
        setJobs(data.jobs || [])
        setTotalPages(data.totalPages || 1)
        setTotalJobs(data.total || (data.jobs || []).length)
      }
    } catch {} finally { setLoading(false) }
  }"""
s = s.replace(old, new, 1)

# --- clearFilters / hasActiveFilters: drop dead salaryRange/jobLevel filters
old = """  const clearFilters = () => {
    setSearch(''); setLocation(''); setJobType(''); setExperience(''); setIsRemote(false)
    setCategory(''); setSalaryRange(''); setJobLevel(''); setSearchTags([]); setPage(1); loadJobs()
  }

  const hasActiveFilters = search || location || (jobType && jobType !== 'all') || experience || isRemote || category || salaryRange || jobLevel || searchTags.length > 0"""
assert old in s, 'clearFilters not found'
new = """  const clearFilters = () => {
    setSearch(''); setLocation(''); setJobType(''); setExperience(''); setIsRemote(false)
    setCategory(''); setSearchTags([]); setPage(1)
  }

  const hasActiveFilters = search || location || (jobType && jobType !== 'all') || experience || isRemote || category || searchTags.length > 0"""
s = s.replace(old, new, 1)

# --- remove dead salaryRange / jobLevel state declarations
s = s.replace("  const [salaryRange, setSalaryRange] = useState('')\n", '', 1)
s = s.replace("  const [jobLevel, setJobLevel] = useState('')\n", '', 1)

# --- client-side sort helper (before the main return)
marker = "  // ========== MAIN JOB GRID VIEW (JobHub-style) =========="
assert marker in s
s = s.replace(marker, """  // Client-side sort (server already returns newest first)
  const sortedJobs = [...jobs].sort((a: any, b: any) => {
    if (sortBy === 'oldest') return new Date(a.postedDate || 0).getTime() - new Date(b.postedDate || 0).getTime()
    if (sortBy === 'salary-high') return (b.salaryMax || b.salaryMin || 0) - (a.salaryMax || a.salaryMin || 0)
    if (sortBy === 'salary-low') return (a.salaryMin || a.salaryMax || 0) - (b.salaryMin || b.salaryMax || 0)
    return 0
  })

  const applyToJob = (job: any, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!user) { toast.error('Please login to apply'); window.location.href = '/login'; return }
    handleApply(job.id)
  }

  // ========== MAIN JOB GRID VIEW (JobBox jobs-grid) ==========""", 1)

# ============================================================ 1) HERO =====
hero_re = re.compile(r'\{/\* ===== TOP BANNER.*?\{/\* ===== MAIN CONTENT AREA ===== \*/\}', re.S)
HERO = '''
      {/* ===== HERO BANNER (JobBox jobs-grid) ===== */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="relative bg-[#eff2fb] rounded-2xl overflow-hidden">
          {/* side illustrations (template banner-imgs) */}
          <div className="absolute inset-y-0 left-0 w-36 sm:w-52 lg:w-60 hidden sm:flex items-end pointer-events-none select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/hero-left.png" alt="" className="w-full mix-blend-multiply" draggable={false} />
          </div>
          <div className="absolute inset-y-0 right-0 w-36 sm:w-52 lg:w-60 hidden sm:flex items-end pointer-events-none select-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/illustrations/hero-right.png" alt="" className="w-full mix-blend-multiply" draggable={false} />
          </div>

          <div className="relative max-w-3xl mx-auto px-4 py-10 sm:py-14 text-center">
            <h1 className="text-2xl sm:text-[34px] font-bold text-[#05264e]">
              <span className="text-[#3c65f5]">{loading ? '…' : totalJobs} Jobs</span> Available Now
            </h1>
            <p className="text-sm sm:text-base text-[#66789c] mt-2 max-w-xl mx-auto">
              Browse live openings from verified employers — filter by industry, location and
              keyword to find the role that fits you.
            </p>

            {/* Search bar — template form-find: Industry / Location / keyword / Search */}
            <div className="mt-8 bg-white rounded-xl border border-[#e0e6f7] shadow-[0_12px_30px_-12px_rgba(10,42,105,0.18)] p-3 flex flex-col sm:flex-row items-stretch gap-2 text-left">
              <Select
                value={category || 'all'}
                onValueChange={(v) => setCategory(v === 'all' ? '' : v)}
              >
                <SelectTrigger className="w-full sm:w-[150px] h-11 bg-gray-50 border-0 rounded-md text-sm font-medium text-[#4f5e64] focus:ring-2 focus:ring-[#3c65f5] shadow-none">
                  <Briefcase className="h-4 w-4 mr-1.5 text-[#a0abb8]" />
                  <SelectValue placeholder="Industry" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Industries</SelectItem>
                  {industryOptions.map(ind => <SelectItem key={ind.label} value={ind.label}>{ind.label}</SelectItem>)}
                </SelectContent>
              </Select>

              <Select
                value={location || 'all'}
                onValueChange={(v) => { setLocation(v === 'all' ? '' : v); setPage(1); loadJobs({ location: v === 'all' ? '' : v, page: 1 }) }}
              >
                <SelectTrigger className="w-full sm:w-[150px] h-11 bg-gray-50 border-0 rounded-md text-sm font-medium text-[#4f5e64] focus:ring-2 focus:ring-[#3c65f5] shadow-none">
                  <MapPin className="h-4 w-4 mr-1.5 text-[#a0abb8]" />
                  <SelectValue placeholder="Location" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Locations</SelectItem>
                  <SelectItem value="Bangalore">Bangalore</SelectItem>
                  <SelectItem value="Mumbai">Mumbai</SelectItem>
                  <SelectItem value="Delhi">Delhi NCR</SelectItem>
                  <SelectItem value="Hyderabad">Hyderabad</SelectItem>
                  <SelectItem value="Chennai">Chennai</SelectItem>
                  <SelectItem value="Pune">Pune</SelectItem>
                  <SelectItem value="Remote">Remote</SelectItem>
                </SelectContent>
              </Select>

              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a0abb8] pointer-events-none" />
                <Input
                  placeholder="Your keyword..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-10 h-11 bg-gray-50 border-0 rounded-md text-sm text-[#05264e] placeholder:text-[#a0abb8] focus:bg-white focus:ring-2 focus:ring-[#3c65f5]"
                  onKeyDown={(e) => e.key === 'Enter' && loadJobs({ page: 1 })}
                />
              </div>

              <button
                onClick={() => loadJobs({ page: 1 })}
                className="h-11 px-7 bg-[#3c65f5] hover:bg-[#05264e] text-white text-sm font-semibold rounded-md flex items-center justify-center gap-2 transition-colors flex-shrink-0"
              >
                <Search className="h-4 w-4" /> Search
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ===== MAIN CONTENT AREA ===== */}'''
s, n1 = hero_re.subn(HERO.strip() + '\n', s, count=1)
print('hero replaced:', n1)

# ======================================================== 2) SIDEBAR =====
side_re = re.compile(r'\{/\* ===== LEFT SIDEBAR.*?\{/\* ===== RIGHT MAIN CONTENT ===== \*/\}', re.S)
SIDEBAR = '''
          {/* ===== LEFT SIDEBAR (Advance Filter — JobBox jobs-grid) ===== */}
          <aside className="w-full lg:w-[280px] flex-shrink-0 order-2 lg:order-1">
            {/* Mobile filter toggle */}
            <button
              onClick={() => setShowMobileFilter(!showMobileFilter)}
              className="lg:hidden w-full flex items-center justify-between bg-white rounded-lg p-4 border border-[#e0e6f7] mb-4"
            >
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#05264e]" />
                <span className="font-medium text-sm text-[#05264e]">Advance Filter</span>
              </div>
              <ChevronDown className={`h-4 w-4 text-[#66789c] transition-transform ${showMobileFilter ? 'rotate-180' : ''}`} />
            </button>

            <div className={`${showMobileFilter ? 'block' : 'hidden'} lg:block lg:sticky lg:top-24`}>

              {/* Header + Reset (template block-filter) */}
              <div className="flex items-center justify-between pb-3 border-b border-[#e0e6f7]">
                <h3 className="text-lg font-bold text-[#05264e]">Advance Filter</h3>
                <button onClick={clearFilters} className="text-sm text-[#66789c] hover:text-[#3c65f5] transition-colors">
                  Reset
                </button>
              </div>

              {/* Location */}
              <div className="pt-5">
                <div className="relative">
                  <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a0abb8] pointer-events-none" />
                  <Input
                    placeholder="City, state, or country"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="pl-10 h-11 bg-white border-[#e0e6f7] text-sm rounded-md text-[#05264e] placeholder:text-[#a0abb8] focus:border-[#3c65f5] focus:ring-2 focus:ring-[#3c65f5]"
                    onKeyDown={(e) => e.key === 'Enter' && loadJobs({ page: 1 })}
                  />
                </div>
              </div>

              {/* Industry checkboxes with real counts */}
              <div className="pt-7">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Industry</h4>
                <div className="space-y-3">
                  <label className="flex items-center justify-between cursor-pointer group">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={!category}
                        onChange={() => setCategory('')}
                        className="w-4 h-4 rounded accent-[#3c65f5] cursor-pointer"
                      />
                      <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors">All</span>
                    </div>
                    <Badge className="text-[10px] bg-[#eff2fb] text-[#3c65f5] border-0 rounded-full px-2 py-0.5 font-semibold">{loading ? '…' : totalJobs}</Badge>
                  </label>
                  {industryOptions.map((ind) => (
                    <label key={ind.label} className="flex items-center justify-between cursor-pointer group">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={category === ind.label}
                          onChange={() => setCategory(category === ind.label ? '' : ind.label)}
                          className="w-4 h-4 rounded accent-[#3c65f5] cursor-pointer"
                        />
                        <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors truncate">{ind.label}</span>
                      </div>
                      <Badge className="text-[10px] bg-[#eff2fb] text-[#3c65f5] border-0 rounded-full px-2 py-0.5 font-semibold flex-shrink-0">
                        {industryCounts[ind.label] ?? '…'}
                      </Badge>
                    </label>
                  ))}
                </div>
              </div>

              {/* Job Type */}
              <div className="pt-7">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Job Type</h4>
                <div className="space-y-3">
                  {[
                    { value: 'all', label: 'All Types' },
                    { value: 'full-time', label: 'Full Time' },
                    { value: 'part-time', label: 'Part Time' },
                    { value: 'contract', label: 'Contract' },
                    { value: 'remote', label: 'Remote' },
                  ].map((type) => (
                    <label key={type.value} className="flex items-center gap-2.5 cursor-pointer group">
                      <input
                        type="radio"
                        name="jobType"
                        checked={jobType === type.value || (!jobType && type.value === 'all')}
                        onChange={() => setJobType(type.value)}
                        className="w-4 h-4 accent-[#3c65f5] cursor-pointer"
                      />
                      <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors">{type.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Experience */}
              <div className="pt-7">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Experience</h4>
                <div className="space-y-3">
                  {[
                    { value: '', label: 'All Experience' },
                    { value: '0', label: 'Fresher' },
                    { value: '1', label: '1+ Years' },
                    { value: '3', label: '3+ Years' },
                    { value: '5', label: '5+ Years' },
                    { value: '10', label: '10+ Years' },
                  ].map((exp) => (
                    <label key={exp.value} className="flex items-center gap-2.5 cursor-pointer group">
                      <input
                        type="radio"
                        name="experience"
                        checked={experience === exp.value}
                        onChange={() => setExperience(exp.value)}
                        className="w-4 h-4 accent-[#3c65f5] cursor-pointer"
                      />
                      <span className="text-sm text-[#4f5e64] group-hover:text-[#05264e] transition-colors">{exp.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Popular Tags */}
              <div className="pt-7 pb-2">
                <h4 className="text-lg font-bold text-[#05264e] mb-4">Popular Tags</h4>
                <div className="flex flex-wrap gap-2">
                  {['React', 'Node.js', 'Python', 'AWS', 'Java', 'SQL', 'TypeScript', 'Docker', 'ML', 'Data Science', 'DevOps'].map(tag => (
                    <Badge key={tag} onClick={() => { addSearchTag(tag); }}
                      className="text-xs bg-white text-[#4f5e64] border border-[#e0e6f7] hover:bg-[#eff2fb] hover:text-[#3c65f5] hover:border-[#3c65f5]/40 rounded-md px-2.5 py-1 cursor-pointer transition-all font-normal">
                      {tag}
                    </Badge>
                  ))}
                </div>
              </div>

            </div>
          </aside>

          {/* ===== RIGHT MAIN CONTENT ===== */}'''
s, n2 = side_re.subn(SIDEBAR.strip() + '\n', s, count=1)
print('sidebar replaced:', n2)

# ================================================= 3) MAIN CONTENT =====
main_re = re.compile(r'\{/\* ===== RIGHT MAIN CONTENT ===== \*/\}.*?\n    </div>\n  \)\n\}', re.S)
MAIN = '''
          <div className="flex-1 min-w-0 order-1 lg:order-2">

            {/* Results Header Bar — template: count left, Show + Sort + view toggles right */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-6 pb-4 border-b border-[#e0e6f7]">
              <span className="text-sm text-[#66789c]">
                {loading ? 'Searching…' : (
                  <>Showing {Math.max(jobs.length, 0) === 0 ? 0 : (page - 1) * pageSize + 1}–{(page - 1) * pageSize + jobs.length} of <strong className="text-[#05264e]">{totalJobs}</strong> jobs</>
                )}
              </span>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#66789c]">Show:</span>
                  <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                    <SelectTrigger className="w-[74px] h-9 text-xs bg-white border-[#e0e6f7] rounded-md shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="12">12</SelectItem>
                      <SelectItem value="24">24</SelectItem>
                      <SelectItem value="36">36</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[#66789c]">Sort by:</span>
                  <Select value={sortBy} onValueChange={setSortBy}>
                    <SelectTrigger className="w-[132px] h-9 text-xs bg-white border-[#e0e6f7] rounded-md shadow-none">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="newest">Newest Post</SelectItem>
                      <SelectItem value="oldest">Oldest Post</SelectItem>
                      <SelectItem value="salary-high">Highest Salary</SelectItem>
                      <SelectItem value="salary-low">Lowest Salary</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {/* View Toggle — template square icon buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setViewMode('list')}
                    aria-label="List view"
                    className={`p-2 rounded-md transition-colors ${viewMode === 'list' ? 'bg-[#3c65f5] text-white' : 'bg-white border border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5]'}`}
                  >
                    <List className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setViewMode('grid')}
                    aria-label="Grid view"
                    className={`p-2 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-[#3c65f5] text-white' : 'bg-white border border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5]'}`}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* ===== JOB CARDS ===== */}
            {loading ? (
              <div className={viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6' : 'space-y-4'}>
                {Array.from({ length: 6 }).map((_, i) => (
                  <Card key={i} className="animate-pulse border border-[#e0e6f7] rounded-lg bg-white">
                    <CardContent className="p-5">
                      <div className="flex items-center gap-3 mb-4">
                        <div className="w-14 h-14 bg-[#eff2fb] rounded-xl" />
                        <div className="space-y-2 flex-1">
                          <div className="h-3.5 bg-[#eff2fb] rounded w-2/3" />
                          <div className="h-3 bg-[#eff2fb] rounded w-1/2" />
                        </div>
                      </div>
                      <div className="h-4 bg-[#eff2fb] rounded w-3/4 mb-3" />
                      <div className="h-3 bg-[#eff2fb] rounded w-full mb-2" />
                      <div className="h-3 bg-[#eff2fb] rounded w-2/3 mb-4" />
                      <div className="flex justify-between items-center">
                        <div className="h-5 bg-[#eff2fb] rounded w-24" />
                        <div className="h-9 bg-[#eff2fb] rounded-md w-24" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : sortedJobs.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-lg border border-[#e0e6f7]">
                <Briefcase className="h-16 w-16 mx-auto mb-4 text-[#e0e6f7]" />
                <p className="text-xl font-semibold text-[#05264e]">No jobs found</p>
                <p className="text-sm text-[#66789c] mt-1">Try adjusting your search criteria</p>
                <Button variant="outline" className="mt-4 border-[#3c65f5] text-[#3c65f5] hover:bg-[#eff2fb] rounded-md" onClick={clearFilters}>
                  Reset filters
                </Button>
              </div>
            ) : viewMode === 'grid' ? (
              /* ===== GRID VIEW — JobBox card ===== */
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {sortedJobs.map((job: any, i: number) => {
                  const sal = salaryParts(job)
                  return (
                    <Card key={job.id}
                      className="group cursor-pointer bg-white border border-[#e0e6f7] rounded-lg shadow-none hover:shadow-[0_12px_24px_-8px_rgba(10,42,105,0.14)] hover:-translate-y-0.5 transition-all overflow-hidden"
                      onClick={() => setSelectedJob(job)}>
                      <CardContent className="p-5">
                        {/* Company header */}
                        <div className="flex items-start justify-between gap-2 mb-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={`w-14 h-14 rounded-xl ${getCompanyColor(job.corporate?.companyName)} flex items-center justify-center text-white text-xl font-bold flex-shrink-0`}>
                              {getCompanyInitial(job.corporate?.companyName)}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-[#05264e] text-[15px] truncate">{job.corporate?.companyName || 'Company'}</h4>
                              <p className="flex items-center gap-1 text-xs text-[#66789c] mt-0.5">
                                <MapPin className="h-3.5 w-3.5 flex-shrink-0" /> <span className="truncate">{job.location || 'Remote'}</span>
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-shrink-0">
                            {i < 3 && <Zap className="h-4 w-4 text-[#00c9a7] fill-[#00c9a7]" aria-hidden />}
                            <button
                              onClick={(e) => toggleSave(job.id, e)}
                              aria-label="Save job"
                              className="p-1 rounded-md hover:bg-[#eff2fb] transition-colors"
                            >
                              <Bookmark className={`h-4 w-4 ${savedJobs.has(job.id) ? 'fill-[#3c65f5] text-[#3c65f5]' : 'text-[#a0abb8]'}`} />
                            </button>
                          </div>
                        </div>

                        {/* Title */}
                        <h3 className="font-bold text-[#05264e] text-lg leading-snug mb-3 group-hover:text-[#3c65f5] transition-colors line-clamp-2">
                          {job.title}
                        </h3>

                        {/* Type chip + posted time */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#66789c] mb-3">
                          <span className="inline-flex items-center gap-1.5 border border-[#e0e6f7] rounded-md px-2.5 py-1 font-medium capitalize">
                            <Briefcase className="h-3.5 w-3.5" /> {(job.jobType || 'Full time').replace('-', ' ')}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" /> {job.postedDate ? timeAgo(job.postedDate) : 'Recently'}
                          </span>
                        </div>

                        {/* Description */}
                        <p className="text-sm text-[#66789c] leading-relaxed line-clamp-3 mb-4">
                          {job.description || 'Apply now and take the next step in your career.'}
                        </p>

                        {/* Skills */}
                        {(job.skills || '').split(',').filter(Boolean).length > 0 && (
                          <div className="flex flex-wrap gap-2 mb-4">
                            {(job.skills || '').split(',').filter(Boolean).slice(0, 3).map((sk: string) => (
                              <span key={sk} className="text-xs text-[#4f5e64] border border-[#e0e6f7] bg-white rounded-md px-3 py-1.5">
                                {sk.trim()}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Salary + Apply */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xl font-bold text-[#3c65f5] whitespace-nowrap">
                            {sal.big}{sal.suffix && <span className="text-xs text-[#66789c] font-medium"> {sal.suffix}</span>}
                          </span>
                          <button
                            onClick={(e) => applyToJob(job, e)}
                            className="bg-[#3c65f5]/10 text-[#3c65f5] hover:bg-[#3c65f5] hover:text-white text-sm font-semibold rounded-md px-5 py-2.5 transition-colors flex-shrink-0"
                          >
                            Apply Now
                          </button>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            ) : (
              /* ===== LIST VIEW — JobBox horizontal card ===== */
              <div className="space-y-4">
                {sortedJobs.map((job: any, i: number) => {
                  const sal = salaryParts(job)
                  return (
                    <Card key={job.id}
                      className="group cursor-pointer bg-white border border-[#e0e6f7] rounded-lg shadow-none hover:shadow-[0_12px_24px_-8px_rgba(10,42,105,0.14)] transition-all overflow-hidden"
                      onClick={() => setSelectedJob(job)}>
                      <CardContent className="p-5">
                        <div className="flex flex-col sm:flex-row gap-4">
                          {/* Company block */}
                          <div className="flex sm:flex-col items-center sm:items-start gap-3 sm:w-[150px] flex-shrink-0">
                            <div className={`w-14 h-14 rounded-xl ${getCompanyColor(job.corporate?.companyName)} flex items-center justify-center text-white text-xl font-bold flex-shrink-0`}>
                              {getCompanyInitial(job.corporate?.companyName)}
                            </div>
                            <div className="sm:min-w-0 min-w-0">
                              <h4 className="font-bold text-[#05264e] text-[15px] truncate">{job.corporate?.companyName || 'Company'}</h4>
                              <p className="flex items-center gap-1 text-xs text-[#66789c] mt-0.5">
                                <MapPin className="h-3.5 w-3.5 flex-shrink-0" /> <span className="truncate">{job.location || 'Remote'}</span>
                              </p>
                            </div>
                          </div>

                          {/* Body */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-bold text-[#05264e] text-lg group-hover:text-[#3c65f5] transition-colors truncate">{job.title}</h3>
                              <div className="flex items-center gap-1 flex-shrink-0">
                                {i < 3 && <Zap className="h-4 w-4 text-[#00c9a7] fill-[#00c9a7]" aria-hidden />}
                                <button onClick={(e) => toggleSave(job.id, e)} aria-label="Save job" className="p-1 rounded-md hover:bg-[#eff2fb] transition-colors">
                                  <Bookmark className={`h-4 w-4 ${savedJobs.has(job.id) ? 'fill-[#3c65f5] text-[#3c65f5]' : 'text-[#a0abb8]'}`} />
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#66789c] mt-1.5">
                              <span className="inline-flex items-center gap-1.5 border border-[#e0e6f7] rounded-md px-2.5 py-1 font-medium capitalize">
                                <Briefcase className="h-3.5 w-3.5" /> {(job.jobType || 'Full time').replace('-', ' ')}
                              </span>
                              <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> {job.postedDate ? timeAgo(job.postedDate) : 'Recently'}</span>
                            </div>
                            <p className="text-sm text-[#66789c] leading-relaxed line-clamp-2 mt-2.5">
                              {job.description || 'Apply now and take the next step in your career.'}
                            </p>
                            {(job.skills || '').split(',').filter(Boolean).length > 0 && (
                              <div className="flex flex-wrap gap-2 mt-2.5">
                                {(job.skills || '').split(',').filter(Boolean).slice(0, 4).map((sk: string) => (
                                  <span key={sk} className="text-xs text-[#4f5e64] border border-[#e0e6f7] bg-white rounded-md px-3 py-1.5">{sk.trim()}</span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Salary + Apply */}
                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-3 flex-shrink-0 sm:w-[150px]">
                            <span className="text-xl font-bold text-[#3c65f5] whitespace-nowrap">
                              {sal.big}{sal.suffix && <span className="text-xs text-[#66789c] font-medium"> {sal.suffix}</span>}
                            </span>
                            <button
                              onClick={(e) => applyToJob(job, e)}
                              className="bg-[#3c65f5]/10 text-[#3c65f5] hover:bg-[#3c65f5] hover:text-white text-sm font-semibold rounded-md px-5 py-2.5 transition-colors flex-shrink-0"
                            >
                              Apply Now
                            </button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}

            {/* ===== PAGINATION ===== */}
            {totalPages > 1 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-8 pb-2">
                <p className="text-sm text-[#66789c]">
                  Page <strong className="text-[#05264e]">{page}</strong> of <strong className="text-[#05264e]">{totalPages}</strong>
                </p>
                <div className="flex items-center gap-1.5">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}
                    className="border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5] h-9 w-9 p-0 rounded-md">
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {Array.from({ length: Math.min(totalPages, 5) }).map((_, i) => {
                    const pageNum = i + 1
                    return (
                      <Button key={pageNum} variant="outline" size="sm"
                        className={`w-9 h-9 rounded-md border ${page === pageNum ? 'bg-[#3c65f5] hover:bg-[#05264e] text-white border-[#3c65f5]' : 'bg-white border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5]'}`}
                        onClick={() => setPage(pageNum)}>
                        {pageNum}
                      </Button>
                    )
                  })}
                  <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}
                    className="border-[#e0e6f7] text-[#66789c] hover:text-[#3c65f5] h-9 w-9 p-0 rounded-md">
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}'''
s, n3 = main_re.subn(MAIN, s, count=1)
print('main content replaced:', n3)

open(P, 'w').write(s)
print('JobSearchView rebuilt')
