/**
 * Register API — Enhanced with password strength validation
 */

import { NextRequest, NextResponse } from 'next/server'
import { dbAdapter } from '@/lib/db-adapter'
import { validatePasswordStrength } from '@/lib/auth'
import { isEmailConfigured, sendEmail } from '@/lib/email/sender'
import { generateOtp, storeVerificationToken, secondsSinceLastToken } from '@/lib/verification-tokens'
import { withUserVerificationColumns } from '@/lib/db-selfheal'
import { audit, auditIpFromRequest, auditUserAgentFromRequest } from '@/lib/audit'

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

    // Email confirmation with OTP: new self-registered accounts must confirm their
    // address before the first login. The welcome email is sent after confirmation
    // (in /api/auth/verify-email). If no email provider is configured we do not lock
    // the account — the welcome email flow of before applies.
    let requiresEmailVerification = false
    if (result.user?.email && (await isEmailConfigured())) {
      const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://3boxesjobs.com'
      const identifier = `emailotp:${result.user.id}`
      const code = generateOtp()
      try {
        await withUserVerificationColumns(async () => {
          await dbAdapter.updateUser(result.user.id, { emailOtpRequired: true })
        })
        await storeVerificationToken(identifier, code, 10)
        const html = `
          <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;background:#fff;border:1px solid #e0e6f7;border-radius:12px;overflow:hidden">
            <div style="background:#05264e;padding:24px 32px"><h1 style="color:#fff;font-size:20px;margin:0">Confirm your email</h1></div>
            <div style="padding:28px 32px;color:#334155;font-size:14px;line-height:1.6">
              <p>Hi ${result.user.name},</p>
              <p>Welcome to 3 Boxes Jobs! Use this one-time code to confirm your email address. It is valid for <strong>10 minutes</strong>.</p>
              <p style="margin:24px 0;text-align:center">
                <span style="display:inline-block;background:#eff2fb;border:1px solid #e0e6f7;border-radius:10px;padding:14px 28px;font-size:30px;font-weight:bold;letter-spacing:8px;color:#05264e">${code}</span>
              </p>
              <p style="color:#66789C">Did not sign up? You can safely ignore this email.</p>
            </div>
            <div style="background:#eff2fb;padding:16px 32px;color:#66789C;font-size:12px">3 Boxes Jobs — Find Opportunity. Build Tomorrow.</div>
          </div>`
        const sent = await sendEmail({
          to: result.user.email,
          subject: `Your 3 Boxes Jobs verification code: ${code}`,
          html,
        })
        requiresEmailVerification = sent.success
        if (!sent.success) {
          // Email failed — do not strand the account behind a code it can never receive.
          await withUserVerificationColumns(async () => {
            await dbAdapter.updateUser(result.user.id, { emailOtpRequired: false })
          })
        }
      } catch (verificationError) {
        console.error('Registration email verification failed:', verificationError)
        requiresEmailVerification = false
      }
    }

    audit({
      actorEmail: result.user?.email ?? null, actorName: result.user?.name ?? null, actorRole: result.user?.role ?? null,
      action: 'REGISTER', entityType: 'user',
      entityLabel: `New ${result.user?.role ?? 'user'} account registered`,
      ip: auditIpFromRequest(request), userAgent: auditUserAgentFromRequest(request),
    })
    return NextResponse.json(
      {
        user: result.user,
        message: requiresEmailVerification
          ? 'Account created! We sent a 6-digit confirmation code to your email.'
          : result.message,
        requiresEmailVerification,
      },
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
