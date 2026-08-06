# Task: Build "Invite All" System in Super Admin Dashboard

## Agent: Main Developer
## Status: Completed

## Summary
Built a comprehensive "Invite All" system for bulk onboarding of companies and candidates in the Super Admin dashboard. The system includes:

### Files Created
1. **`/home/z/my-project/src/app/api/admin/invite/route.ts`** - Admin Invite API
   - POST: Handles `invite-companies`, `invite-candidates`, `invite-all`, `invite-selected` actions
   - Generates random 12-char temp passwords (mixed case + digits + special)
   - Hashes passwords with bcrypt, updates DB, sets `mustChangePassword` flag
   - Sends onboarding emails via the `onboardingInvite` template
   - Returns results with total/invited/failed summary
   - GET: Returns invitation stats and recent activity

2. **`/home/z/my-project/src/app/api/auth/change-password/route.ts`** - Change Password API
   - POST: Validates current password, updates to new one, clears `mustChangePassword` flag
   - Uses `verifyPasswordSmart` for backward compatibility

3. **`/home/z/my-project/src/components/portal/InviteView.tsx`** - Invite Management UI
   - Stats cards: Total/Invited/Pending for companies, candidates, and all users
   - Bulk action buttons: Invite All Companies, Invite All Candidates, Invite All
   - Invitation table with Companies/Candidates tabs, checkboxes, search
   - Status badges: Not Invited (gray), Invited (green), Email Sent (blue)
   - Individual Invite/Resend buttons per row
   - Recent activity log with timestamps
   - Settings panel: custom email message, password format selector
   - Confirmation dialogs and result summaries

### Files Modified
1. **`/home/z/my-project/prisma/schema.prisma`** - Added to User model:
   - `mustChangePassword Boolean @default(false)`
   - `invitedAt DateTime?`
   - `invitationSent Boolean @default(false)`

2. **`/home/z/my-project/src/lib/email/templates.ts`** - Updated templates:
   - `WelcomeCandidateData`: Added optional `email`, `tempPassword`, `loginUrl` fields
   - `WelcomeCompanyData`: Added optional `email`, `tempPassword`, `loginUrl` fields
   - `welcomeCandidate()`: Now renders login credentials block when provided
   - `welcomeCompany()`: Now renders login credentials block when provided
   - Added `OnboardingInviteData` interface
   - Added `onboardingInvite()` template: formal invitation with credentials, features, CTA
   - Updated `TemplateName` union and `templateRegistry` to include `onboardingInvite`

3. **`/home/z/my-project/src/components/portal/AdminDashboard.tsx`** - Updated:
   - Added `'invite'` to `AdminView` type
   - Added `InviteView` import
   - Added nav item: `{ id: 'invite', label: 'Invite & Onboard', icon: Mail }`
   - Added viewLabels: `invite: 'Invite & Onboard'`
   - Added renderContent: `case 'invite': return <InviteView />`

### Verification
- Prisma schema pushed successfully (`bun run db:push`)
- No TypeScript errors in any new/modified files
- Dev server running and serving pages correctly
