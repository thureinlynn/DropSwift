import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, Package } from 'lucide-react';
import { useI18n } from '../../i18n/translations';
import type { Facility, PackageBooking, PackageStatus } from '../../types/domain';
import { formatDateTime } from '../../utils/cargoLogic';

const ADMIN_READ_STORAGE_PREFIX = 'dropswift_admin_notif_read_v1_';

function loadReadBookingIds(adminId: string): Set<string> {
  try {
    const raw = window.localStorage.getItem(`${ADMIN_READ_STORAGE_PREFIX}${adminId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveReadBookingIds(adminId: string, ids: Set<string>): void {
  try {
    window.localStorage.setItem(
      `${ADMIN_READ_STORAGE_PREFIX}${adminId}`,
      JSON.stringify(Array.from(ids).slice(-300)),
    );
  } catch {
    // ignore storage errors
  }
}

const STATUS_DOT_COLOR: Record<PackageStatus, string> = {
  booked: 'bg-amber-500',
  received: 'bg-[#0A7EA4]',
  in_transit: 'bg-[#F26430]',
  ready_for_pickup: 'bg-teal-500',
  delivered: 'bg-emerald-500',
  cancelled: 'bg-rose-500',
};

interface AdminNotificationBellProps {
  adminId: string;
  bookings: PackageBooking[];
  facilitiesById: Record<string, Facility>;
  onSelectBooking: (trackingCode: string) => void;
}

export function AdminNotificationBell({
  adminId,
  bookings,
  facilitiesById,
  onSelectBooking,
}: AdminNotificationBellProps) {
  const { packageStatusLabel } = useI18n();
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadBookingIds(adminId));
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setReadIds(loadReadBookingIds(adminId));
  }, [adminId]);

  const sortedBookings = useMemo(
    () =>
      [...bookings]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 30),
    [bookings],
  );

  const unreadCount = useMemo(
    () => sortedBookings.reduce((acc, b) => acc + (readIds.has(b.id) ? 0 : 1), 0),
    [sortedBookings, readIds],
  );

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const markAsRead = (ids: string[]) => {
    if (!ids.length) return;
    setReadIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) next.add(id);
      saveReadBookingIds(adminId, next);
      return next;
    });
  };

  const handleMarkAllRead = () => {
    markAsRead(sortedBookings.map((b) => b.id));
  };

  const handleItemClick = (booking: PackageBooking) => {
    markAsRead([booking.id]);
    setOpen(false);
    onSelectBooking(booking.trackingCode);
  };

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `Booking notifications (${unreadCount} new)` : 'Booking notifications'}
        aria-expanded={open}
        aria-haspopup="true"
        data-testid="admin-notification-bell"
        className="pressable relative flex h-[34px] w-[34px] items-center justify-center rounded-full border border-[#0B3C5D]/15 bg-[#E9F5FA] text-[#0B3C5D] hover:bg-[#D4ECF5] focus-visible:outline-2 focus-visible:outline-[#0A7EA4] dark:border-sky-300/20 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60"
      >
        <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            data-testid="admin-notification-badge"
            className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold leading-none text-white ring-2 ring-white tabular-nums dark:ring-[#0B1C2D]"
          >
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Booking notifications"
          className="animate-card-in fixed top-16 right-3 z-50 w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-[#0B3C5D]/12 bg-white shadow-[0_18px_46px_rgba(11,60,93,0.18)] dark:border-sky-300/20 dark:bg-[#0D2134] dark:shadow-[0_18px_46px_rgba(0,0,0,0.55)] md:absolute md:top-full md:right-0 md:mt-2 md:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-sky-300/10">
            <div className="min-w-0">
              <p className="font-display text-sm font-extrabold text-[#0B3C5D] dark:text-white">
                Booking Notifications
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {unreadCount > 0
                  ? `${unreadCount} unread booking${unreadCount === 1 ? '' : 's'}`
                  : 'All caught up'}
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="pressable inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-bold text-[#0A7EA4] hover:bg-[#E9F5FA] dark:text-sky-300 dark:hover:bg-sky-950/60"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Mark all read
              </button>
            )}
          </div>

          {sortedBookings.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-[#112A42] dark:text-slate-500">
                <Package className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="mt-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                No bookings yet
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                New customer and proxy bookings will appear here instantly.
              </p>
            </div>
          ) : (
            <ul className="max-h-[60dvh] divide-y divide-slate-100 overflow-y-auto dark:divide-sky-300/10">
              {sortedBookings.map((booking) => {
                const isUnread = !readIds.has(booking.id);
                const fac = facilitiesById[booking.facilityId];
                return (
                  <li key={booking.id}>
                    <button
                      type="button"
                      onClick={() => handleItemClick(booking)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#112A42] ${
                        isUnread ? 'bg-[#E9F5FA]/45 dark:bg-sky-950/30' : ''
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT_COLOR[booking.status]}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-xs font-bold text-[#0B3C5D] dark:text-sky-200">
                            {booking.trackingCode}
                          </span>
                          <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">
                            {formatDateTime(booking.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {booking.recipientName}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            {' '}
                            · {fac?.city || fac?.code || 'Hub'}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {packageStatusLabel(booking.status)} · {booking.items.length}{' '}
                          {booking.items.length === 1 ? 'item' : 'items'}
                          {booking.bookingSource && booking.bookingSource !== 'app'
                            ? ` · ${booking.bookingSource.replace('_', ' ')}`
                            : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 self-center">
                        {isUnread && (
                          <span
                            className="h-2 w-2 rounded-full bg-red-600"
                            aria-label="Unread"
                          />
                        )}
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
