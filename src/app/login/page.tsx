import type { Metadata } from 'next'
import { AuthPage } from '@/components/portal/AuthPage'

export const metadata: Metadata = {
  title: 'Login',
  description: 'Sign in to your 3 Boxes Jobs account to track applications, manage jobs and see AI-matched opportunities.',
  robots: { index: false, follow: false },
}

export default function LoginPage() {
  return <AuthPage mode="login" />
}
