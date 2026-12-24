import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import { CountryFlag } from './CountryFlag';
import type { Facility, ShipmentTrip } from '../types/domain';
import {
  buildCalendarMonthGrid,
  formatShortDate,
  getMonthTripSummary,
  groupTripsByDateKey,
  isTripClosed,
  parseDateKey,
  shiftCalendarMonth,
  toDateKey,
} from '../utils/cargoLogic';
import { formatPricePair } from '../utils/currency';

const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_MY = ['တနင်္ဂ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓ', 'ကြာသ', 'သောကြာ', 'စနေ'];
const COLLAPSE_STORAGE_KEY = 'dropswift_home_cal_collapsed_v1';
const SWIPE_THRESHOLD_PX = 48;

interface TripOverviewCalendarProps {
  trips: ShipmentTrip[];
  facilitiesById: Record<string, Facility>;
  nextUpcomingTrip?: ShipmentTrip;
  regionKey: string;
  onSelectTrip: (trip: ShipmentTrip) => void;
  onBookRequest: (trip: ShipmentTrip, facility: Facility) => void;
  onActiveDateChange?: (trip: ShipmentTrip | null) => void;
}

function readCollapsedPref(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function TripOverviewCalendar({
  trips,
  facilitiesById,
  nextUpcomingTrip,
  regionKey,
  onSelectTrip,
  onBookRequest,
  onActiveDateChange,
}: TripOverviewCalendarProps) {
  const { state } = useApp();
  const { t, language, regionLabel, tripStatusLabel } = useI18n();

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateKey(today), [today]);

  const tripsByDate = useMemo(() => groupTripsByDateKey(trips), [trips]);

  const anchorDateKey = useMemo(() => {
    if (nextUpcomingTrip) return toDateKey(nextUpcomingTrip.departureDate);
    const firstKey = Object.keys(tripsByDate).sort()[0];
    return firstKey || todayKey;
  }, [nextUpcomingTrip, tripsByDate, todayKey]);

  const initialDate = useMemo(
    () => parseDateKey(anchorDateKey) ?? today,
    [anchorDateKey, today],
  );

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(anchorDateKey);
  const [slideDir, setSlideDir] = useState<'none' | 'next' | 'prev'>('none');
  const [animSeq, setAnimSeq] = useState(0);
  const [collapsed, setCollapsed] = useState<boolean>(() => readCollapsedPref());

  // Prevent background Firestore refreshes from resetting the user's browsed month/date.
  const lastRegionRef = useRef<string>(regionKey);
  const anchoredTripsRef = useRef<boolean>(trips.length > 0);

  useEffect(() => {
    const regionChanged = lastRegionRef.current !== regionKey;
    const firstDataArrived = !anchoredTripsRef.current && trips.length > 0;
    if (regionChanged || firstDataArrived) {
      lastRegionRef.current = regionKey;
      anchoredTripsRef.current = trips.length > 0;
      const target = parseDateKey(anchorDateKey) ?? today;
      setViewYear(target.getFullYear());
      setViewMonth(target.getMonth());
      setSelectedDateKey(anchorDateKey);
      setSlideDir('none');
    }
  }, [regionKey, trips.length, anchorDateKey, today]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Horizontal finger/pointer swipe support
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY, active: true };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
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

  const selectedTrips = useMemo(
    () => tripsByDate[selectedDateKey] ?? [],
    [tripsByDate, selectedDateKey],
  );

  useEffect(() => {
    if (!onActiveDateChange) return;
    onActiveDateChange(selectedTrips[0] ?? null);
  }, [selectedTrips, onActiveDateChange]);

  const cells = useMemo(
    () => buildCalendarMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const monthSummary = useMemo(
    () => getMonthTripSummary(tripsByDate, viewYear, viewMonth),
    [tripsByDate, viewYear, viewMonth],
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

  const hasLegend = trips.length > 0;
  const miniTrip = selectedTrips[0] ?? nextUpcomingTrip ?? null;
  const miniFacility = miniTrip ? facilitiesById[miniTrip.facilityId] : undefined;
  const monthAnimClass =
    slideDir === 'next'
      ? 'animate-month-next'
      : slideDir === 'prev'
        ? 'animate-month-prev'
        : '';

  return (
    <section
      aria-label={t('tripCalendarTitle')}
      className="animate-card-in overflow-hidden rounded-[24px] border border-[#0B3C5D]/12 bg-white shadow-[0_12px_32px_rgba(11,60,93,0.1)] transition-shadow duration-200 dark:border-sky-300/15 dark:bg-[#0D2134] dark:shadow-[0_16px_38px_rgba(0,0,0,0.4)]"
    >
      {/* Ocean Header Band */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#072942] via-[#0B3C5D] to-[#0A7EA4] px-4 py-3 text-white">
        <svg
          aria-hidden="true"
          viewBox="0 0 320 120"
          className="pointer-events-none absolute -right-8 -top-6 h-32 w-64 opacity-20"
          fill="none"
        >
          <circle cx="240" cy="48" r="78" stroke="#0E9CC4" strokeWidth="1.5" strokeDasharray="5 7" />
          <circle cx="240" cy="48" r="48" stroke="#FF8C3B" strokeWidth="1.5" strokeDasharray="4 6" />
        </svg>

        <div className="relative flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 shrink-0 text-[#7DD3FC]" aria-hidden="true" />
              <h2 className="truncate font-display text-sm font-extrabold tracking-tight">
                {t('tripCalendarTitle')}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs font-medium text-sky-100/90 tabular-nums">
              {monthLabel}
              <span className="mx-1.5 text-sky-200/50" aria-hidden="true">
                ·
              </span>
              {monthSummary.tripCount > 0
                ? t('calendarMonthSummary', {
                    count: monthSummary.tripCount,
                    days: monthSummary.activeDays,
                  })
                : t('calendarNoTripsMonth')}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {!collapsed && (
              <>
                <button
                  type="button"
                  onClick={() => handleStepMonth(-1)}
                  aria-label={t('calendarPrevMonth')}
                  className="pressable flex h-8 w-8 items-center justify-center rounded-xl bg-white/12 text-white hover:bg-white/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepMonth(1)}
                  aria-label={t('calendarNextMonth')}
                  className="pressable flex h-8 w-8 items-center justify-center rounded-xl bg-white/12 text-white hover:bg-white/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={!collapsed}
              aria-label={collapsed ? t('calendarExpand') : t('calendarMinimize')}
              title={collapsed ? t('calendarExpand') : t('calendarMinimize')}
              className="pressable flex h-8 w-8 items-center justify-center rounded-xl bg-white/16 text-white hover:bg-white/26 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {collapsed ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Legend & Quick Jump Actions (hidden when rolled up) */}
        {!collapsed && (
          <div className="relative mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-3 text-sky-100/85">
              {hasLegend && (
                <>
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
                </>
              )}
            </div>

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
        )}
      </div>

      {/* Compact Mini Info Calendar Strip (shown when minimized) */}
      {collapsed && (
        <div
          className="animate-mini-strip flex items-center justify-between gap-3 px-4 py-3"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {miniTrip && miniFacility ? (
            <>
              <button
                type="button"
                onClick={toggleCollapsed}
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
                    <CountryFlag region={miniFacility.region} className="h-3 w-4 shrink-0" />
                    <span className="truncate">
                      {miniFacility.country || regionLabel(miniFacility.region)} →{' '}
                      {miniTrip.destinationCity || t('destinationMyanmar')}
                    </span>
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    <span
                      className={
                        miniTrip.status === 'boarding'
                          ? 'font-semibold text-[#F26430] dark:text-[#FF8C3B]'
                          : isTripClosed(miniTrip.status)
                            ? 'text-slate-400'
                            : 'font-semibold text-[#0A7EA4] dark:text-sky-300'
                      }
                    >
                      {tripStatusLabel(miniTrip.status)}
                    </span>
                    <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                    <span className="font-mono">{miniTrip.tripCode}</span>
                  </p>
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-1.5">
                {!isTripClosed(miniTrip.status) && (
                  <button
                    type="button"
                    onClick={() => onBookRequest(miniTrip, miniFacility)}
                    className="pressable min-h-[34px] whitespace-nowrap rounded-full bg-[#F26430] px-3 text-xs font-bold text-white hover:bg-[#DC501F]"
                  >
                    {t('calendarBookBtn')}
                  </button>
                )}
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="flex w-full items-center justify-between text-xs text-slate-500 dark:text-slate-400"
            >
              <span>{t('calendarMiniNoUpcoming')}</span>
              <span className="font-semibold text-[#0A7EA4] dark:text-sky-300">
                {t('calendarExpand')}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Smooth Accordion Body: Full Month Grid + Selected Date Overview */}
      <div className="calendar-accordion" data-collapsed={collapsed ? 'true' : 'false'} aria-hidden={collapsed}>
        <div className="calendar-accordion-inner">
          <div
            className="touch-pan-y p-3.5 sm:p-4"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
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
              className={`mt-1 grid grid-cols-7 gap-1 ${monthAnimClass}`}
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
                const ariaLabel = hasTrips
                  ? `${fullDateAria}, ${dayTrips.length === 1 ? '1 departure' : `${dayTrips.length} departures`}`
                  : fullDateAria;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    aria-label={ariaLabel}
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
                    className={`pressable relative flex min-h-[42px] flex-col items-center justify-center rounded-xl text-xs font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0A7EA4] ${
                      isSelected
                        ? 'bg-[#0B3C5D] font-bold text-white shadow-sm dark:bg-[#0A7EA4]'
                        : hasTrips && cell.inCurrentMonth
                          ? hasClosingSoon
                            ? 'bg-orange-50 font-bold text-[#9A3412] hover:bg-orange-100 dark:bg-orange-950/45 dark:text-orange-200 dark:hover:bg-orange-950/70'
                            : hasOpen
                              ? 'bg-[#E9F5FA] font-bold text-[#0B3C5D] hover:bg-[#D5ECF5] dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60'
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

            {/* Selected Date Trip Overview */}
            <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-display font-bold text-[#0B3C5D] dark:text-slate-100">
                  {selectedDateFormatted}
                </span>
                <span className="shrink-0 font-medium text-slate-500 tabular-nums dark:text-slate-400">
                  {selectedTrips.length === 1
                    ? t('calendarTripSingle')
                    : t('calendarTripsPlural', { count: selectedTrips.length })}
                </span>
              </div>

              {selectedTrips.length === 0 ? (
                <div className="mt-2.5 flex items-center justify-between gap-3 py-1 text-xs">
                  <p className="text-slate-500 dark:text-slate-400">
                    {t('calendarNoTripsDay')}
                  </p>
                  {nextUpcomingTrip && (
                    <button
                      type="button"
                      onClick={() => handleJumpToTrip(nextUpcomingTrip)}
                      className="pressable shrink-0 whitespace-nowrap font-bold text-[#0A7EA4] underline-offset-2 hover:text-[#0B3C5D] hover:underline dark:text-sky-300 dark:hover:text-sky-200"
                    >
                      {t('calendarJumpToNext', { date: formatShortDate(nextUpcomingTrip.departureDate) })}
                    </button>
                  )}
                </div>
              ) : (
                <ul className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedTrips.map((trip) => {
                    const facility = facilitiesById[trip.facilityId];
                    if (!facility) return null;
                    const lowestRate = trip.rateCard.reduce(
                      (min, r) => (r.rate < min.rate ? r : min),
                      trip.rateCard[0],
                    );
                    const rateDisplay = lowestRate
                      ? formatPricePair(lowestRate.rate, facility.currency, facility.mmkFxRate, state.settings)
                      : null;
                    const originCountry = facility.country || regionLabel(facility.region);
                    const isDeparted = isTripClosed(trip.status);
                    const isUrgent = trip.status === 'boarding';

                    return (
                      <li key={trip.id} className="py-2.5 first:pt-1 last:pb-0.5">
                        <div className="flex items-start justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() => onSelectTrip(trip)}
                            className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A7EA4]"
                          >
                            <div className="flex items-center gap-1.5">
                              <CountryFlag region={facility.region} className="h-3.5 w-5 shrink-0" />
                              <span className="truncate font-display text-sm font-extrabold text-[#0B3C5D] dark:text-white">
                                {originCountry} → {trip.destinationCity || t('destinationMyanmar')}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              <span className="font-mono font-medium">{trip.tripCode}</span>
                              <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">
                                ·
                              </span>
                              <span
                                className={
                                  isUrgent
                                    ? 'font-semibold text-[#F26430] dark:text-[#FF8C3B]'
                                    : isDeparted
                                      ? 'text-slate-400'
                                      : 'font-semibold text-[#0A7EA4] dark:text-sky-300'
                                }
                              >
                                {tripStatusLabel(trip.status)}
                              </span>
                            </p>
                            {!isDeparted && (
                              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                                {t('calendarCutoffShort', {
                                  date: formatShortDate(trip.cutoffDate).replace(/,\s*\d{4}$/, ''),
                                })}
                              </p>
                            )}
                            {rateDisplay && lowestRate && (
                              <p className="mt-0.5 font-mono text-[11px] text-[#0B3C5D] tabular-nums dark:text-slate-200">
                                {t('fromRate')} <strong className="font-bold">{rateDisplay.primary}</strong>/{lowestRate.unit}
                                {rateDisplay.mmkEquivalent && (
                                  <span className="ml-1 text-slate-500 dark:text-slate-400">
                                    ({rateDisplay.mmkEquivalent})
                                  </span>
                                )}
                              </p>
                            )}
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                            {isDeparted ? (
                              <button
                                type="button"
                                onClick={() => onSelectTrip(trip)}
                                className="pressable whitespace-nowrap rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                {t('detailsBtn')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onBookRequest(trip, facility)}
                                className="pressable group flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-full bg-[#F26430] px-3.5 text-xs font-bold text-white shadow-sm hover:bg-[#DC501F]"
                              >
                                {t('calendarBookBtn')}
                                <ArrowRight
                                  className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-0.5"
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                          </div>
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
  );
}
