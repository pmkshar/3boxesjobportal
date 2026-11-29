/**
 * NextAuth.js Configuration
 *
 * Providers:
 * - CredentialsProvider (email/password — bridges to existing bcrypt auth)
 * - GoogleProvider (OAuth)
 * - LinkedInProvider (OAuth)
 * - AzureADProvider (Microsoft OAuth)
 *
 * Strategy: JWT (with PrismaAdapter for account linking & user management)
 * Callbacks: jwt (add role/id), session (expose role/id)
 */

import NextAuth, { type NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import GoogleProvider from 'next-auth/providers/google'
import LinkedInProvider from 'next-auth/providers/linkedin'
import AzureADProvider from 'next-auth/providers/azure-ad'
import { PrismaAdapter } from '@next-auth/prisma-adapter'
import { db } from '@/lib/db'
import { verifyPasswordSmart } from '@/lib/auth'

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(db),

  // JWT strategy — session data is stored in the JWT, not the database
  session: {
    strategy: 'jwt',
    maxAge: 24 * 60 * 60, // 24 hours
  },

  // Custom sign-in page path
  pages: {
    signIn: '/login',
    error: '/login',
  },

  providers: [
    // ─── Credentials Provider (Email/Password) ──────────────────────
    CredentialsProvider({
      id: 'credentials',
      name: 'Email & Password',
      credentials: {
        email: { label: 'Email', type: 'email', placeholder: 'you@example.com' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error('Email and password are required')
        }

        // Look up user in the database
        const user = await db.user.findUnique({
          where: { email: credentials.email },
        })

        if (!user) {
          throw new Error('No account found with this email address')
        }

        // Check if account is active
        if (!user.isActive) {
          throw new Error('Your account has been deactivated. Please contact support.')
        }

        // Check account lockout
        if (user.lockedUntil && new Date(user.lockedUntil) > new Date()) {
          const remainingMin = Math.ceil(
            (new Date(user.lockedUntil).getTime() - Date.now()) / 60000
          )
          throw new Error(`Account is locked. Please try again in ${remainingMin} minutes.`)
        }

        // Verify password (supports both bcrypt and legacy SHA-256)
        if (!user.password || !(await verifyPasswordSmart(credentials.password, user.password))) {
          // Increment failed login attempts
          const newFailedAttempts = user.failedLoginAttempts + 1
          const updateData: Record<string, unknown> = {
            failedLoginAttempts: newFailedAttempts,
          }
          // Lock after 5 failed attempts
          if (newFailedAttempts >= 5) {
            updateData.lockedUntil = new Date(Date.now() + 15 * 60 * 1000)
          }
          await db.user.update({
            where: { id: user.id },
            data: updateData,
          })
          throw new Error('Invalid email or password')
        }

        // Reset failed attempts on success and update last login
        await db.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
          },
        })

        // Return user object (must include id)
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          avatar: user.avatar,
          phone: user.phone,
          isActive: user.isActive,
          emailVerified: user.emailVerified,
        }
      },
    }),

    // ─── Google OAuth ──────────────────────────────────────────────
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID ?? '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      allowDangerousEmailAccountLinking: true,
    }),

    // ─── LinkedIn OAuth ────────────────────────────────────────────
    LinkedInProvider({
      clientId: process.env.LINKEDIN_CLIENT_ID ?? '',
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET ?? '',
      allowDangerousEmailAccountLinking: true,
    }),

    // ─── Microsoft Azure AD OAuth ──────────────────────────────────
    AzureADProvider({
      clientId: process.env.AZURE_AD_CLIENT_ID ?? '',
      clientSecret: process.env.AZURE_AD_CLIENT_SECRET ?? '',
      tenantId: 'common', // Supports personal Microsoft accounts + work/school
      allowDangerousEmailAccountLinking: true,
    }),
  ],

  // ─── Callbacks ──────────────────────────────────────────────────
  callbacks: {
    /**
     * JWT callback — runs on every sign-in and token refresh.
     * We add user role and id to the JWT payload.
     */
    async jwt({ token, user, account, profile }) {
      // On initial sign-in, `user` is provided
      if (user) {
        token.id = user.id
        token.role = (user as unknown as { role?: string }).role ?? 'JOB_SEEKER'
        token.isActive = (user as unknown as { isActive?: boolean }).isActive ?? true
        token.emailVerified = (user as unknown as { emailVerified?: boolean | null }).emailVerified ?? false
      }

      // For OAuth providers, ensure role is set from the database
      // (OAuth doesn't return our custom role field)
      if (account?.provider && account.provider !== 'credentials' && token.email) {
        const dbUser = await db.user.findUnique({
          where: { email: token.email as string },
        })
        if (dbUser) {
          token.id = dbUser.id
          token.role = dbUser.role
          token.isActive = dbUser.isActive
          token.emailVerified = dbUser.emailVerified
        }
      }

      return token
    },

    /**
     * Session callback — runs on every session check.
     * Expose role, id, and other custom fields from the JWT to the client.
     */
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string
        session.user.role = token.role as string
        session.user.isActive = token.isActive as boolean
        session.user.emailVerified = token.emailVerified as boolean
      }
      return session
    },

    /**
     * SignIn callback — controls whether a user is allowed to sign in.
     * For OAuth providers, auto-create user with default role if not existing.
     */
    async signIn({ user, account, profile }) {
      if (account?.provider === 'credentials') {
        return true
      }

      // For OAuth providers, ensure user exists in our DB with proper fields
      if (user.email && account?.provider !== 'credentials') {
        const existingUser = await db.user.findUnique({
          where: { email: user.email },
        })

        if (!existingUser) {
          // Auto-create user with default role for OAuth sign-ups
          // They can complete their profile later
          await db.user.create({
            data: {
              email: user.email,
              name: user.name ?? user.email.split('@')[0],
              password: '', // OAuth users don't need a password
              role: 'JOB_SEEKER',
              avatar: user.image ?? null,
              isActive: true,
              emailVerified: true, // OAuth emails are verified by the provider
            },
          })
        } else if (!existingUser.isActive) {
          // Block inactive users
          return false
        }
      }

      return true
    },
  },

  // ─── Events ─────────────────────────────────────────────────────
  events: {
    async signIn({ user }) {
      // Update last login timestamp
      if (user?.email) {
        try {
          await db.user.updateMany({
            where: { email: user.email },
            data: { lastLoginAt: new Date() },
          })
        } catch {
          // Non-critical — don't block sign-in
        }
      }
    },
  },

  // Enable debug in development
  debug: process.env.NODE_ENV === 'development',
}

const handler = NextAuth(authOptions)

export { handler as GET, handler as POST }
