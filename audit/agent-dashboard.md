# Dummy-data audit: AIAgentDashboard.tsx ("AI Agents" section)

- Date: 2026-11-28
- File audited: `/home/z/my-project/src/components/portal/AIAgentDashboard.tsx` (3,512 lines; read in full, every line, with the Read tool in eight chunks)
- Rendered from: `src/components/portal/AdminDashboard.tsx:2025` (`case 'ai-agents': return <AIAgentDashboard />`)
- Routes compared (all 11 `route.ts` files found by `find src/app/api/agents -name route.ts`, each read in full):
  `agents/route.ts`, `agents/dashboard/route.ts`, `agents/[id]/route.ts`, `agents/[id]/run/route.ts`, `agents/[id]/tasks/route.ts`, `agents/[id]/emails/route.ts`, `agents/[id]/stats/route.ts`, `agents/[id]/approve/route.ts`, `agents/templates/route.ts`, `agents/uploaded-candidates/route.ts`, `agents/upload-resumes/route.ts`
- Also read to check the match: `src/lib/agents.ts`, `src/lib/ai/agent-runner.ts`, `src/lib/auth-helpers.ts`, `src/lib/api-client.ts`, the `AIAgent`, `AIAgentTask`, `AIAgentEmail`, `AIEmailTemplate`, `AIAgentDailyStat` and `AICompanyScrape` models in `prisma/schema.prisma`
- Working-tree state: the component is unmodified against HEAD (last change: commit `78e1753`, the earlier cleanup pass). Most route files carry uncommitted rewrites.
- Method: read-only. No file other than this report was created or changed. Nothing was executed in a browser; statements about run-time behaviour are derived from the code. No credentials are included.

Line format used below:
`<path relative to src>:<startLine>-<endLine> | <identifier / JSX block> | <kind> | rendered at: <lines / section> | replacement: <API+field or "empty state" or "delete"> | risk: <what breaks if removed>`

## 1. Findings (46)

Count by kind: stale-api-call 10, dead-code 17, placeholder 9, marketing-claim 5, fake-records 2, borderline-options 2, local-only-save 1, kpi-literal 0, state-default 0, error-fallback 0, simulated 0.

No `kpi-literal`, `state-default`, `error-fallback` or `simulated` finding exists: there is no hard-coded number, no array literal in `useState`, no `catch` that sets fake state and no fake progress, delay or random value (grep evidence in section 5).

### 1.1 Calls to routes that were deleted

```text
components/portal/AIAgentDashboard.tsx:464-474 | fetchScrapedCompanies - fetch('/api/agents/scrapes') | stale-api-call | rendered at: 520 (tab effect) feeds 2604-2787 Scraper tab list and 2606-2644 summary cards | replacement: delete (no Prisma route serves AICompanyScrape; the table holds the seeded rows, 10 in the production snapshot) | risk: none - the route is gone, the 404 is swallowed by "if (res.ok)", the list stays empty
components/portal/AIAgentDashboard.tsx:697-728 | handleScrapeCompany - fetch('/api/agents/scrape', { method: 'POST' }) | stale-api-call | rendered at: 2580 (Enter key) and 2583 (Scrape button) | replacement: delete | risk: none - the button already always ends in alert('Failed to scrape company'); no scrape code remains under src/app/api or src/lib (only DDL in fix-schema, zero constants in the two stats routes and the legacy memory-store.ts)
components/portal/AIAgentDashboard.tsx:3075-3082 | inline onClick - fetch('/api/agents/seed', { method: 'POST' }) of the "Seed Default Agents" button (3070-3087) | stale-api-call | rendered at: 3063-3089 Data Entry tab warning card | replacement: delete the card, or create the agent through POST /api/agents { name, type: 'ADMIN_DATA_ENTRY' } | risk: none - 404 without error handling, the click does nothing; the card copy still tells the admin to "seed default agents"
components/portal/AIAgentDashboard.tsx:733 | alert('Data Entry Agent not found. Please seed agents first.') | stale-api-call | rendered at: 730-735 guard in handleUploadResumes | replacement: "Create a Data Entry agent first (New Agent > Data Entry)" | risk: none - refers to the deleted seed flow
components/portal/AIAgentDashboard.tsx:507-508 | comment "admins must explicitly click \"Initialize Agents\" button" | dead-code | rendered at: n/a (comment in mount effect 503-512) | replacement: delete | risk: none - no such button exists; the only seed control (3070-3087) calls a deleted route
```

### 1.2 Response fields the rewritten routes no longer return, or never fill

