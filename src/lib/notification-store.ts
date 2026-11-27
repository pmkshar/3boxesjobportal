'use client'

/**
 * Client-side store for the signed-in user's in-app alerts.
 *
 * One poller per browser tab (every 60 seconds while the tab is visible) feeds the bell in the
 * header and the Notifications screen, however many components subscribe. Reads and writes always
 * go through /api/notifications, which scopes everything to the bearer token's user.
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { useAuthStore } from './store'
import { apiErrorMessage, apiJson } from './api-client'

export interface NotificationItem {
  id: string
  title: string
  message: string
  type: string
  isRead: boolean
  link: string | null
  createdAt: string
}

export interface NotificationSnapshot {
  /** Id of the user the list belongs to (null when signed out). */
  userId: string | null
  items: NotificationItem[]
  unreadCount: number
  total: number
  loading: boolean
  refreshing: boolean
  error: string | null
  /** Timestamp of the last successful load (0 before the first one). */
  loadedAt: number
}

type NewAlertListener = (item: NotificationItem) => void

const POLL_MS = 60_000
const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50

function emptySnapshot(userId: string | null = null): NotificationSnapshot {
  return { userId, items: [], unreadCount: 0, total: 0, loading: false, refreshing: false, error: null, loadedAt: 0 }
}

let snapshot: NotificationSnapshot = emptySnapshot()
const listeners = new Set<() => void>()
const newAlertListeners = new Set<NewAlertListener>()
let timer: ReturnType<typeof setInterval> | null = null
let inflight: Promise<void> | null = null
/** Ids already shown to this user; an unread alert outside this set has just arrived. */
let knownIds = new Set<string>()

function getSnapshot(): NotificationSnapshot {
  return snapshot
}

function update(patch: Partial<NotificationSnapshot>) {
  snapshot = { ...snapshot, ...patch }
  for (const listener of listeners) listener()
}

function signedInUserId(): string | null {
  return useAuthStore.getState().user?.id ?? null
}

function normalizeItems(value: unknown): NotificationItem[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      id: String(item.id ?? ''),
      title: String(item.title ?? ''),
      message: String(item.message ?? ''),
      type: String(item.type ?? 'info'),
      isRead: item.isRead === true,
      link: typeof item.link === 'string' ? item.link : null,
      createdAt: String(item.createdAt ?? ''),
    }))
    .filter((item) => item.id)
}

/** Loads the first page of alerts; `force` skips the throttle used by repeated mount calls. */
export function loadNotifications(options: { force?: boolean } = {}): Promise<void> {
  const userId = signedInUserId()
  if (!userId) return Promise.resolve()
  if (inflight) return inflight
  if (!options.force && snapshot.userId === userId && snapshot.loadedAt > 0 && Date.now() - snapshot.loadedAt < 10_000) {
    return Promise.resolve()
  }

  const isFirstLoad = snapshot.userId !== userId || snapshot.loadedAt === 0
  if (snapshot.userId !== userId) {
    knownIds = new Set()
    snapshot = emptySnapshot(userId)
  }
  // Keep rows the user already loaded with "Load more"; the API caps a page at 50.
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(PAGE_SIZE, snapshot.items.length))
  update({ loading: isFirstLoad, refreshing: true })

  inflight = (async () => {
    try {
      const data = await apiJson<{ notifications?: unknown; unreadCount?: number; total?: number }>(
        `/api/notifications?limit=${limit}&offset=0`
      )
      const items = normalizeItems(data.notifications)
      const unreadCount = typeof data.unreadCount === 'number' ? data.unreadCount : items.filter((item) => !item.isRead).length
      const arrived = isFirstLoad ? [] : items.filter((item) => !item.isRead && !knownIds.has(item.id))
      if (knownIds.size > 5000) knownIds = new Set()
      for (const item of items) knownIds.add(item.id)
      update({
        items,
        unreadCount,
        total: typeof data.total === 'number' ? data.total : items.length,
        error: null,
        loadedAt: Date.now(),
      })
      // Announce new alerts oldest-first so the newest is the last toast shown.
      for (const item of arrived.reverse()) {
        for (const listener of newAlertListeners) listener(item)
      }
    } catch (error) {
      // The last list stays on screen; a failed poll must not clear the unread badge.
      update({ error: apiErrorMessage(error, 'Could not refresh notifications') })
    } finally {
      update({ loading: false, refreshing: false })
      inflight = null
    }
  })()
  return inflight
}

