import type { Metadata } from 'next'
import { ResetPasswordView } from '@/components/portal/ResetPasswordView'

export const metadata: Metadata = {
  title: 'Reset Password',
  description: 'Choose a new password for your 3 Boxes Jobs account.',
  robots: { index: false, follow: false },
}

export default function ResetPasswordPage() {
  return <ResetPasswordView />
}