```text
components/portal/AIAgentDashboard.tsx:1150-1165 | dailyVolumeData - reads (agent as any).dailyStats | stale-api-call | rendered at: 1386-1407 "Daily Email Volume / Last 7 days" bar chart (title 1390-1391) | replacement: GET /api/agents/{id}/stats dailyStats[].emailsSent for the last 7 days, or a dailyStats array per agent from GET /api/agents/dashboard | risk: the dashboard route returns todayStats (one row), never dailyStats, so 6 of the 7 bars are always 0 and only today's agent.dailySent is drawn; the "Last 7 days" title is untrue
components/portal/AIAgentDashboard.tsx:290-297 | AgentStats.last30DayRates.conversionRate | stale-api-call | rendered at: 2218-2225 Analytics "Conversion Rate" card | replacement: delete the card, or derive it from GET /api/agents/{id}/stats overallSummary.totalConversions / overallSummary.totalResponses | risk: the stats route dropped this key; formatPercent(undefined) prints "NaN%" on screen today
components/portal/AIAgentDashboard.tsx:1048-1123 | renderAnalyticsBarChart reply-rate series (stat.replyRate at 1072, 1076-1090, 1111) | stale-api-call | rendered at: 2249 Analytics "Daily Performance" chart; description 2234; legend 2241-2244 | replacement: compute per day from the stat row (emailsReplied / emailsOpened) or delete the series and its legend | risk: no Prisma code writes AIAgentDailyStat.replyRate (only the legacy memory-store did, with Math.random), so the amber dots and the "Reply:" tooltip value are always 0 or absent
components/portal/AIAgentDashboard.tsx:3037-3053 | Uploaded-candidates "Login" cell (c.tempPassword + copy button) | stale-api-call | rendered at: 2989-3060 Data Entry tab table; column head 3007 | replacement: delete the column, or show welcomeEmail from GET /api/agents/uploaded-candidates | risk: none - the route deliberately never returns tempPassword, the column always shows "—"
components/portal/AIAgentDashboard.tsx:3034 | c.status || 'processed' | dead-code | rendered at: 3029-3035 status badge | replacement: c.status | risk: none - the route always sends a status
components/portal/AIAgentDashboard.tsx:121 | Agent.todayStats (declared, never read) | dead-code | rendered at: n/a | replacement: delete, or use it for today's bar in 1150-1165 | risk: none
```

### 1.3 Fake sample values and placeholder content

```text
components/portal/AIAgentDashboard.tsx:3385-3401 | Template "Live Preview" substitution: 'TechCorp Solutions', 'John', '3 Boxes Team', '3 Boxes', 'https://3boxes.com' (3393-3397) | placeholder | rendered at: 3386-3400 Create Template dialog preview | replacement: real values from the public settings (portalName) and NEXT_PUBLIC_APP_URL, or neutral tokens such as [Company] and [Recipient] | risk: cosmetic only, but 3boxes.com is the wrong domain (real site 3boxesjobs.com), the company and person are fictional, and {{portalName}} / {{senderName}} are not server variables
components/portal/AIAgentDashboard.tsx:2577 | placeholder="https://example.com" | placeholder | rendered at: 2575-2581 Scraper tab URL input | replacement: delete together with the Scraper tab (2559-2799) | risk: none
components/portal/AIAgentDashboard.tsx:3449 | placeholder="recipient@example.com" | placeholder | rendered at: 3446-3454 Compose Email dialog "To Email" | replacement: "name@company.com" | risk: none
components/portal/AIAgentDashboard.tsx:3458 | placeholder="John Doe" | placeholder | rendered at: 3455-3463 Compose Email dialog "To Name" | replacement: "Recipient name" | risk: none
components/portal/AIAgentDashboard.tsx:3355 | placeholder="e.g., Partnership Opportunity with {{portalName}}" | placeholder | rendered at: 3353-3359 Create Template dialog "Subject Line" | replacement: use a supported variable such as {{companyName}} | risk: the agent runner does not supply {{portalName}} and strips unknown placeholders
components/portal/AIAgentDashboard.tsx:934-974 | [BORDERLINE] strategy input hints: "e.g., React, Node.js, Full-Stack" (934), "e.g., Bangalore, Remote" (943), "Min (e.g., 8 LPA)" (953), "Max (e.g., 20 LPA)" (958), "e.g., IT, FinTech, Healthcare" (974) | placeholder | rendered at: strategy form in Create Agent (3194) and Edit Agent (3267-3273) dialogs | replacement: keep or genericize | risk: none - never used as data
components/portal/AIAgentDashboard.tsx:3115-3486 | [BORDERLINE] form hints: "e.g., SaaS Company Outreach Agent" (3115), "What this agent does..." (3168), "e.g., Company Partnership Intro" (3310), "<p>Hi {{recipientName}},</p><p>We'd love to connect...</p>" (3378), "Company name" (3468), "Email subject" (3477), "<p>Email content...</p>" (3486) | placeholder | rendered at: Create Agent, Create Template and Compose Email dialogs | replacement: keep (generic form hints) | risk: none
```

### 1.4 Hard-coded option lists that imply database content (BORDERLINE)

