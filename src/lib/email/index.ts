/**
 * Email Notification System — 3 Boxes Jobs
 *
 * Central export for all email and notification functionality.
 */

// Templates
export {
  applicationReceived,
  applicationStatusUpdate,
  interviewScheduled,
  interviewReminder,
  offerLetter,
  jobAlert,
  welcomeCandidate,
  welcomeRecruiter,
  welcomeCompany,
  passwordReset,
  emailVerification,
  referralInvite,
  templateRegistry,
  type TemplateName,
  type ApplicationReceivedData,
  type ApplicationStatusUpdateData,
  type InterviewScheduledData,
  type InterviewReminderData,
  type OfferLetterData,
  type JobAlertData,
  type WelcomeCandidateData,
  type WelcomeRecruiterData,
  type WelcomeCompanyData,
  type PasswordResetData,
  type EmailVerificationData,
  type ReferralInviteData,
} from './templates'

// Sender
export {
  sendEmail,
  sendTemplateEmail,
  sendBatchEmails,
  sendBatchTemplateEmails,
  isResendConfigured,
  type SendEmailOptions,
  type SendTemplateEmailOptions,
  type BatchEmailResult,
  type BatchSendResult,
} from './sender'

// Notification Dispatcher
export {
  dispatchNotification,
  dispatchBulkNotifications,
  queueNotification,
  parseNotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
  type DispatchNotificationInput,
  type DispatchResult,
  type BulkDispatchInput,
  type BulkDispatchResult,
} from './notification-dispatcher'

// Hooks
export {
  onApplicationCreated,
  onApplicationStatusChanged,
  onInterviewScheduled,
  onInterviewReminder,
  onOfferCreated,
  onJobPosted,
  onUserRegistered,
  sendInterviewReminders,
} from './hooks'
