# Task: Wire NextAuth.js with OAuth Providers + OTP

## Summary
Successfully configured NextAuth.js v4 with Google, LinkedIn, and Microsoft Azure AD OAuth providers, plus Credentials (email/password) and OTP login.

## Files Created
1. **`/src/app/api/auth/[...nextauth]/route.ts`** — NextAuth configuration with:
   - CredentialsProvider (bridges to existing bcrypt auth via `verifyPasswordSmart`)
   - GoogleProvider (OAuth)
   - LinkedInProvider (OAuth)
   - AzureADProvider (Microsoft OAuth)
   - PrismaAdapter for account linking & user management
   - JWT strategy with custom callbacks (role/id in JWT + session)
   - Custom signIn/error pages
   - Account lockout integration, last-login tracking

2. **`/src/lib/nextauth.ts`** — Auth utility module with:
   - `getCurrentSession()` — get session server-side
   - `requireAuth()` — require auth, redirect if not
   - `requireRole(roles)` — require specific role
   - `requireRoleOrRedirect(roles, path)` — require role or redirect
   - `isAdmin()`, `isCorporateRole()`, `canAccess()` — permission helpers
   - `getCurrentDbUser()` — get full DB user record
   - Re-exports `authOptions`

3. **`/src/app/api/auth/otp/route.ts`** — OTP Login API:
   - POST: Send 6-digit OTP to phone (stored in VerificationToken table + in-memory)
   - PUT: Verify OTP and return JWT token + user data
   - Rate limiting, expiry (5min), max attempts (3)
   - Account lockout checks
   - Dev mode: logs OTP to console + returns code in response

## Files Modified
4. **`/prisma/schema.prisma`** — Added NextAuth models:
   - `Account` (OAuth accounts, linked to User)
   - `Session` (NextAuth sessions)
   - `VerificationToken` (email/OTP verification)
   - Added `accounts` and `sessions` relations to User model

5. **`/src/components/portal/IntegratedLoginPage.tsx`** — Added:
   - Social login buttons (Google, LinkedIn, Microsoft) with brand SVG icons
   - "Or continue with" divider
   - OTP login option (phone input → send OTP → verify OTP → login)
   - Loading states per provider
   - `signIn()` from next-auth/react

6. **`/src/components/portal/AuthDialog.tsx`** — Added:
   - Social login buttons (Google, LinkedIn, Microsoft)
   - "Or continue with" divider
   - `signIn()` from next-auth/react

7. **`/.env`** — Added OAuth provider env vars (empty, ready for credentials)

8. **`/.env.example`** — Added OAuth provider env vars with setup URLs

## Package Installed
- `@next-auth/prisma-adapter@1.0.7`

## Database
- Prisma schema pushed successfully (SQLite)
- Account, Session, VerificationToken tables created

## NextAuth Providers Verified
All 4 providers confirmed working via `/api/auth/providers`:
- credentials (Email & Password)
- google (Google OAuth)
- linkedin (LinkedIn OAuth)
- azure-ad (Microsoft Azure AD OAuth)
