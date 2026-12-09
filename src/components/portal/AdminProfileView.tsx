'use client'

/**
 * My Profile — the admin's own account page (/profile), reachable from the
 * avatar dropdown ("Profile") and the sidebar.
 *
 * Edits go to PATCH /api/profile (token-scoped: only your own account) and the
 * password form uses /api/auth/change-password, which verifies the current one.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { useAuthStore } from '@/lib/store'
import { useTheme } from '@/lib/theme'
import { apiFetch, apiJson, apiErrorMessage } from '@/lib/api-client'
import { getRoleLabel } from '@/lib/routes'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Separator } from '@/components/ui/separator'
import {
  User, Mail, MapPin, Phone, Key, Save, Loader2, CheckCircle2, Bell,
} from 'lucide-react'

interface ProfileData {
  id: string
  email: string
  name: string
  role: string
  avatar: string | null
  phone: string | null
  location: string | null
  bio: string | null
  createdAt: string
  lastLoginAt: string | null
  emailVerified: boolean
  jobSeekerProfile: { headline: string | null; skills: string | null } | null
  corporateProfile: { companyName: string | null; industry: string | null } | null
}

export function AdminProfileView() {
  const { user, updateUser } = useAuthStore()
  const { theme } = useTheme()

  const [profile, setProfile] = useState<ProfileData | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  // Editable fields (loaded once; only what the user saves is persisted).
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [location, setLocation] = useState('')
  const [bio, setBio] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [changingPassword, setChangingPassword] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const data = await apiJson<{ user: ProfileData }>('/api/profile')
        if (cancelled) return
        setProfile(data.user)
        setName(data.user.name || '')
        setPhone(data.user.phone || '')
        setLocation(data.user.location || '')
        setBio(data.user.bio || '')
      } catch (error) {
        if (!cancelled) toast.error(apiErrorMessage(error, 'Could not load your profile'))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [])

  const handleSave = async () => {
    if (name.trim().length < 2) {
      toast.error('Name must be at least 2 characters')
      return
    }
    setSaving(true)
    try {
      const data = await apiJson<{ user: { name: string } }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim(), phone: phone.trim(), location: location.trim(), bio: bio.trim() }),
      })
      setProfile((prev) => (prev ? { ...prev, name: data.user.name, phone: phone, location, bio } : prev))
      updateUser({ name: data.user.name })
      toast.success('Profile saved')
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Could not save your profile'))
    } finally {
      setSaving(false)
    }
  }

  const handleChangePassword = async () => {
    if (!user?.id) {
      toast.error('Please sign in again to change your password')
      return
    }
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters')
      return
    }
    if (newPassword !== confirmPassword) {
      toast.error('New passwords do not match')
      return
    }
    setChangingPassword(true)
    try {
      const response = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ userId: user.id, currentPassword, newPassword }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(body.error || 'Could not change the password')
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      toast.success('Password changed')
    } catch (error) {
      toast.error(apiErrorMessage(error, 'Could not change the password'))
    } finally {
      setChangingPassword(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-[#7F839A]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading your profile…
      </div>
    )
  }

  const initials = (profile?.name || user?.name || user?.email || '?')
    .split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="space-y-4 max-w-4xl">
      <div>
        <h2 className="text-lg font-semibold text-[#0E0E23]">My Profile</h2>
        <p className="text-sm text-[#7F839A]">
          Your account details, contact information and password — changes apply only to your own account.
        </p>
      </div>

      {/* Account overview */}
      <Card className="border-[#E4E7F0]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
            <User className="h-4 w-4" style={{ color: theme.primary }} /> Account
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <Avatar className="h-16 w-16 border-2 border-[#E4E7F0]">
              {(profile?.avatar || user?.avatar) ? <AvatarImage src={(profile?.avatar || user?.avatar) as string} alt={profile?.name || user?.name || 'Profile'} /> : null}
              <AvatarFallback className="text-lg font-semibold" style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-semibold text-[#0E0E23] truncate">{profile?.name || user?.name}</p>
                <Badge className="text-[10px] font-semibold border-0 rounded-full px-2.5 py-0.5"
                  style={{ backgroundColor: `${theme.primary}15`, color: theme.primary }}>
                  {getRoleLabel(profile?.role || user?.role)}
                </Badge>
                {profile?.emailVerified && (
                  <Badge className="text-[10px] font-semibold border-0 rounded-full px-2.5 py-0.5 bg-blue-50 text-blue-700">
                    <CheckCircle2 className="mr-1 h-3 w-3" /> Email verified
                  </Badge>
                )}
              </div>
              <p className="text-sm text-[#7F839A] flex items-center gap-1.5 break-all">
                <Mail className="h-3.5 w-3.5 flex-shrink-0" /> {profile?.email || user?.email}
              </p>
              <p className="text-xs text-[#7F839A]">
                Member since {profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long' }) : '—'}
                {profile?.lastLoginAt
                  ? ` · Last sign-in ${new Date(profile.lastLoginAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`
                  : ''}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Contact details */}
      <Card className="border-[#E4E7F0]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
            <Phone className="h-4 w-4" style={{ color: theme.primary }} /> Contact Information
          </CardTitle>
          <CardDescription className="text-xs text-[#7F839A]">
            Shown on your account and used by the portal for coordination.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="profile-name" className="text-sm">Full name</Label>
              <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Your name" className="h-10" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="profile-phone" className="text-sm flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-[#7F839A]" /> Phone
              </Label>
              <Input id="profile-phone" value={phone} onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 …" className="h-10" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="profile-location" className="text-sm flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[#7F839A]" /> Location
            </Label>
            <Input id="profile-location" value={location} onChange={(e) => setLocation(e.target.value)}
              placeholder="City, Country" className="h-10" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="profile-bio" className="text-sm">Bio</Label>
            <Textarea id="profile-bio" value={bio} onChange={(e) => setBio(e.target.value)}
              placeholder="A short note about you (optional)" rows={3} className="text-sm" />
          </div>
          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving}
              className="text-white text-sm font-semibold rounded-lg px-5 h-10"
              style={{ backgroundColor: theme.primary }}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save changes
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Security */}
      <Card className="border-[#E4E7F0]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
            <Key className="h-4 w-4" style={{ color: theme.primary }} /> Change Password
          </CardTitle>
          <CardDescription className="text-xs text-[#7F839A]">
            Enter your current password to set a new one (at least 8 characters, with an uppercase
            letter, a lowercase letter and a number).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="current-password" className="text-sm">Current password</Label>
              <Input id="current-password" type="password" value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)} className="h-10" autoComplete="current-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-password" className="text-sm">New password</Label>
              <Input id="new-password" type="password" value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)} className="h-10" autoComplete="new-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password" className="text-sm">Confirm new password</Label>
              <Input id="confirm-password" type="password" value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)} className="h-10" autoComplete="new-password" />
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={handleChangePassword} disabled={changingPassword || !currentPassword || !newPassword || !confirmPassword}
              variant="outline" className="text-sm font-semibold rounded-lg px-5 h-10 border-[#E4E7F0]">
              {changingPassword ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Key className="mr-2 h-4 w-4" />}
              Update password
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Notification preferences shortcut */}
      <Card className="border-[#E4E7F0]">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-[#0E0E23] flex items-center gap-2">
            <Bell className="h-4 w-4" style={{ color: theme.primary }} /> Notification preferences
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-[#7F839A]">
            Choose which alerts reach you by email — applications, interviews, offers and announcements.
          </p>
          <Separator className="my-3 bg-[#EAEDF7]" />
          <Button asChild variant="outline" className="text-sm font-medium rounded-lg border-[#E4E7F0]">
            <Link href="/notifications">Open notification preferences</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
