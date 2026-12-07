'use client'

/**
 * Client helper for the stored-file view routes (resumes, company documents).
 * The browser cannot send Authorization headers inside an <iframe>, so the UI
 * first POSTs to the file route and receives a short-lived view URL instead.
 */

import { apiFetch } from '@/lib/api-client'

export async function requestFileViewUrl(fileRoute: string): Promise<string> {
  const res = await apiFetch(fileRoute, { method: 'POST' })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error || 'Could not open the file')
  if (!data?.url) throw new Error('The server did not return a view link')
  return data.url as string
}

/** Format a byte size for the document lists. */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}