```text
components/portal/AIAgentDashboard.tsx:999-1015 | "Email Template" Select of the strategy builder: default / Partnership Outreach / Introduction / Follow-up, saved as strategy.emailTemplate (1002-1003) | borderline-options | rendered at: 1008-1013; used by Create Agent (3194) and Edit Agent (3267-3273) | replacement: populate from GET /api/agents/templates?agentType=<type> and save strategy.emailTemplateId, the key src/lib/ai/agent-runner.ts:91 reads; or delete | risk: no server code reads strategy.emailTemplate, so the choice has no effect and the agent sends the runner's hard-coded fallback text; the four names suggest templates that exist in the database
components/portal/AIAgentDashboard.tsx:93-96 | TEMPLATE_VARIABLES | borderline-options | rendered at: 3362-3375 variable chips in Create Template dialog | replacement: the six values the runner supplies: recipientName, recipientEmail, companyName, agentName, portalUrl, contactEmail | risk: the chips for {{senderName}}, {{portalName}} and {{tempPassword}} insert placeholders that renderTemplate replaces with '' in real e-mails
components/portal/AIAgentDashboard.tsx:966-1017 | [BORDERLINE] ADMIN_OUTREACH_* strategy fields: targetIndustry, targetCompanySize, emailTemplate | local-only-save | rendered at: 3194 and 3267-3273 | replacement: delete, or keep only keys the runner implements | risk: stored in AIAgent.strategy through PUT /api/agents/{id} but read by no server code; the form suggests targeting behaviour that does not exist
```

### 1.5 Options the rewritten API rejects

```text
components/portal/AIAgentDashboard.tsx:354-360 | newAgent.type default 'CANDIDATE_BUDDY' (reset at 629; option at 3131-3136) | stale-api-call | rendered at: 3123-3162 Create Agent dialog | replacement: default 'ADMIN_OUTREACH_COMPANY' and list only AGENT_TYPES (src/lib/agents.ts:13) | risk: pressing Create with the default returns 400 "Invalid agent type" - POST /api/agents does not accept CANDIDATE_BUDDY
components/portal/AIAgentDashboard.tsx:3326 | SelectItem value="CANDIDATE_BUDDY" in Create Template dialog | stale-api-call | rendered at: 3318-3331 | replacement: delete | risk: POST /api/agents/templates returns 400 "Invalid agentType"
components/portal/AIAgentDashboard.tsx:928-965 | CANDIDATE_BUDDY strategy form ("Job Search Keywords", "Location Preference", "Salary Range") | dead-code | rendered at: via renderStrategyFields when that type is selected | replacement: delete | risk: none - the type can no longer be created through the API
components/portal/AIAgentDashboard.tsx:42-56 | CANDIDATE_BUDDY entries in AGENT_TYPE_COLORS and AGENT_TYPE_LABELS (also getTypeIcon 854-862) | dead-code | rendered at: 1350-1354, 1443-1448, 1536 when such an agent exists | replacement: delete the entries | risk: none - the type is not in AGENT_TYPES; only legacy DB rows could show it
```

### 1.6 Dead code of the deleted scraper feature (the fake-contact schema)

```text
components/portal/AIAgentDashboard.tsx:186-202 | interface CompanyScrape | dead-code | rendered at: n/a (type of 326 and 708) | replacement: delete | risk: none
components/portal/AIAgentDashboard.tsx:85-91 | SCRAPE_STATUS_COLORS | dead-code | rendered at: 2670 | replacement: delete | risk: none
components/portal/AIAgentDashboard.tsx:326 | scrapedCompanies state | dead-code | rendered at: 2604-2787 | replacement: delete | risk: none - stays [] because the route is gone
components/portal/AIAgentDashboard.tsx:363-364 | scrapeUrl, scrapeLoading | dead-code | rendered at: 2578-2591 | replacement: delete | risk: none
components/portal/AIAgentDashboard.tsx:1242-1245 | TabsTrigger value="scraper" | dead-code | rendered at: tab bar | replacement: delete | risk: none - the tab is already non-functional
components/portal/AIAgentDashboard.tsx:2559-2601 | TabsContent "scraper": heading copy (2564-2565) and Scrape input card | dead-code | rendered at: Scraper tab | replacement: delete | risk: none - the copy promises contact information, job listings and company details that no server code produces
components/portal/AIAgentDashboard.tsx:2603-2644 | summary cards "Total Scraped / Contacted / Responded / Onboarded" computed from scrapedCompanies[].status | dead-code | rendered at: Scraper tab | replacement: delete | risk: none
components/portal/AIAgentDashboard.tsx:2683-2708 | "Primary Contact" block: parsedData.contactName, contactDesignation, contactPhone | dead-code | rendered at: 2689, 2694, 2704 | replacement: delete | risk: none today; if a scrapes route were restored these lines would display the seeded HR names and phone numbers still stored in AICompanyScrape
components/portal/AIAgentDashboard.tsx:2710-2735 | "HR Contact" block: parsedData.hrName, hrDesignation, hrPhone and company.hrEmail | dead-code | rendered at: 2716, 2721, 2726, 2731 | replacement: delete | risk: same as the previous line
components/portal/AIAgentDashboard.tsx:2737-2780 | "Company Details" block: parsedData.revenue, openPositions, foundedYear, techStack | dead-code | rendered at: 2758, 2764, 2770, 2776 | replacement: delete | risk: same as above
components/portal/AIAgentDashboard.tsx:1988-1989 | [BORDERLINE] templateData parse in the e-mail table row | dead-code | rendered at: 2003-2005 (recipientDesignation), 2012 (recipientPhone); column heads 1975 and 1977 | replacement: delete the "Phone" column (1977, 2011-2013) and the designation line | risk: none - the runner stores only recipientName and companyName in templateData, so both are always "N/A"; only the legacy mock store ever wrote phone numbers here
components/portal/AIAgentDashboard.tsx:2075-2076 | [BORDERLINE] templateData parse in the e-mail detail dialog | dead-code | rendered at: 2096-2098 (designation) and 2106 ("Contact Phone") | replacement: delete | risk: none - always "N/A"
```

