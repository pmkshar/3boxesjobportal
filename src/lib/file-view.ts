/**
 * Short-lived view tokens for stored files (resumes, company documents).
 *
 * Browsers cannot send an Authorization header when rendering an <iframe> or
 * opening a document in a new tab, so the file routes also accept a `?t=`
 * token. The token is a 5-minute JWT naming the exact file record and the
 * user it was issued to — it cannot be reused for other files or after it
 * expires.
 */

import { SignJWT, jwtVerify } from 'jose'

const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || '3boxes-jobs-secret-key-change-in-production'
)

const FILE_TOKEN_MINUTES = 5

export type FileViewKind = 'resume' | 'company-doc'

export interface FileViewClaims {
  kind: FileViewKind
  fileId: string
  issuedTo: string
  type: 'file-view'
}

export async function issueFileViewToken(kind: FileViewKind, fileId: string, issuedTo: string): Promise<string> {
  return new SignJWT({ kind, fileId, issuedTo, type: 'file-view' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${FILE_TOKEN_MINUTES}m`)
    .sign(JWT_SECRET)
}

export async function verifyFileViewToken(token: string, kind: FileViewKind, fileId: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET)
    const claims = payload as unknown as FileViewClaims
    if (claims.type !== 'file-view' || claims.kind !== kind || claims.fileId !== fileId) return null
    return claims.issuedTo
  } catch {
    return null
  }
}
