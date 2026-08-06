# Task: Interview Scheduling & Offer Management System

## Summary
Built a comprehensive interview scheduling with calendar integration and offer management system for the 3 Boxes Jobs portal.

## Files Created
1. **`/home/z/my-project/src/app/api/interviews/route.ts`** - Interview Scheduling API (POST/GET/PUT)
2. **`/home/z/my-project/src/app/api/interviews/[id]/route.ts`** - Interview Detail API (GET/PUT)
3. **`/home/z/my-project/src/app/api/offers/route.ts`** - Offer Management API (POST/GET/PUT)
4. **`/home/z/my-project/src/app/api/offers/[id]/route.ts`** - Offer Detail API (GET/PUT)
5. **`/home/z/my-project/src/components/portal/InterviewScheduler.tsx`** - Interview Scheduling UI Component
6. **`/home/z/my-project/src/components/portal/OfferManager.tsx`** - Offer Management UI Component

## Files Modified
1. **`/home/z/my-project/prisma/schema.prisma`** - Added Offer model, Interview-Application relation, new InterviewType enums (BEHAVIORAL, CODING), meetingType/notes fields on Interview
2. **`/home/z/my-project/src/components/portal/RecruiterDashboard.tsx`** - Added 'offers' view, replaced InterviewsView with InterviewScheduler, added OfferManager
3. **`/home/z/my-project/src/components/portal/CorporateDashboard.tsx`** - Added 'interviews' and 'offers' views with InterviewScheduler and OfferManager

## Key Features Implemented
- Full CRUD API for interviews and offers with proper relations
- Interview scheduling with date/time picker, type selection (6 types), meeting link generation (Google Meet auto-gen, Zoom/Teams placeholders, in-person address)
- Interviewer selection, duration options, agenda/notes
- Feedback dialog with rating and text feedback
- Offer creation with position, salary, start date, benefits, conditions, expiry
- Offer list with status filters, auto-expiry detection
- Offer letter preview dialog
- Expiry countdown timer for pending offers
- Candidate accept/reject buttons for offer responses
- Company withdraw capability
- Application status auto-updates (INTERVIEW_SCHEDULED, INTERVIEWED, OFFERED, HIRED, etc.)
- Email notifications via template system (interviewScheduled, offerLetter)
- Analytics event tracking