### 1.7 Hard-coded values displayed as if they came from the record

```text
components/portal/AIAgentDashboard.tsx:2810-2815 | Badge "Agent Active" | fake-records | rendered at: Data Entry tab header | replacement: the real status of the Data Entry agent (agents.find(a => a.id === dataEntryAgentId)?.status) rendered with STATUS_COLORS | risk: none - today it reads "Agent Active" even when that agent is PAUSED or STOPPED
components/portal/AIAgentDashboard.tsx:2080-2083 | "From: 3 Boxes AI Agent" | fake-records | rendered at: Email Detail dialog | replacement: drop the field, or return the configured from-address with GET /api/agents/{id}/emails | risk: none - AIAgentEmail has no sender column; the real sender is the mail provider's from-address
components/portal/AIAgentDashboard.tsx:624 | createdBy: user?.id || 'admin' in handleCreateAgent | placeholder | rendered at: n/a (request body) | replacement: drop the field - POST /api/agents ignores it and takes the creator from the token | risk: none
components/portal/AIAgentDashboard.tsx:687 | approvedBy: user?.id || 'admin' in handleBulkApprove | placeholder | rendered at: n/a (request body) | replacement: drop the field - POST /api/agents/{id}/approve takes the approver from the token | risk: none
```

### 1.8 Explanatory copy describing behaviour the rewritten API no longer has (BORDERLINE: no numbers)

```text
components/portal/AIAgentDashboard.tsx:1822 | [BORDERLINE] "No tasks found. Run an agent to generate tasks." | marketing-claim | rendered at: Task Queue empty state | replacement: "No tasks queued yet." - agents no longer generate tasks, /run only sends queued e-mails | risk: none
components/portal/AIAgentDashboard.tsx:2052 | [BORDERLINE] "No emails found. Run an agent to generate and send emails." | marketing-claim | rendered at: Email Tracker empty state | replacement: "No e-mails stored yet." | risk: none
components/portal/AIAgentDashboard.tsx:1670-1672 | [BORDERLINE] "Create your first AI agent to automate candidate outreach, company scraping, and email campaigns." | marketing-claim | rendered at: Agents tab empty state | replacement: "Create an agent, then queue the recipients it should e-mail." | risk: none - company scraping does not exist
components/portal/AIAgentDashboard.tsx:2833-2835 | [BORDERLINE] "Extract Data - AI parses name, email, phone, skills" | marketing-claim | rendered at: 2818-2853 "How It Works" card | replacement: "Reads name, e-mail, phone and skills from the file" | risk: none - upload-resumes uses regular expressions, not AI
components/portal/AIAgentDashboard.tsx:2846-2849 | [BORDERLINE] "Send Welcome - Email with login credentials sent" | marketing-claim | rendered at: 2818-2853 | replacement: "Welcome e-mail with login details (when a mail provider is configured)" | risk: none - the e-mail is only sent when emailConfigured is true, a flag the component never reads
```

## 2. API calls made by the component

20 `fetch(` call sites, 18 distinct method + path combinations. Three of the 18 point at routes that no longer exist. None of the 20 sends an `Authorization` header (see "Also noted", item 1).

