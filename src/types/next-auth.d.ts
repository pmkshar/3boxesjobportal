/**
 * Type augmentation for NextAuth (v4) — the portal stores the user's id, role and
 * account state on the JWT/session, so the default types need these extra fields.
 */

import 'next-auth'
import { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface Session {
    user?: DefaultSession['user'] & {
      id?: string
      role?: string
      isActive?: boolean
      emailVerified?: boolean | null
    }
  }

  interface User {
    id?: string
    role?: string
    isActive?: boolean
    emailVerified?: boolean | null
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id?: string
    role?: string
    isActive?: boolean
    emailVerified?: boolean | null
  }
}
