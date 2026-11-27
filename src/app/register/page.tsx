import type { Metadata } from 'next'
import { AuthPage } from '@/components/portal/AuthPage'

export const metadata: Metadata = {
  title: 'Register',
  description: 'Create a free 3 Boxes Jobs account as a job seeker, employer or recruiter and get AI-powered job matches.',
  robots: { index: false, follow: false },
}

export default function RegisterPage() {
  return <AuthPage mode="register" />
}