| # | Method | Path | Line(s) | Called from | Response fields the component reads | Match with the current route |
|---|---|---|---|---|---|---|
| 1 | GET | `/api/agents/dashboard` | 395 | mount (506), Refresh (1192), after run / toggle / stop / delete / create / update / send / upload | `overview.totalAgents`, `activeAgents`; `todayMetrics.emailsSent`; `overallTotals.totalConversions`; `overallRates.todayDeliveryRate`, `responseRate`, `todayReplyRate`, `conversionRate`; `agentTypeBreakdown[*].count`, `activeCount`, `totalEmailsSent`, `avgResponseRate`, `totalConversions`, `totalResponses`, `totalTasks`, `totalSuccess`; `activityFeed[*].id`, `type`, `taskType`, `agentType`, `status`, `target`, `subject`, `createdAt`; `agents[*].id`, `name`, `type`, `status`, `description`, `strategy`, `dailyLimit`, `dailySent`, `totalEmailsSent`, `avgResponseRate`, `totalConversions`, `lastRunAt` | Fields read all exist. Not read although returned: `pausedAgents`, `stoppedAgents`, `errorAgents`, the other `todayMetrics` keys, `emailConfigured`, and per agent `taskCount`, `emailCount`, `todayStats`. MISMATCH: line 1159 reads `agent.dailyStats`, which the route does not return (it returns `todayStats`). |
| 2 | GET | `/api/agents` | 408 | Refresh (1192), after toggle / stop / delete / create / update | `agents[*]` (same fields as above) | OK. `total` not read. |
| 3 | POST | `/api/agents` | 615 | Create Agent dialog | `data.error` on failure | Body `{ name, type, description, dailyLimit, strategy, createdBy }`. `createdBy` is ignored by the route (taken from the token). The form default `type: 'CANDIDATE_BUDDY'` (356) is rejected with 400. |
| 4 | GET | `/api/agents/{id}/tasks?limit=50` | 423 | Tasks tab (517), after run (539), after bulk approve (691) | `tasks[*].id`, `agentId`, `type`, `status`, `priority`, `targetCompany`, `targetName`, `targetEmail`, `targetUrl`, `targetData`, `result`, `error`, `retryCount`, `maxRetries`, `requiresApproval`, `createdAt`, `completedAt` | OK (full task rows). `pagination` is ignored, so "N total tasks" (1695) is only what was loaded. `maxRetries` (1915) is a real column but missing from the `Task` interface. |
| 5 | GET | `/api/agents/{id}/emails?limit=50` | 440 | Emails tab (518), after run (540), after send (823) | `emails[*].id`, `company`, `toName`, `toEmail`, `templateData`, `subject`, `status`, `sentAt`, `deliveredAt`, `openedAt`, `openCount`, `replyCount`, `followUpSequence`, `bouncedReason`, `body`, `createdAt` | OK. `pagination` ignored. `templateData.recipientPhone` and `recipientDesignation` (2003-2012, 2096-2106) are never written by current code. |
| 6 | POST | `/api/agents/{id}/emails` | 813 | Compose dialog | `data.error` on failure | OK. Body `{ toEmail, toName, company, subject, body }` accepted. On a failed send the route answers 502 with `message` and `success: false`, not `error`, so the admin sees the generic alert. |
| 7 | GET | `/api/agents/{id}/stats` | 479 | Analytics tab with an agent selected (527) | `last30DayRates.deliveryRate`, `openRate`, `replyRate`, `conversionRate`; `dailyStats[*].date`, `emailsSent`, `replyRate`; `emailStatusBreakdown`; `taskStatusBreakdown`; `overallSummary.totalTasks`, `totalSuccess`, `totalFailed`, `totalEmailsSent`, `totalResponses`, `totalConversions` | PARTIAL. MISMATCH: `last30DayRates.conversionRate` is no longer returned (line 2222 shows "NaN%"). `dailyStats[*].replyRate` is a stored column that no code writes. Not read: `aggregate`, `bounceRate`, `taskSuccessRate`, `agentName`, `agentType`. |
| 8 | POST | `/api/agents/{id}/run` | 535 | Run button (1591) | `data.error` on failure | OK. The success `message` and `runSummary` are never shown. |
| 9 | PUT | `/api/agents/{id}` | 556, 578, 645 | toggle status, stop, edit save | `data.error` on failure | OK. Bodies `{ status }` and `{ name, description, dailyLimit, strategy }` accepted. |
| 10 | DELETE | `/api/agents/{id}` | 598 | delete button | `data.error` on failure | OK. |
| 11 | POST | `/api/agents/{id}/approve` | 684 | Approve (n) button | none (`res.ok` is never checked) | OK. Body `{ taskIds, approvedBy }`; `approvedBy` is ignored (taken from the token). |
| 12 | GET | `/api/agents/templates` | 454 | Templates tab (519), after create (800) | `templates[*].id`, `name`, `agentType`, `category`, `subject`, `body`, `updatedAt` | OK. `isActive` is not read, so inactive templates would still be listed. |
| 13 | POST | `/api/agents/templates` | 792 | Create Template dialog | `data.error` on failure | OK. Body is `newTemplate`; `agentType: 'CANDIDATE_BUDDY'` (3326) is rejected with 400. |
| 14 | GET | `/api/agents/uploaded-candidates` | 491 | Data Entry tab (525), after upload (754) | `candidates[*].name`, `title`, `email`, `phone`, `skills`, `status`, `tempPassword` | PARTIAL. MISMATCH: `tempPassword` (3038-3045) is not returned, the "Login" column is always "—". |
| 15 | POST | `/api/agents/upload-resumes` | 746 | file picker (2892) and drop (786) | on failure `data.error`, `data.hint`, `data.details`; on success `totalProcessed`, `created`, `duplicates`, `errors`, `results[*].name`, `email`, `status`, `tempPassword` | OK. The `invalid` count and `message` are not shown. |
| 16 | GET | `/api/agents/scrapes` | 466 | Scraper tab (520) | `scrapes[*]` | DELETED ROUTE: 404, swallowed. |
| 17 | POST | `/api/agents/scrape` | 701 | Scrape button (2580, 2583) | `data.scrape`, `data.error` | DELETED ROUTE: 404, generic alert. |
| 18 | POST | `/api/agents/seed` | 3076 | "Seed Default Agents" button | `res.ok` | DELETED ROUTE: 404, swallowed. |