/** Appends the next page to the list. */
export async function loadMoreNotifications(): Promise<void> {
  const offset = snapshot.items.length
  if (snapshot.userId === null || offset >= snapshot.total) return
  const data = await apiJson<{ notifications?: unknown; unreadCount?: number; total?: number }>(
    `/api/notifications?limit=${PAGE_SIZE}&offset=${offset}`
  )
  const more = normalizeItems(data.notifications)
  const seen = new Set(snapshot.items.map((item) => item.id))
  for (const item of more) knownIds.add(item.id)
  update({
    items: [...snapshot.items, ...more.filter((item) => !seen.has(item.id))],
    total: typeof data.total === 'number' ? data.total : snapshot.total,
  })
}

async function send(action: 'PUT' | 'DELETE', body: Record<string, unknown>): Promise<Record<string, unknown>> {
  return apiJson<Record<string, unknown>>('/api/notifications', { method: action, body: JSON.stringify(body) })
}

function adjust(patch: Partial<NotificationItem>, matches: (item: NotificationItem) => boolean) {
  // The list may hold only the first page, so the badge is changed by the number of rows that
  // actually flip to read instead of being recounted from the visible rows.
  const flipped = snapshot.items.filter((item) => matches(item) && !item.isRead && patch.isRead === true).length
  update({
    items: snapshot.items.map((item) => (matches(item) ? { ...item, ...patch } : item)),
    unreadCount: Math.max(0, snapshot.unreadCount - flipped),
  })
}

async function write(action: 'PUT' | 'DELETE', body: Record<string, unknown>): Promise<void> {
  try {
    await send(action, body)
  } finally {
    // Reload even after a failure so the screen shows what the server really holds.
    await loadNotifications({ force: true })
  }
}

export function markNotificationRead(id: string): Promise<void> {
  adjust({ isRead: true }, (item) => item.id === id)
  return write('PUT', { id })
}

export function markAllNotificationsRead(): Promise<void> {
  adjust({ isRead: true }, () => true)
  return write('PUT', { all: true })
}

export function removeNotification(id: string): Promise<void> {
  const target = snapshot.items.find((item) => item.id === id)
  update({
    items: snapshot.items.filter((item) => item.id !== id),
    total: Math.max(0, snapshot.total - 1),
    unreadCount: Math.max(0, snapshot.unreadCount - (target && !target.isRead ? 1 : 0)),
  })
  return write('DELETE', { id })
}

export function clearReadNotifications(): Promise<void> {
  update({ items: snapshot.items.filter((item) => !item.isRead) })
  return write('DELETE', { read: true })
}

export function removeAllNotifications(): Promise<void> {
  update({ items: [], total: 0, unreadCount: 0 })
  return write('DELETE', { all: true })
}

/** Called for every alert that arrives while the user is on the site. Returns an unsubscribe function. */
export function onNewNotification(listener: NewAlertListener): () => void {
  newAlertListeners.add(listener)
  return () => {
    newAlertListeners.delete(listener)
  }
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') void loadNotifications({ force: true })
}

function startPolling() {
  if (timer) return
  timer = setInterval(() => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void loadNotifications({ force: true })
    }
  }, POLL_MS)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
}

function stopPolling() {
  if (timer) clearInterval(timer)
  timer = null
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  startPolling()
  void loadNotifications()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stopPolling()
  }
}

// Signing out or switching accounts must never show the previous user's alerts.
useAuthStore.subscribe((state, previous) => {
  if (state.user?.id === previous.user?.id) return
  knownIds = new Set()
  snapshot = emptySnapshot(state.user?.id ?? null)
  for (const listener of listeners) listener()
})

export function useNotifications() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const refresh = useCallback(() => loadNotifications({ force: true }), [])
  return useMemo(
    () => ({
      ...current,
      hasMore: current.items.length < current.total,
      refresh,
      loadMore: loadMoreNotifications,
      markRead: markNotificationRead,
      markAllRead: markAllNotificationsRead,
      remove: removeNotification,
      clearRead: clearReadNotifications,
      removeAll: removeAllNotifications,
    }),
    [current, refresh]
  )
}
