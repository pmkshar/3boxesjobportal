'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ChevronRight, Lock, Mail, User, Users, UserCheck, Building2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { validatePasswordStrength } from '@/lib/auth'
import { readQueryParam } from '@/lib/auth-redirect'
import { trackEvent } from '@/lib/analytics-tracking'
import { EmailVerificationPanel } from './EmailVerification'

const roles = [
  { value: 'JOB_SEEKER', label: 'Job Seeker', icon: Users },
  { value: 'CORPORATE', label: 'Corporate', icon: Building2 },
  { value: 'RECRUITER', label: 'Recruiter', icon: UserCheck },
  { value: 'HR_MANAGER', label: 'HR Manager', icon: Users },
  { value: 'INTERVIEWER', label: 'Interviewer', icon: UserCheck },
]

const industries = [
  { value: 'IT', label: 'Information Technology' },
  { value: 'Finance', label: 'Finance & Banking' },
  { value: 'Healthcare', label: 'Healthcare' },
  { value: 'Education', label: 'Education' },
  { value: 'Manufacturing', label: 'Manufacturing' },
  { value: 'Retail', label: 'Retail & E-commerce' },
]

const companySizes = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+']

const specializations = [
  { value: 'IT', label: 'IT & Software' },
  { value: 'Finance', label: 'Finance & Banking' },
  { value: 'Healthcare', label: 'Healthcare' },
  { value: 'Marketing', label: 'Marketing' },
  { value: 'General', label: 'General' },
]

const strengthColors: Record<string, string> = {
  weak: 'bg-red-500',
  fair: 'bg-orange-500',
  good: 'bg-yellow-500',
  strong: 'bg-blue-600',
  'very-strong': 'bg-blue-700',
}

/** Registration form. On success the visitor is sent to /login with the email filled in. */
export function RegisterForm() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [selectedRole, setSelectedRole] = useState('JOB_SEEKER')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [company, setCompany] = useState('')
  const [industry, setIndustry] = useState('')
  const [companySize, setCompanySize] = useState('')
  const [specialization, setSpecialization] = useState('')
  const [strength, setStrength] = useState<{ score: number; strength: string; errors: string[] } | null>(null)
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null)

  const onPasswordChange = (value: string) => {
    setPassword(value)
    if (!value) { setStrength(null); return }
    const result = validatePasswordStrength(value)
    setStrength({ score: result.score, strength: result.strength, errors: result.errors })
  }

  const handleSubmit = async () => {
    if (!name || !email || !password) {
      toast.error('Please fill in all required fields')
      return
    }
    const passwordCheck = validatePasswordStrength(password)
    if (!passwordCheck.isValid) {
      toast.error(`Password too weak: ${passwordCheck.errors[0]}`)
      return
    }
    if (selectedRole === 'CORPORATE' && !company) {
      toast.error('Company name is required for corporate accounts')
      return
    }
    setLoading(true)
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          email,
          password,
          role: selectedRole,
          companyName: company,
          industry,
          companySize,
          specialization,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        trackEvent('sign_up', { method: 'email', role: selectedRole.toLowerCase() })
        if (data.requiresEmailVerification) {
          // Confirm the email right here with the 6-digit code we just sent.
          setVerifyEmail(email)
          toast.success('Account created! Enter the 6-digit code we emailed you.')
          return
        }
        toast.success('Registration successful! Please sign in.')
        const next = readQueryParam('next')
        const params = new URLSearchParams({ email })
        if (next) params.set('next', next)
        router.push(`/login?${params.toString()}`)
      } else {
        const message = data.error || 'Registration failed'
        toast.error(data.passwordErrors ? `${message}: ${data.passwordErrors.join(', ')}` : message)
      }
    } catch {
      toast.error('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (verifyEmail) {
    return <EmailVerificationPanel email={verifyEmail} />
  }

  return (
    <div className="space-y-4">
      <div>
        <Label className="text-sm font-medium mb-2 block">I am a...</Label>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {roles.map(role => {
            const selected = selectedRole === role.value
            const Icon = role.icon
            return (
              <Card
                key={role.value}
                className={`cursor-pointer transition-all ${selected ? 'border-[#05264e] bg-[#05264e]/5 ring-1 ring-[#05264e]' : 'border-gray-200 hover:border-gray-300'}`}
                onClick={() => setSelectedRole(role.value)}
              >
                <CardContent className="p-3 text-center">
                  <Icon className={`h-6 w-6 mx-auto mb-1 ${selected ? 'text-[#05264e]' : 'text-gray-400'}`} />
                  <div className={`text-xs font-medium ${selected ? 'text-[#05264e]' : 'text-gray-600'}`}>{role.label}</div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </div>

      <div>
        <Label htmlFor="reg-name">Full Name *</Label>
        <div className="relative mt-1">
          <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input id="reg-name" placeholder="Your full name" value={name} onChange={e => setName(e.target.value)} className="pl-9 h-11" autoComplete="name" />
        </div>
      </div>

      <div>
        <Label htmlFor="reg-email">Email *</Label>
        <div className="relative mt-1">
          <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input id="reg-email" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} className="pl-9 h-11" autoComplete="email" />
        </div>
      </div>

      <div>
        <Label htmlFor="reg-password">Password *</Label>
        <div className="relative mt-1">
          <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
          <Input
            id="reg-password"
            type="password"
            placeholder="Min 8 chars, uppercase, number, special"
            value={password}
            onChange={e => onPasswordChange(e.target.value)}
            className="pl-9 h-11"
            autoComplete="new-password"
          />
        </div>
        {strength && (
          <div className="mt-2">
            <div className="flex gap-1 mb-1">
              {[1, 2, 3, 4, 5].map(i => (
                <div key={i} className={`h-1.5 w-full rounded-full ${i <= strength.score ? (strengthColors[strength.strength] || 'bg-gray-300') : 'bg-gray-200'}`} />
              ))}
            </div>
            <p className={`text-xs font-medium ${strength.strength === 'strong' || strength.strength === 'very-strong' ? 'text-green-700' : strength.strength === 'weak' ? 'text-red-600' : 'text-orange-600'}`}>
              Password strength: {strength.strength.replace('-', ' ')}
            </p>
            {strength.errors.length > 0 && <p className="text-xs text-red-500 mt-0.5">{strength.errors[0]}</p>}
          </div>
        )}
      </div>

      {selectedRole === 'CORPORATE' && (
        <>
          <div>
            <Label htmlFor="reg-company">Company Name *</Label>
            <Input id="reg-company" placeholder="Your company name" value={company} onChange={e => setCompany(e.target.value)} className="mt-1 h-11" autoComplete="organization" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label>Industry</Label>
              <Select value={industry} onValueChange={setIndustry}>
                <SelectTrigger className="mt-1 h-11"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {industries.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Company Size</Label>
              <Select value={companySize} onValueChange={setCompanySize}>
                <SelectTrigger className="mt-1 h-11"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {companySizes.map(size => <SelectItem key={size} value={size}>{size}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </>
      )}

      {selectedRole === 'RECRUITER' && (
        <div>
          <Label>Specialization</Label>
          <Select value={specialization} onValueChange={setSpecialization}>
            <SelectTrigger className="mt-1 h-11"><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              {specializations.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      <Button className="w-full h-11 bg-[#05264e] hover:bg-[#3c65f5]" onClick={handleSubmit} disabled={loading}>
        {loading ? 'Creating account...' : 'Create Account'} <ChevronRight className="ml-1 h-4 w-4" />
      </Button>
    </div>
  )
}