Existing routes the component never calls: `GET /api/agents/{id}` and `POST /api/agents/{id}/tasks` (the only way to queue a recipient for an agent run).

## 3. Also noted

1. **The component cannot display any live data as written (authentication).** All 20 call sites use the global `fetch` with no headers. Every route under `/api/agents` starts with `requireAuth(request, ADMIN_ROLES)`, and `getAuthUser` (`src/lib/auth-helpers.ts:36-43`) reads only the `Authorization: Bearer` header. There is no cookie fallback, no `middleware.ts` or `proxy.ts`, and no global `fetch` patch in `src` (grepped). The repo's helper for this, `apiFetch` / `apiJson` in `src/lib/api-client.ts` (adds `useAuthStore.getState().token`), is not imported. By code inspection every request therefore returns 401 `{"error":"Please sign in again","code":"UNAUTHORIZED"}`: the loaders swallow it (the lists stay empty and the counters show 0) and the action buttons show `alert('Please sign in again')`. In production the screen currently renders the all-zero, empty-state version regardless of what the database holds.

2. **The production database still holds the seeded dummy rows this screen is built to display.** Evidence is in the repo: `prod-inventory/agent_dashboard.json`, `agent_templates.json` and `agent_scrapes.json` (working-tree files dated 2026-11-28; snapshots of production API responses, not a live query, and their `resendConfigured` key shows they come from the older deployed code). They contain:
   - 4 default agents with seeded descriptions and strategies whose keys no current code writes or reads (`followUpInterval`, `maxFollowUps`, `linkedInSearch`, `jobRecommendations`, `emailTemplate: "Company Introduction"`, `welcomeEmailTemplate`...). The Data Entry agent's strategy carries a hard-coded `defaultPassword` (value not reproduced here).
   - 10 scraped companies with fabricated HR names, designations, phone numbers, revenue, founded year, tech stack and open-position counts in `scrapeData`.
   - 5 seeded templates with promotional copy ("India's fastest-growing AI-powered recruitment platform"); the "Candidate Welcome" template relies on `{{tempPassword}}`, which the current runner blanks.
   - An activity feed of 20 items: 10 tasks dated 2026-07-25T06:52:36 of types `scrape_company`, `search_jobs`, `follow_up` and `send_email`, and 10 e-mails marked SENT / DELIVERED / OPENED / REPLIED to well-known IT companies, statuses no live code can produce; plus 5 FAILED `send_email` tasks and 5 FAILED e-mails dated 2026-08-24.
   
   Consequence: as soon as item 1 is fixed, the "Recent Activity" feed, the Tasks and Emails tables, the agent cards (seeded descriptions and strategies appear in the Edit dialog) and the Templates tab will present these rows as live data. This is outside the component, but it is the largest remaining source of fake data for this screen. Purge the seeded `AIAgent`, `AIAgentTask`, `AIAgentEmail`, `AIAgentDailyStat` and `AIEmailTemplate` rows, and the `AICompanyScrape` table, before reconnecting the dashboard.

3. **No way to queue a recipient.** `/run` only sends `send_email` tasks queued through `POST /api/agents/{id}/tasks`, and the component has no form for it. With the present UI a run always ends in "No queued e-mails to send", a message the component does not display (it ignores `message` / `runSummary`). The empty-state copy "Run an agent to generate tasks" is the only explanation the admin gets.

4. **`emailConfigured` is ignored.** The dashboard and upload routes return it; the component never reads it, so Run and Compose fail with an alert instead of the UI showing a "mail not configured" state.

