/**
 * Register API — Enhanced with password strength validation
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { validatePasswordStrength } from '@/lib/auth'
import { sendWelcomeEmailQuietly } from '@/lib/email/welcome'

export async function POST(request: NextRequest) {
  try {
    const { email, password, name, role, companyName, industry, companySize, specialization, phone, location } = await request.json()

    if (!email || !password || !name || !role) {
      return NextResponse.json({ error: 'Email, password, name, and role are required' }, { status: 400 })
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid email address' }, { status: 400 })
    }

    // Validate password strength
    const passwordCheck = validatePasswordStrength(password)
    if (!passwordCheck.isValid) {
      return NextResponse.json({
        error: 'Password does not meet security requirements',
        passwordErrors: passwordCheck.errors,
        passwordStrength: passwordCheck.strength,
        passwordScore: passwordCheck.score,
      }, { status: 400 })
    }

    const result = await dbAdapter.createUser({
      email,
      password,
      name,
      role,
      companyName,
      industry,
      companySize,
      specialization,
      phone,
      location,
    })

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 })
    }

    // Greeting-card welcome email (best effort — never blocks the registration).
    if (result.user?.email) {
      sendWelcomeEmailQuietly(
        { id: result.user.id, name: result.user.name, email: result.user.email, role: result.user.role },
        { loginUrl: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'}/login`, selfRegistered: true },
      )
    }

    return NextResponse.json(
      { user: result.user, message: result.message },
      { status: result.status || 201 }
    )
  } catch (error) {
    console.error('Registration error:', error)
    return NextResponse.json(
      {
        error: 'Unable to process registration. Please try again.',
        details: process.env.NODE_ENV === 'development' ? String(error) : undefined,
      },
      { status: 500 }
    )
  }
}
