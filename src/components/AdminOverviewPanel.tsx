import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  DatabaseBackup,
  Edit3,
  Package,
  Plane,
  PlaneTakeoff,
  Plus,
  Scale,
  Send,
} from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { CopyButton } from './CopyButton';
import { CountryFlag } from './CountryFlag';
import { AdminExchangeRatesPanel } from './admin/AdminExchangeRatesPanel';
import type { CurrencyCode, Facility, PackageBooking, PackageStatus, ShipmentTrip } from '../types/domain';
import {
  buildCalendarMonthGrid,
  formatShortDate,
  getFacilityCompletenessIssues,
  getMonthTripSummary,
  getTripBookingCounts,
  getTripLifecycleAction,
  groupTripsByDateKey,
  parseDateKey,
  shiftCalendarMonth,
  splitAddressLines,
  toDateKey,
} from '../utils/cargoLogic';
import { formatMoney } from '../utils/currency';

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_MY = ['တနင်္ဂ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓ', 'ကြာသ', 'သောကြာ', 'စနေ'];
const ADMIN_COLLAPSE_KEY = 'dropswift_admin_cal_collapsed_v1';
const SWIPE_THRESHOLD_PX = 48;

function readAdminCalCollapsed(): boolean {
  try {
    return window.localStorage.getItem(ADMIN_COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

interface AdminOverviewPanelProps {
  facilities: Facility[];
  facilitiesById: Record<string, Facility>;
  sortedTrips: ShipmentTrip[];
  bookings: PackageBooking[];
  metrics: {
    activeTrips: number;
    bookedCount: number;
    receivedCount: number;
    inTransitCount: number;
  };
  seedingCatalog: boolean;
  onSeedInitialCatalog: () => void;
  onOpenProxyBooking: () => void;
  onOpenDataBackup?: () => void;
  onOpenNewFacility: () => void;
  onEditFacility: (facility: Facility) => void;
  onOpenNewTrip: (dateKey?: string) => void;
  onEditTrip: (trip: ShipmentTrip) => void;
  onDuplicateTrip: (trip: ShipmentTrip) => void;
  onBulkDispatch: (trip: ShipmentTrip) => void;
  onBulkArrive: (trip: ShipmentTrip) => void;
  onNavigateTab: (tab: 'pos' | 'facilities' | 'trips' | 'bookings') => void;
  onOpenBookingsFilter: (opts: { status?: 'all' | PackageStatus; search?: string }) => void;
  fxRates: Record<Exclude<CurrencyCode, 'MMK'>, number>;
  onSaveFxRate: (currency: Exclude<CurrencyCode, 'MMK'>, rate: number) => Promise<void>;
  onSaveAllFxRates: (
    rates: Record<Exclude<CurrencyCode, 'MMK'>, number>,
  ) => Promise<{ ok: boolean; error?: string }>;
  fxHighlighted?: boolean;
  onRatesConfirmed?: () => void;
  onToast?: (msg: string) => void;
}

export function AdminOverviewPanel({
  facilities,
  facilitiesById,
  sortedTrips,
  bookings,
  metrics,
  seedingCatalog,
  onSeedInitialCatalog,
  onOpenProxyBooking,
  onOpenDataBackup,
  onOpenNewFacility,
  onEditFacility,
  onOpenNewTrip,
  onEditTrip,
  onDuplicateTrip,
  onBulkDispatch,
  onBulkArrive,
  onNavigateTab,
  onOpenBookingsFilter,
  fxRates,
  onSaveFxRate,
  onSaveAllFxRates,
  fxHighlighted = false,
  onRatesConfirmed,
  onToast,
}: AdminOverviewPanelProps) {
  const { t, language, regionLabel, tripStatusLabel } = useI18n();

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);

  const [hubFilter, setHubFilter] = useState<string>('ALL');

  const filteredTrips = useMemo(() => {
    if (hubFilter === 'ALL') return sortedTrips;
    return sortedTrips.filter((trip) => trip.facilityId === hubFilter);
  }, [sortedTrips, hubFilter]);

  const tripsByDate = useMemo(() => groupTripsByDateKey(filteredTrips), [filteredTrips]);

  const nextUpcomingTrip = useMemo(() => {
    return (
      filteredTrips.find(
        (trip) => trip.status !== 'departed' && trip.status !== 'arrived',
      ) ?? null
    );
  }, [filteredTrips]);

  const initialAnchorKey = useMemo(() => {
    if (nextUpcomingTrip) return toDateKey(nextUpcomingTrip.departureDate);
    const firstKey = Object.keys(tripsByDate).sort()[0];
    return firstKey || todayKey;
  }, [nextUpcomingTrip, tripsByDate, todayKey]);

  const initialDate = parseDateKey(initialAnchorKey) ?? today;
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(initialAnchorKey);
  const [slideDir, setSlideDir] = useState<'none' | 'next' | 'prev'>('none');
  const [animSeq, setAnimSeq] = useState(0);
  const [calCollapsed, setCalCollapsed] = useState<boolean>(() => readAdminCalCollapsed());

  const swipeStartRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const toggleCalCollapsed = () => {
    setCalCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(ADMIN_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleCalTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, active: true };
  };

  const handleCalTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current.active) return;
    swipeStartRef.current.active = false;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - swipeStartRef.current.x;
    const dy = touch.clientY - swipeStartRef.current.y;
    if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
      handleStepMonth(dx < 0 ? 1 : -1);
    }
  };

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const monthSummary = useMemo(
    () => getMonthTripSummary(tripsByDate, viewYear, viewMonth),
    [tripsByDate, viewYear, viewMonth],
  );

  const selectedTrips = useMemo(
    () => tripsByDate[selectedDateKey] ?? [],
    [tripsByDate, selectedDateKey],
  );

  const monthLabel = useMemo(() => {
    return new Intl.DateTimeFormat(language === 'my' ? 'my-MM' : 'en-US', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(viewYear, viewMonth, 1));
  }, [viewYear, viewMonth, language]);

  const selectedDateFormatted = useMemo(() => {
    const parsed = parseDateKey(selectedDateKey);
    if (!parsed) return selectedDateKey;
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(parsed);
  }, [selectedDateKey]);

  const weekdays = language === 'my' ? WEEKDAYS_MY : WEEKDAYS_EN;

  const isViewingAnchorMonth =
    nextUpcomingTrip &&
    (() => {
      const d = parseDateKey(toDateKey(nextUpcomingTrip.departureDate));
      return d && d.getFullYear() === viewYear && d.getMonth() === viewMonth;
    })();

  const pendingWeighInCount = useMemo(
    () => bookings.filter((b) => b.status === 'booked').length,
    [bookings],
  );

  const facilityIssues = useMemo(() => {
    return facilities
      .map((fac) => ({ fac, issues: getFacilityCompletenessIssues(fac) }))
      .filter((entry) => entry.issues.missingAddress || entry.issues.missingPickup);
  }, [facilities]);

  const activeFlowTrips = useMemo(
    () => sortedTrips.filter((trip) => trip.status !== 'arrived'),
    [sortedTrips],
  );

  const readyToDispatchTrips = useMemo(() => {
    return activeFlowTrips
      .map((trip) => ({ trip, counts: getTripBookingCounts(bookings, trip.id) }))
      .sort((a, b) => {
        const aInFlight = a.trip.status === 'departed' ? 1 : 0;
        const bInFlight = b.trip.status === 'departed' ? 1 : 0;
        if (aInFlight !== bInFlight) return bInFlight - aInFlight;
        return b.counts.received - a.counts.received;
      });
  }, [activeFlowTrips, bookings]);

  const handleStepMonth = (delta: number) => {
    const next = shiftCalendarMonth(viewYear, viewMonth, delta);
    setSlideDir(delta > 0 ? 'next' : 'prev');
    setAnimSeq((n) => n + 1);
    setViewYear(next.year);
    setViewMonth(next.monthIndex);
  };

  const handleJumpToTrip = (trip: ShipmentTrip) => {
    const key = toDateKey(trip.departureDate);
    const d = parseDateKey(key);
    if (!d) return;
    const isForward = d.getFullYear() * 12 + d.getMonth() >= viewYear * 12 + viewMonth;
    setSlideDir(isForward ? 'next' : 'prev');
    setAnimSeq((n) => n + 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDateKey(key);
  };

  const handleJumpToday = () => {
    const isForward = today.getFullYear() * 12 + today.getMonth() >= viewYear * 12 + viewMonth;
    setSlideDir(isForward ? 'next' : 'prev');
    setAnimSeq((n) => n + 1);
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDateKey(todayKey);
  };

  const handleHubFilterChange = (nextHubId: string) => {
    setHubFilter(nextHubId);
    const matching =
      nextHubId === 'ALL'
        ? sortedTrips
        : sortedTrips.filter((trip) => trip.facilityId === nextHubId);
    const nextMatch = matching.find(
      (trip) => trip.status !== 'departed' && trip.status !== 'arrived',
    );
    if (nextMatch) {
      handleJumpToTrip(nextMatch);
    }
  };

  const hasAttentionItems = pendingWeighInCount > 0 || facilityIssues.length > 0;

  return (
    <div className="space-y-5">
      {/* Command Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-[#0B3C5D] dark:text-slate-100">
            {t('adminActionCenterTitle')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('adminActionCenterSub')}
          </p>
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={onOpenProxyBooking}
            className="pressable inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3.5 text-xs font-bold text-white shadow-xs hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788] sm:whitespace-nowrap"
          >
            {t('newBookingOnBehalf')}
          </button>
          {onOpenDataBackup && (
            <button
              type="button"
              onClick={onOpenDataBackup}
              data-testid="admin-overview-data-backup-btn"
              className="pressable inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100 dark:hover:bg-[#122C44] sm:whitespace-nowrap"
            >
              <DatabaseBackup className="h-4 w-4 shrink-0 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
              <span>{t('dataBackupBtn')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewFacility}
            className="pressable inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100 dark:hover:bg-[#122C44] sm:whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('addFacility')}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNewTrip()}
            className="pressable inline-flex min-h-[40px] max-w-full items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white shadow-xs hover:bg-[#DC501F] sm:whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('addTrip')}</span>
          </button>
        </div>
      </div>

      {/* Empty DB Starter Banner */}
      {facilities.length === 0 && sortedTrips.length === 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#0A7EA4]/25 bg-[#E9F5FA]/70 p-4 dark:border-sky-300/20 dark:bg-[#0B2338]">
          <div>
            <h2 className="text-sm font-bold text-[#0B3C5D] dark:text-white">
              Your Firestore database is empty
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              Load the default origin hubs (US, EU, JP, KR, SG, CN, TH) and sample air cargo trips to get started.
            </p>
          </div>
          <button
            type="button"
            disabled={seedingCatalog}
            onClick={onSeedInitialCatalog}
            className="pressable inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#0B3C5D] px-4 text-xs font-bold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {seedingCatalog ? 'Loading…' : 'Load Default Hubs & Trips'}
          </button>
        </section>
      )}

      {/* Actionable KPI Row — click any tile to jump directly to filtered queue */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[
          {
            label: t('activeTrips'),
            value: metrics.activeTrips,
            accent: 'border-t-[#0B3C5D] dark:border-t-[#38BDF8]',
            num: 'text-[#0B3C5D] dark:text-[#7DD3FC]',
            iconBg: 'bg-[#0B3C5D]/8 dark:bg-sky-400/12',
            Icon: PlaneTakeoff,
            onClick: () => onNavigateTab('trips'),
          },
          {
            label: t('awaitingDropoff'),
            value: metrics.bookedCount,
            accent: 'border-t-[#0A7EA4]',
            num: 'text-[#0A7EA4] dark:text-[#38BDF8]',
            iconBg: 'bg-[#0A7EA4]/10 dark:bg-sky-400/12',
            Icon: Package,
            onClick: () => onOpenBookingsFilter({ status: 'booked', search: '' }),
          },
          {
            label: t('receivedReady'),
            value: metrics.receivedCount,
            accent: 'border-t-[#F26430]',
            num: 'text-[#F26430] dark:text-[#FF8C3B]',
            iconBg: 'bg-[#F26430]/10 dark:bg-orange-400/15',
            Icon: Scale,
            onClick: () => onOpenBookingsFilter({ status: 'received', search: '' }),
          },
          {
            label: t('inTransit'),
            value: metrics.inTransitCount,
            accent: 'border-t-emerald-600',
            num: 'text-emerald-700 dark:text-emerald-400',
            iconBg: 'bg-emerald-500/10 dark:bg-emerald-400/15',
            Icon: Plane,
            onClick: () => onOpenBookingsFilter({ status: 'in_transit', search: '' }),
          },
        ].map((stat) => (
          <button
            key={stat.label}
            type="button"
            onClick={stat.onClick}
            className={`pressable rounded-2xl border border-[#0B3C5D]/10 border-t-4 ${stat.accent} bg-white p-4 text-left transition-colors hover:border-[#0A7EA4]/35 hover:bg-[#FAFDFE] dark:border-sky-300/15 dark:bg-[#0D2134] dark:hover:bg-[#122C44]`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{stat.label}</p>
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${stat.iconBg}`}
                aria-hidden="true"
              >
                <stat.Icon className={`h-4 w-4 ${stat.num}`} aria-hidden="true" />
              </span>
            </div>
            <p className={`mt-2 font-mono text-3xl font-bold tabular-nums ${stat.num}`}>
              {stat.value}
            </p>
          </button>
        ))}
      </div>

      {/* Main 2-Column Command Grid: Trip Calendar (Left) + Management Panels (Right) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* LEFT: Admin Trip Overview Calendar */}
        <section
          aria-label={t('tripCalendarTitle')}
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134] lg:col-span-5"
        >
          {/* Ocean Header Band */}
          <div className="bg-gradient-to-br from-[#072942] via-[#0B3C5D] to-[#0A7EA4] px-4 py-3.5 text-white">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
                  <h2 className="truncate font-display text-sm font-extrabold">
                    {t('tripCalendarTitle')}
                  </h2>
                </div>
                <p className="mt-0.5 truncate text-xs font-medium text-sky-100/90 tabular-nums">
                  {monthLabel}
                  <span className="mx-1.5 text-sky-200/50" aria-hidden="true">·</span>
                  {monthSummary.tripCount > 0
                    ? t('calendarMonthSummary', {
                        count: monthSummary.tripCount,
                        days: monthSummary.activeDays,
                      })
                    : t('calendarNoTripsMonth')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {!calCollapsed && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleStepMonth(-1)}
                      aria-label={t('calendarPrevMonth')}
                      className="pressable flex h-8 w-8 items-center justify-center rounded-xl bg-white/12 text-white hover:bg-white/22"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStepMonth(1)}
                      aria-label={t('calendarNextMonth')}
                      className="pressable flex h-8 w-8 items-center justify-center rounded-xl bg-white/12 text-white hover:bg-white/22"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={toggleCalCollapsed}
                  aria-expanded={!calCollapsed}
                  aria-label={calCollapsed ? t('calendarExpand') : t('calendarMinimize')}
                  title={calCollapsed ? t('calendarExpand') : t('calendarMinimize')}
                  className="pressable flex h-8 w-8 items-center justify-center rounded-xl bg-white/16 text-white hover:bg-white/26"
                >
                  {calCollapsed ? (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {!calCollapsed && (
              <>
                {/* Hub Filter + Quick Jump */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <select
                    aria-label="Filter calendar by hub"
                    value={hubFilter}
                    onChange={(e) => handleHubFilterChange(e.target.value)}
                    className="min-h-[30px] rounded-lg border border-white/20 bg-white/12 px-2 text-xs font-semibold text-white focus:outline-none [&>option]:text-slate-900"
                  >
                    <option value="ALL">{t('adminAllHubsFilter')}</option>
                    {facilities.map((fac) => (
                      <option key={fac.id} value={fac.id}>
                        {fac.name} ({fac.country || regionLabel(fac.region)})
                      </option>
                    ))}
                  </select>
                  <div className="flex shrink-0 items-center gap-2">
                    {(viewYear !== today.getFullYear() || viewMonth !== today.getMonth()) && (
                      <button
                        type="button"
                        onClick={handleJumpToday}
                        className="pressable whitespace-nowrap font-semibold text-sky-100 underline-offset-2 hover:text-white hover:underline"
                      >
                        {t('calendarTodayBtn')}
                      </button>
                    )}
                    {nextUpcomingTrip && !isViewingAnchorMonth && (
                      <button
                        type="button"
                        onClick={() => handleJumpToTrip(nextUpcomingTrip)}
                        className="pressable whitespace-nowrap font-bold text-[#FF8C3B] underline-offset-2 hover:text-orange-200 hover:underline"
                      >
                        {t('calendarNextTripBtn')}
                      </button>
                    )}
                  </div>
                </div>

                {/* Unboxed Legend */}
                <div className="mt-2 flex items-center gap-3 text-[11px] text-sky-100/85">
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <span className="h-1.5 w-3 rounded-full bg-[#7DD3FC]" aria-hidden="true" />
                    {t('calendarOpenLegend')}
                  </span>
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <span className="h-1.5 w-3 rounded-full bg-[#FF8C3B]" aria-hidden="true" />
                    {t('calendarClosingLegend')}
                  </span>
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <span className="h-1.5 w-3 rounded-full bg-white/35" aria-hidden="true" />
                    {t('calendarDepartedLegend')}
                  </span>
                </div>
              </>
            )}
          </div>

          {/* Compact Mini Info Calendar Strip (when minimized) */}
          {calCollapsed && (
            <div
              className="animate-mini-strip flex items-center justify-between gap-3 px-4 py-3"
              onTouchStart={handleCalTouchStart}
              onTouchEnd={handleCalTouchEnd}
            >
              {(() => {
                const miniTrip = selectedTrips[0] ?? nextUpcomingTrip;
                const miniFac = miniTrip ? facilitiesById[miniTrip.facilityId] : undefined;
                if (!miniTrip) {
                  return (
                    <button
                      type="button"
                      onClick={toggleCalCollapsed}
                      className="flex w-full items-center justify-between text-xs text-slate-500 dark:text-slate-400"
                    >
                      <span>{t('calendarMiniNoUpcoming')}</span>
                      <span className="font-semibold text-[#0A7EA4] dark:text-sky-300">
                        {t('calendarExpand')}
                      </span>
                    </button>
                  );
                }
                return (
                  <>
                    <button
                      type="button"
                      onClick={toggleCalCollapsed}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <div className="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-[#E9F5FA] font-mono text-[#0B3C5D] dark:bg-sky-950/70 dark:text-sky-200">
                        <span className="text-[9px] font-bold uppercase leading-none text-[#0A7EA4] dark:text-sky-400">
                          {new Intl.DateTimeFormat('en-US', { month: 'short' }).format(
                            new Date(miniTrip.departureDate),
                          )}
                        </span>
                        <span className="mt-0.5 text-sm font-extrabold leading-none tabular-nums">
                          {new Date(miniTrip.departureDate).getDate()}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate font-display text-xs font-extrabold text-[#0B3C5D] dark:text-white">
                          <CountryFlag region={miniFac?.region} className="h-3 w-4 shrink-0" />
                          <span className="truncate">
                            {miniFac?.country || (miniFac ? regionLabel(miniFac.region) : miniTrip.originCity)} →{' '}
                            {miniTrip.destinationCity || t('destinationMyanmar')}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          <span className="font-mono">{miniTrip.tripCode}</span>
                          <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                          <span>{tripStatusLabel(miniTrip.status)}</span>
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenNewTrip()}
                      className="pressable shrink-0 rounded-lg bg-[#F26430] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#DC501F]"
                    >
                      + {t('addTrip')}
                    </button>
                  </>
                );
              })()}
            </div>
          )}

          {/* Smooth Accordion Calendar Body */}
          <div
            className="calendar-accordion"
            data-collapsed={calCollapsed ? 'true' : 'false'}
            aria-hidden={calCollapsed}
          >
            <div className="calendar-accordion-inner">
              <div
                className="touch-pan-y p-3.5 sm:p-4"
                onTouchStart={handleCalTouchStart}
                onTouchEnd={handleCalTouchEnd}
              >
                <div
                  className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400"
                  aria-hidden="true"
                >
                  {weekdays.map((day) => (
                    <div key={day} className="truncate py-1">
                      {day}
                    </div>
                  ))}
                </div>

                <div
                  key={`${viewYear}-${viewMonth}-${animSeq}`}
                  className={`mt-1 grid grid-cols-7 gap-1 ${
                    slideDir === 'next'
                      ? 'animate-month-next'
                      : slideDir === 'prev'
                        ? 'animate-month-prev'
                        : ''
                  }`}
                  role="grid"
                  aria-label={monthLabel}
                >
              {cells.map((cell) => {
                const dayTrips = tripsByDate[cell.dateKey] ?? [];
                const hasTrips = dayTrips.length > 0;
                const hasClosingSoon = dayTrips.some((trip) => trip.status === 'boarding');
                const hasOpen = dayTrips.some((trip) => trip.status === 'scheduled');
                const isSelected = cell.dateKey === selectedDateKey;
                const isToday = cell.dateKey === todayKey;

                const barColorClass = isSelected
                  ? hasClosingSoon
                    ? 'bg-[#FF8C3B]'
                    : hasOpen
                      ? 'bg-[#7DD3FC]'
                      : 'bg-white/60'
                  : hasClosingSoon
                    ? 'bg-[#F26430] dark:bg-[#FF8C3B]'
                    : hasOpen
                      ? 'bg-[#0A7EA4] dark:bg-sky-400'
                      : 'bg-slate-300 dark:bg-slate-600';

                const dateObj = parseDateKey(cell.dateKey);
                const fullDateAria = dateObj
                  ? new Intl.DateTimeFormat('en-US', {
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    }).format(dateObj)
                  : cell.dateKey;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    aria-label={
                      hasTrips
                        ? `${fullDateAria}, ${dayTrips.length === 1 ? '1 trip' : `${dayTrips.length} trips`}`
                        : fullDateAria
                    }
                    aria-pressed={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                      onClick={() => {
                        setSelectedDateKey(cell.dateKey);
                        if (!cell.inCurrentMonth) {
                          const isForward =
                            cell.year * 12 + cell.monthIndex >= viewYear * 12 + viewMonth;
                          setSlideDir(isForward ? 'next' : 'prev');
                          setAnimSeq((n) => n + 1);
                          setViewYear(cell.year);
                          setViewMonth(cell.monthIndex);
                        }
                      }}
                    className={`pressable relative flex min-h-[42px] flex-col items-center justify-center rounded-xl text-xs font-semibold tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[#0B3C5D] font-bold text-white shadow-sm dark:bg-[#0A7EA4]'
                        : hasTrips && cell.inCurrentMonth
                          ? hasClosingSoon
                            ? 'bg-orange-50 font-bold text-[#9A3412] hover:bg-orange-100 dark:bg-orange-950/45 dark:text-orange-200'
                            : hasOpen
                              ? 'bg-[#E9F5FA] font-bold text-[#0B3C5D] hover:bg-[#D5ECF5] dark:bg-sky-950/60 dark:text-sky-200'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800/70 dark:text-slate-300'
                          : cell.inCurrentMonth
                            ? 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                            : 'text-slate-300 hover:bg-slate-50 dark:text-slate-600 dark:hover:bg-slate-800/40'
                    } ${isToday && !isSelected ? 'ring-1 ring-[#0A7EA4]/55 dark:ring-sky-400/55' : ''}`}
                  >
                    <span className="leading-none">{cell.dayNumber}</span>
                    {hasTrips ? (
                      <span className="mt-1 flex items-center gap-0.5" aria-hidden="true">
                        <span
                          className={`h-1 rounded-full ${dayTrips.length > 1 ? 'w-2.5' : 'w-4'} ${barColorClass}`}
                        />
                        {dayTrips.length > 1 && (
                          <span
                            className={`text-[9px] font-extrabold leading-none ${
                              isSelected
                                ? 'text-white/90'
                                : hasClosingSoon
                                  ? 'text-[#C2410C] dark:text-orange-300'
                                  : 'text-[#0A7EA4] dark:text-sky-300'
                            }`}
                          >
                            {dayTrips.length}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="mt-1 h-1" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>

            <p className="mt-2 text-center text-[10px] font-medium text-slate-400 dark:text-slate-500 sm:hidden">
              {t('calendarSwipeHint')}
            </p>

            {/* Selected Date Admin Operations Panel */}
            <div className="mt-3.5 border-t border-slate-100 pt-3 dark:border-sky-300/10">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display text-xs font-bold text-[#0B3C5D] dark:text-slate-100">
                  {selectedDateFormatted}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenNewTrip(selectedDateKey)}
                  className="pressable inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold text-[#0A7EA4] hover:text-[#0B3C5D] hover:underline dark:text-sky-300"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('adminScheduleOnDate')}
                </button>
              </div>

              {selectedTrips.length === 0 ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 py-1 text-xs">
                  <p className="text-slate-500 dark:text-slate-400">
                    {t('adminEmptyDateSchedule')}
                  </p>
                  {nextUpcomingTrip && (
                    <button
                      type="button"
                      onClick={() => handleJumpToTrip(nextUpcomingTrip)}
                      className="pressable whitespace-nowrap font-bold text-[#0A7EA4] hover:underline dark:text-sky-300"
                    >
                      {t('calendarJumpToNext', { date: formatShortDate(nextUpcomingTrip.departureDate) })}
                    </button>
                  )}
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100 dark:divide-sky-300/10">
                  {selectedTrips.map((trip) => {
                    const fac = facilitiesById[trip.facilityId];
                    const counts = getTripBookingCounts(bookings, trip.id);
                    const lowestRate = trip.rateCard.reduce<ShipmentTrip['rateCard'][number] | undefined>(
                      (min, r) => (!min || r.rate < min.rate ? r : min),
                      undefined,
                    );
                    const isCompleted = trip.status === 'arrived';
                    const isDeparted = trip.status === 'departed';
                    const isUrgent = trip.status === 'boarding';
                    const lifecycleAction = getTripLifecycleAction(trip.status);

                    return (
                      <li key={trip.id} className="space-y-2 py-3 first:pt-1.5 last:pb-0.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-display text-sm font-extrabold text-[#0B3C5D] dark:text-white">
                              <CountryFlag region={fac?.region} className="h-3.5 w-5 shrink-0" />
                              <span className="truncate">
                                {(fac?.country || (fac ? regionLabel(fac.region) : trip.originCity))} → {trip.destinationCity || t('destinationMyanmar')}
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              <span className="font-mono font-medium">{trip.tripCode}</span>
                              <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                              <span
                                className={
                                  isUrgent
                                    ? 'font-semibold text-[#F26430] dark:text-[#FF8C3B]'
                                    : isCompleted
                                      ? 'text-slate-400'
                                      : isDeparted
                                        ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                        : 'font-semibold text-[#0A7EA4] dark:text-sky-300'
                                }
                              >
                                {tripStatusLabel(trip.status)}
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                              {lifecycleAction === 'arrive'
                                ? t('adminInTransitCount', { count: counts.inTransit })
                                : lifecycleAction === 'completed'
                                  ? t('adminReadyPickupCount', { count: counts.readyForPickup })
                                  : t('adminBookingBreakdown', {
                                      booked: counts.booked,
                                      received: counts.received,
                                    })}
                              {lowestRate && fac && (
                                <>
                                  <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                                  <span className="font-mono font-semibold text-[#0B3C5D] dark:text-sky-200">
                                    {t('fromRate')} {formatMoney(lowestRate.rate, fac.currency)}/{lowestRate.unit}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEditTrip(trip)}
                            className="pressable inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-200 dark:hover:bg-white/10"
                          >
                            <Edit3 className="h-3 w-3" aria-hidden="true" />
                            {t('adminEditTripPrices')}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenBookingsFilter({ status: 'all', search: trip.tripCode })}
                            className="pressable inline-flex min-h-[32px] items-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-200 dark:hover:bg-white/10"
                          >
                            {t('adminViewBookingsBtn')} ({counts.total})
                          </button>
                          {lifecycleAction === 'dispatch' && (
                            <button
                              type="button"
                              onClick={() => onBulkDispatch(trip)}
                              className="pressable inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#F26430] px-2.5 text-[11px] font-bold text-white hover:bg-[#DC501F]"
                            >
                              <Send className="h-3 w-3" aria-hidden="true" />
                              {t('bulkDispatch')}
                            </button>
                          )}
                          {lifecycleAction === 'arrive' && (
                            <button
                              type="button"
                              onClick={() => onBulkArrive(trip)}
                              className="pressable inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#0A7EA4] px-2.5 text-[11px] font-bold text-white hover:bg-[#086788]"
                            >
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              {t('markArrivedBtn')}
                            </button>
                          )}
                          {lifecycleAction === 'completed' && (
                            <button
                              type="button"
                              disabled
                              className="inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg bg-slate-100 px-2.5 text-[11px] font-bold text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                              {t('tripArrivedDoneBtn')}
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT: Product Owner Operational Panels */}
        <div className="space-y-5 lg:col-span-7">
          {/* 1. Needs Attention Strip */}
          {hasAttentionItems && (
            <section className="rounded-2xl border border-amber-200/80 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-950/25">
              <div className="flex items-center gap-2 border-b border-amber-200/60 px-4 py-3 dark:border-amber-500/20">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                  {t('adminNeedsAttention')}
                </h2>
              </div>
              <ul className="divide-y divide-amber-200/50 text-xs dark:divide-amber-500/15">
                {pendingWeighInCount > 0 && (
                  <li className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <span className="font-medium text-amber-950 dark:text-amber-100">
                      {t('adminPendingWeighIn', { count: pendingWeighInCount })}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenBookingsFilter({ status: 'booked', search: '' })}
                      className="pressable whitespace-nowrap font-bold text-[#0B3C5D] hover:underline dark:text-sky-300"
                    >
                      {t('adminViewBookingsBtn')} →
                    </button>
                  </li>
                )}
                {facilityIssues.map(({ fac, issues }) => {
                  const issueText = [
                    issues.missingAddress ? t('adminMissingAddress') : null,
                    issues.missingPickup ? t('adminMissingPickupAddr') : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');

                  return (
                    <li
                      key={fac.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                    >
                      <span className="min-w-0 truncate text-amber-950 dark:text-amber-100">
                        <strong className="font-semibold">{fac.name}</strong>
                        <span className="mx-1.5 text-amber-400" aria-hidden="true">·</span>
                        <span className="text-amber-800 dark:text-amber-200/90">{issueText}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onEditFacility({ ...fac })}
                        className="pressable shrink-0 whitespace-nowrap font-bold text-[#0B3C5D] hover:underline dark:text-sky-300"
                      >
                        {t('adminFixBtn')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* 2. Quick Hub Addresses & FX Manager */}
          <section className="rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-sky-300/10 lg:px-5">
              <h2 className="text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('adminHubDirectory')}
              </h2>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigateTab('facilities')}
                  className="whitespace-nowrap font-semibold text-[#0A7EA4] hover:underline dark:text-sky-300"
                >
                  {t('adminManageAllHubs')}
                </button>
              </div>
            </div>

            {facilities.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No hubs configured yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-300/10">
                {facilities.map((fac) => {
                  const { line1, line2 } = splitAddressLines(fac.facilityAddress);
                  return (
                    <div
                      key={fac.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <CountryFlag region={fac.region} className="h-3.5 w-5 shrink-0" />
                          <span className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                            {fac.name}
                          </span>
                          <span className="font-mono text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                            {fac.currency}
                            {fac.currency !== 'MMK' ? ` · 1 = ${fac.mmkFxRate} MMK` : ''}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-slate-300">
                          {line1 || t('adminMissingAddress')}
                          {line2 && (
                            <span className="ml-1.5 text-[11px] text-slate-400">
                              ({t('adminLine2Badge')})
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {fac.facilityAddress.trim() && (
                          <CopyButton
                            text={fac.facilityAddress}
                            ariaLabel={`${t('copyBtn')} ${fac.name}`}
                            className="min-h-[32px] px-2.5 text-[11px]"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => onEditFacility({ ...fac })}
                          className="pressable inline-flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:hover:bg-white/10"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          {t('edit')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Trip Rates, Pricing & Quick Duplicate */}
          <section className="rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-sky-300/10 lg:px-5">
              <h2 className="text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('adminRateSummary')}
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('trips')}
                className="whitespace-nowrap text-xs font-semibold text-[#0A7EA4] hover:underline dark:text-sky-300"
              >
                {t('manageAllTrips')}
              </button>
            </div>

            {readyToDispatchTrips.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                <p>{t('adminNoTripsUpcoming')}</p>
                <button
                  type="button"
                  onClick={() => onOpenNewTrip()}
                  className="pressable mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white hover:bg-[#DC501F]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('adminAddFirstTrip')}
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-sky-300/10">
                {readyToDispatchTrips.slice(0, 6).map(({ trip, counts }) => {
                  const fac = facilitiesById[trip.facilityId];
                  const lowestRate = trip.rateCard.reduce<ShipmentTrip['rateCard'][number] | undefined>(
                    (min, r) => (!min || r.rate < min.rate ? r : min),
                    undefined,
                  );
                  const previewItems = trip.rateCard
                    .slice(0, 2)
                    .map((r) => r.itemType)
                    .join(' · ');

                  return (
                    <div
                      key={trip.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-5"
                    >
                      <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <CountryFlag region={fac?.region} className="h-3.5 w-5 shrink-0" />
                          <span className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                            {(fac?.country || (fac ? regionLabel(fac.region) : trip.originCity))} → {trip.destinationCity || t('destinationMyanmar')}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {formatShortDate(trip.departureDate)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          {trip.rateCard.length > 0 && lowestRate && fac ? (
                            <>
                              <span className="font-mono font-semibold text-[#0B3C5D] dark:text-sky-300">
                                {t('fromRate')} {formatMoney(lowestRate.rate, fac.currency)}/{lowestRate.unit}
                              </span>
                              <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                              <span>{previewItems}</span>
                              {trip.rateCard.length > 2 && ` +${trip.rateCard.length - 2}`}
                            </>
                          ) : (
                            t('adminNoRateItems')
                          )}
                          <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                          <span>
                            {trip.status === 'departed'
                              ? t('adminInTransitCount', { count: counts.inTransit })
                              : t('receivedPackagesCount', { count: counts.received })}
                          </span>
                        </p>
                      </div>

                      <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto">
                        <button
                          type="button"
                          onClick={() => onEditTrip(trip)}
                          className="pressable inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:hover:bg-white/10 sm:whitespace-nowrap"
                        >
                          <Edit3 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{t('adminEditRatesBtn')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateTrip(trip)}
                          title="Clone trip & rate card +7 days"
                          className="pressable inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-300 dark:hover:bg-white/10 sm:whitespace-nowrap"
                        >
                          <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{t('adminDuplicateTrip')}</span>
                        </button>
                        {getTripLifecycleAction(trip.status) === 'dispatch' && (
                          <button
                            type="button"
                            onClick={() => onBulkDispatch(trip)}
                            className="pressable inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-lg bg-[#F26430] px-2.5 text-[11px] font-bold text-white hover:bg-[#DC501F] sm:whitespace-nowrap"
                          >
                            <Send className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{t('bulkDispatch')}</span>
                          </button>
                        )}
                        {getTripLifecycleAction(trip.status) === 'arrive' && (
                          <button
                            type="button"
                            onClick={() => onBulkArrive(trip)}
                            className="pressable inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-lg bg-[#0A7EA4] px-2.5 text-[11px] font-bold text-white hover:bg-[#086788] sm:whitespace-nowrap"
                          >
                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{t('markArrivedBtn')}</span>
                          </button>
                        )}
                        {getTripLifecycleAction(trip.status) === 'completed' && (
                          <button
                            type="button"
                            disabled
                            className="inline-flex min-h-[32px] max-w-full items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[11px] font-bold text-slate-400 dark:bg-slate-800 dark:text-slate-500 sm:whitespace-nowrap"
                          >
                            <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{t('tripArrivedDoneBtn')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Exchange Currency Rates Section */}
      <AdminExchangeRatesPanel
        fxRates={fxRates}
        onSaveRate={onSaveFxRate}
        onSaveAllRates={onSaveAllFxRates}
        highlighted={fxHighlighted}
        onRatesConfirmed={onRatesConfirmed}
        onToast={onToast}
      />
    </div>
  );
}