5. **KPI columns that no live code writes.** `AIAgent.totalResponses`, `totalConversions`, `avgResponseRate` and `AIAgentDailyStat.emailsDelivered`, `emailsOpened`, `emailsReplied` and all `*Rate` columns are only ever written by the legacy `src/lib/memory-store.ts` (random values). Through Prisma they stay at 0, so "Response Rate", "Conversions" and the delivery / open / reply rates remain 0.0 % for all new activity, and any non-zero value that appears is legacy seed data. Also `recordDailyActivity` (`src/lib/agents.ts:59`) adds `emailsFailed` to `emailsBounced`, so failed sends are counted as bounces.

6. **The stats route hard-codes zeros** for `aggregate.companiesScraped`, `contactsFound`, `jobsApplied`, `interviewsScheduled`, `onboardingsStarted`, `onboardingsCompleted` (`src/app/api/agents/[id]/stats/route.ts:52-57`). The component does not read `aggregate`, but a future consumer would show 0 as if measured.

7. **Upload result panel (2921-2986).** With several files only the last response is kept (`setUploadResult(data)` inside the loop at 753); the header is always a green "Upload Complete!" even when every row failed; the four tiles omit the `invalid` count the route returns, so they do not add up to "Total Processed".

8. **Edit Agent strategy fields blank out after the first keystroke (3264-3274).** The setter stringifies the strategy (3272), and the next render passes `{}` because it is no longer an object. A functional bug, not dummy data.

9. **"Top Performing Agents" (2339-2383)** sorts by `avgResponseRate`, which is never written (item 5), so the order is simply creation order.

10. **The mini chart counts failed attempts.** `agent.dailySent` includes failed sends (the runner adds `emailsSent + emailsFailed`) while the legend says "Emails Sent" (1402).

11. **Supported-format copy (2881, 2908-2913)** says ZIP / DOCX / TXT / CSV; the input also accepts `.doc` and `.pdf` (2890) and the route handles them.

12. **TypeScript.** `next.config` sets `typescript.ignoreBuildErrors: true`, which hides that `selectedTask.maxRetries` (1915) is missing from the `Task` interface (100-146) although it is a real column, and the `(agent as any)` cast at 1159.

13. **Legacy mock store still in the bundle.** `src/lib/memory-store.ts` (fake agents with `totalResponses: 8`, `avgResponseRate: 0.23` at 653-738; `Math.random()` daily statistics at 906-920) is no longer used by the agents routes but is still dynamically imported by `src/app/api/ai-interview/route.ts` (8 imports).

14. **Other seed routes exist** outside this audit's scope: `/api/seed` (answers 410 on production), `/api/seed-candidates`, `/api/seed-production`. This component calls none of them.

15. **Stored HTML is injected unsanitised** with `dangerouslySetInnerHTML` (2149 e-mail body, 2522 template body, 3391 template preview). Real database content, not dummy data, but a stored-XSS path for anything an admin pastes.

16. **Error handling.** `handleRunAgent`, `handleScrapeCompany`, `handleUploadResumes` and `handleSendEmail` call `res.json()` before checking `res.ok`; a non-JSON error body would throw into the generic catch. `handleBulkApprove` never checks the response.

17. **Pagination is ignored** on tasks and e-mails (50 per agent, the e-mail loop stops at the first 10 agents), so "N total tasks" and "N emails tracked" are the counts of what was loaded.

## 4. Reviewed and judged NOT dummy data

- Overview KPI cards (1257-1329), agent type performance (1335-1383), activity feed (1411-1481), agent cards (1505-1685, the "Daily Progress" bar is `dailySent / dailyLimit`), task table (1736-1830), e-mail table (1968-2060), analytics (2190-2458), templates (2464-2557), upload result (2921-2986), uploaded candidates (2989-3060): all rendered from API fields, with `|| 0` or an empty state when a value is missing. No literal KPI, rate or count.
- Loading skeleton (1127-1141): grey blocks, no data.
- Enum-like form options: agent type (3131-3160), template agent type (3326-3329), template category (3344-3348), company size (990-995), task status filter (1703-1709), e-mail status filter (1940-1947).
- Colour and label maps for types and statuses (42-83).
- Form defaults equal to the API defaults: `dailyLimit: 50`, `category: 'introduction'`, `agentType: 'ADMIN_OUTREACH_COMPANY'`.
- "N/A", "Unknown", "—", "Not sent", "Never": markers for a missing value.
- `const maxRate = 1` (1058): a chart scale, not a value.
- framer-motion transitions (bar growth, fades) animate real values; they are not simulated progress.
- Header subtitle "Super Admin · Manage all AI agents and operations" (1185): static label.

## 5. Grep evidence

