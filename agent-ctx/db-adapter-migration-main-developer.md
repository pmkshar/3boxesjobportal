# Task: Database Adapter & API Route Migration

## Task ID: db-adapter-migration
## Agent: Main Developer
## Date: 2025-01-24

## Summary

Created a smart database adapter (`db-adapter.ts`) that routes between Prisma (production PostgreSQL) and memoryStore (demo mode) based on `DATABASE_URL`. Migrated 10 key API routes from direct memoryStore usage to the db-adapter. Created a seed-candidates API endpoint.

## Files Created

1. **`/src/lib/db-adapter.ts`** - Smart database adapter with mode detection
   - Detects `postgresql` or `neon` in `DATABASE_URL` → uses Prisma
   - Otherwise → falls back to memoryStore
   - Implements: getUsers, getUserByEmail, getUserProfile, createUser, updateUser, authenticateUser, getJobs, getJobById, createJob, updateJob, deleteJob, getCandidates, getApplications, createApplication, updateApplication, getNotifications, markNotificationRead, createNotification, getResumes, createResume, updateResume, getCorporateProfiles, getJobSeekerProfiles, login, register
   - Each Prisma method has try/catch with graceful fallback to memoryStore on error

2. **`/src/app/api/seed-candidates/route.ts`** - Seed candidates to production DB
   - POST: Seeds candidate data from candidate-dataset.json
   - Creates User (JOB_SEEKER) + JobSeekerProfile for each candidate
   - Default password: 'Welcome@123' (bcrypt hashed)
   - Sets mustChangePassword: true
   - Requires admin auth (VERCEL_TOKEN, ADMIN_SECRET, or admin JWT)
   - GET: Shows seeding status/mode

## Files Modified

3. **`/src/app/api/users/route.ts`** - Replaced `memoryStore.getUsers()` → `dbAdapter.getUsers()`
4. **`/src/app/api/jobs/route.ts`** - Replaced all memoryStore calls → `dbAdapter.getJobs()`, `dbAdapter.createJob()`
5. **`/src/app/api/jobs/[id]/route.ts`** - Replaced all memoryStore calls → `dbAdapter.getJobById()`, `dbAdapter.updateJob()`, `dbAdapter.deleteJob()`
6. **`/src/app/api/candidates/route.ts`** - Replaced `memoryStore.getCandidates()` → `dbAdapter.getCandidates()`
7. **`/src/app/api/auth/login/route.ts`** - Replaced `memoryStore.login()` → `dbAdapter.authenticateUser()`, plus `dbAdapter.getUsers()`, `dbAdapter.updateUser()`, `dbAdapter.getUserProfile()`
8. **`/src/app/api/auth/register/route.ts`** - Replaced `memoryStore.register()` → `dbAdapter.createUser()`
9. **`/src/app/api/auth/me/route.ts`** - Replaced `memoryStore.getUserProfile()` → `dbAdapter.getUserProfile()`
10. **`/src/app/api/applications/route.ts`** - Replaced inline Prisma/memoryStore checks → `dbAdapter.getApplications()`, `dbAdapter.createApplication()`, `dbAdapter.updateApplication()`
11. **`/src/app/api/notifications/route.ts`** - Replaced inline Prisma/memoryStore checks → `dbAdapter.getNotifications()`, `dbAdapter.markNotificationRead()`
12. **`/src/app/api/resumes/route.ts`** - Replaced inline Prisma/memoryStore checks → `dbAdapter.getResumes()`, `dbAdapter.createResume()`, `dbAdapter.updateResume()`

## Key Design Decisions

- The db-adapter checks `process.env.DATABASE_URL` for `postgresql` or `neon` to determine mode
- Prisma availability is cached after first successful health check
- On Prisma errors, `_prismaAvailable` is set to `false` and subsequent calls fall back to memoryStore
- All response formats remain identical to the original implementations
- The login route retains its last-resort hardcoded demo fallback for maximum resilience
- All API routes import as: `import { dbAdapter } from '@/lib/db-adapter'`

## Verification

- TypeScript compilation: No errors in any modified/created files
- ESLint: No new errors introduced (11 pre-existing errors in unrelated files)
- Prisma client generated successfully
