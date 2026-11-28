'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { useAuthStore } from '@/lib/store'
import { notificationsPath } from '@/lib/routes'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Bell, CheckCheck, Inbox, Loader2, RefreshCw } from 'lucide-react'
import { onNewNotification, useNotifications, type NotificationItem } from '@/lib/notification-store'

const SHOWN = 8

const TYPE_DOT: Record<string, string> = {
  info: 'bg-[#014217]',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  error: 'bg-rose-500',
}

/** Only pages of this site may be opened from an alert (same rule as the post-login redirect). */
function safeLink(link: string | null | undefined): string | null {
  if (!link || !link.startsWith('/') || link.startsWith('//') || link.startsWith('/\\')) return null
  return link
}

/**
 * Notification bell for the header of every portal: unread badge, the latest alerts, and a link to
 * the full Notifications screen. Shows a toast when a new alert arrives while the user is on the site.
 */
export function NotificationCenter() {
  const user = useAuthStore((state) => state.user)
  const router = useRouter()
  const pathname = usePathname()
  const { items, unreadCount, loading, refreshing, error, refresh, markRead, markAllRead } = useNotifications()
  const [open, setOpen] = useState(false)
  // Rows opened from the bell are marked read and drop out of this short list.
  const [dismissed, setDismissed] = useState<string[]>([])

  // Admin notifications live at /notifications; other portals under their base path.
  const viewAllPath = user ? notificationsPath(user.role) : '/'
  const visible = items.filter((item) => !dismissed.includes(item.id)).slice(0, SHOWN)

  // Arriving right after an action (apply, schedule, …): pick up its alert on the next page change.
  useEffect(() => {
    refresh()
  }, [pathname, refresh])

  const openItem = useCallback((item: NotificationItem) => {
    setOpen(false)
    setDismissed((previous) => [...previous, item.id])
    void markRead(item.id)
    const link = safeLink(item.link)
    if (link) router.push(link)
    else if (pathname !== viewAllPath) router.push(viewAllPath)
  }, [markRead, router, pathname, viewAllPath])

  useEffect(
    () =>
      onNewNotification((item) => {
        const link = safeLink(item.link)
        toast.message(item.title || 'New notification', {
          description: item.message,
          action: link
            ? { label: 'Open', onClick: () => router.push(link) }
            : { label: 'View', onClick: () => router.push(viewAllPath) },
        })
      }),
    [router, viewAllPath]
  )

  const handleMarkAll = async () => {
    try {
      await markAllRead()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not mark alerts as read')
    }
  }

  const handleRefresh = async () => {
    try {
      await refresh()
    } catch {
      /* the error state under the list reports it */
    }
  }

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setDismissed([]) }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          className="relative flex h-9 w-9 items-center justify-center rounded-lg text-[#66789C] hover:bg-[#F9FAFB] hover:text-[#0f172a] transition-colors"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#014217] text-white text-[10px] font-bold flex items-center justify-center border-2 border-white"
              aria-hidden="true"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-[min(92vw,380px)] p-0 border-[#E4E8EC] rounded-xl shadow-lg">
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#E4E8EC]">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0f172a]">Notifications</p>
            <p className="text-xs text-[#66789C]">{unreadCount > 0 ? `${unreadCount} unread` : 'You are up to date'}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="h-8 w-8 text-[#66789C]" aria-label="Refresh notifications" onClick={handleRefresh}>
              {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-[#66789C]" aria-label="Mark all as read" onClick={handleMarkAll} disabled={unreadCount === 0}>
              <CheckCheck className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="max-h-[min(60vh,420px)] overflow-y-auto">
          {loading ? (
            <p className="px-4 py-8 text-center text-sm text-[#66789C]">Loading notifications…</p>
          ) : error && visible.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-rose-600">{error}</p>
          ) : visible.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <Inbox className="mx-auto mb-2 h-8 w-8 text-gray-300" />
              <p className="text-sm text-[#0f172a]">No notifications yet</p>
              <p className="mt-1 text-xs text-[#66789C]">Application updates, interviews and offers will show up here.</p>
            </div>
          ) : (
            <ul>
              {visible.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[#F9FAFB] transition-colors ${
                      item.isRead ? '' : 'bg-[#014217]/[0.04]'
                    }`}
                  >
                    <span
                      className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                        item.isRead ? 'border border-[#E4E8EC] bg-transparent' : TYPE_DOT[item.type] || TYPE_DOT.info
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-[#0f172a] truncate">{item.title}</span>
                      <span className="block text-xs text-[#66789C] line-clamp-2">{item.message}</span>
                      <span className="mt-1 block text-[11px] text-[#66789C]">
                        {item.createdAt ? formatDistanceToNow(new Date(item.createdAt), { addSuffix: true }) : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {error && visible.length > 0 && <p className="px-4 py-2 text-xs text-rose-600">{error}</p>}
        </div>

        <div className="p-2 border-t border-[#E4E8EC]">
          <Button
            variant="ghost"
            className="w-full text-sm font-medium text-[#014217] hover:bg-[#014217]/10"
            onClick={() => { setOpen(false); if (pathname !== viewAllPath) router.push(viewAllPath) }}
          >
            View all notifications
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