| Pattern | Hits in the component |
|---|---|
| `Math.random` | 0 |
| `demo`, `mock`, `sample`, `simulat`, `setTimeout`, `apiClient`, `hardcoded`, `fallback` | 0 each |
| `fake` | 1, a comment at 1158 ("otherwise 0 (no fake data)") |
| `useState([` | 0 (no array literal as state default) |
| `lorem`, `Acme`, `Test User` | 0 each |
| `placeholder` | 25, all `placeholder=` input attributes; the data-relevant ones are findings 1.3 |
| `example.com` | 2, at 2577 and 3449 |
| `John` | 2, at 3394 and 3458 |
| `TechCorp`, `3boxes.com` | 1 each, at 3393 and 3397 |
| `seed` | 507, 733, 3069, 3076, 3085 |
| `fetch(` | 20 call sites (section 2) |
| `catch` | 27 blocks: `console.error` only, JSON parse guards, or `return false` / the raw string; none sets fake state |
| `%` | computed widths and heights and `formatPercent` (834); no literal percentage |
| `dailyStats` | 1159 (agent, not returned by the API), 1048-1070 and 2249 (stats route, real rows) |
| `emailConfigured`, `runSummary` | 0 (returned by the routes, never read) |

Earlier pass, confirmed by `git diff 0c4ecfe HEAD` on this file (8 insertions, 17 deletions): it removed the auto-seed block on mount (`POST /api/agents/seed`) and the chart bars `Math.floor(Math.random() * agent.dailyLimit * 0.3)`. Nothing else changed in the component; the simulated sender lived in the old route, not here. What remains from that era is listed in sections 1 and 3.

## 6. Executive summary

1. All 3,512 lines of `src/components/portal/AIAgentDashboard.tsx` and all 11 routes under `src/app/api/agents` were read line by line; 46 findings, of which 0 hard-coded KPI numbers, 0 `Math.random`, 0 `setTimeout`, 0 fake arrays in state, 0 fake progress and 0 `catch` fallbacks to fake data.
2. The earlier cleanup is confirmed: the auto-seed effect, the random 7-day bars and the simulated sender are gone, and every number on screen now comes from an API response or is 0.
3. The dashboard is nevertheless not connected to live data: all 20 `fetch()` calls go out without an `Authorization` header, while every agents route requires a Bearer admin token (`requireAuth` → `getAuthUser` reads only the header; no middleware, no global fetch patch, `apiFetch` not imported). Each call returns 401 and is swallowed, so production shows the all-zero, empty-state screen.
4. Three calls hit deleted routes: `GET /api/agents/scrapes` (l.466), `POST /api/agents/scrape` (l.701) and `POST /api/agents/seed` (l.3076); the whole Scraper tab (l.1242-1245, 2559-2799) and the "Seed Default Agents" button (l.3063-3089) are dead.
5. Four fields the API no longer returns or never fills are still read: `agent.dailyStats` (l.1159; the route gives `todayStats`, so 6 of the 7 "Last 7 days" bars are always 0), `last30DayRates.conversionRate` (l.2222, prints "NaN%"), `DailyStat.replyRate` (never written, the amber dots never show) and uploaded-candidate `tempPassword` (l.3038-3053, the "Login" column is always "—").
6. Fake sample values still in the file: the template preview substitutes "TechCorp Solutions", "John", "3 Boxes Team" and `https://3boxes.com`, the wrong domain (l.3393-3397); the placeholders `https://example.com` (l.2577), `recipient@example.com` (l.3449) and "John Doe" (l.3458).
7. Options that promise something the server does not do: the "Email Template" select (l.999-1015) saves `strategy.emailTemplate`, which no code reads (the runner reads `emailTemplateId`); `TEMPLATE_VARIABLES` (l.93-96) offers `{{senderName}}`, `{{portalName}}` and `{{tempPassword}}`, which the runner blanks; `CANDIDATE_BUDDY` is the default new-agent type (l.356) and a template type (l.3326) although both POST routes reject it with 400.
8. Legacy fake-contact schema is dead code waiting to be deleted: the scraper blocks for HR names, phones, revenue and tech stack (l.2683-2780), the e-mail Phone and contact-person designation from `templateData` (l.1988-2013, 2075-2107), `interface CompanyScrape` (l.186-202), `SCRAPE_STATUS_COLORS` (l.85-91), the hard-coded "Agent Active" badge (l.2810-2815) and "From: 3 Boxes AI Agent" (l.2080-2083).
9. The largest remaining source of fake data is in the database, not the component: the repo's production snapshot (`prod-inventory/*.json`, 2026-11-28) still shows 4 seeded agents, 10 fabricated scraped companies with HR names and phones, 5 seeded templates and an activity feed of fake REPLIED / OPENED / DELIVERED e-mails and `scrape_company` / `search_jobs` / `follow_up` tasks. Once authentication is fixed, the Recent Activity feed, the Tasks and Emails tables, the agent cards and the Templates tab will display them as live data; purge those rows, and the legacy `src/lib/memory-store.ts` that generated them (still imported by `/api/ai-interview`).
10. Verified real and left unreported: the KPI cards, agent cards, task and e-mail tables, analytics, templates and uploaded candidates are rendered from API fields with `|| 0` or empty-state fallbacks, and the type / status / size / category selects are enum-like form options.
