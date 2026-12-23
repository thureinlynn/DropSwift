import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Info,
  MapPin,
  Plane,
  PlaneTakeoff,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import { CopyButton } from './CopyButton';
import { CountryFlag } from './CountryFlag';
import { ModalPortal } from './ModalPortal';
import type { Facility, RegionCode, ShipmentTrip } from '../types/domain';
import {
  filterActiveUpcomingTrips,
  formatShortDate,
  getHubIata,
} from '../utils/cargoLogic';
import { formatPricePair } from '../utils/currency';

const REGION_FILTERS: { code: 'ALL' | RegionCode; iata: string }[] = [
  { code: 'ALL', iata: 'ALL' },
  { code: 'TH', iata: 'BKK' },
  { code: 'SG', iata: 'SIN' },
  { code: 'CN', iata: 'CAN' },
  { code: 'JP', iata: 'TYO' },
  { code: 'KR', iata: 'ICN' },
  { code: 'US', iata: 'LAX' },
  { code: 'EU', iata: 'FRA' },
];

interface HomeViewProps {
  onBookRequest: (trip: ShipmentTrip, facility: Facility) => void;
}

export function HomeView({ onBookRequest }: HomeViewProps) {
  const { sortedTrips, facilitiesById, state, isCatalogLoaded, catalogError } = useApp();
  const { t, regionLabel, tripStatusLabel, daysUntilLabel } = useI18n();
  const [selectedRegion, setSelectedRegion] = useState<'ALL' | RegionCode>('ALL');
  const [activeTrip, setActiveTrip] = useState<ShipmentTrip | null>(null);

  const activeUpcomingTrips = useMemo(
    () => filterActiveUpcomingTrips(sortedTrips),
    [sortedTrips],
  );

  const visibleTrips = useMemo(() => {
    return activeUpcomingTrips.filter((trip) => {
      if (selectedRegion === 'ALL') return true;
      const facility = facilitiesById[trip.facilityId];
      return facility?.region === selectedRegion;
    });
  }, [activeUpcomingTrips, facilitiesById, selectedRegion]);

  const activeFacility = activeTrip ? facilitiesById[activeTrip.facilityId] : null;
  const nextDepartureTrip = visibleTrips[0];
  const nextFacility = nextDepartureTrip ? facilitiesById[nextDepartureTrip.facilityId] : undefined;

  return (
    <div className="animate-view-enter px-4 py-4 md:px-6 md:py-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
        {/* Left Column on Desktop / Top Hero on Mobile */}
        {nextDepartureTrip && nextFacility && (
          <div className="space-y-4 lg:sticky lg:top-22 lg:col-span-4">
            <section
              aria-label={t('nextExpressFlight')}
              className="animate-card-in relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#072942] via-[#0B3C5D] to-[#0A7EA4] p-5 text-white shadow-[0_14px_34px_rgba(11,60,93,0.22)] dark:border dark:border-sky-300/15 dark:shadow-[0_16px_38px_rgba(0,0,0,0.4)]"
            >
              {/* Decorative subtle sky arc */}
              <svg
                aria-hidden="true"
                viewBox="0 0 360 180"
                className="pointer-events-none absolute -right-10 -top-6 h-48 w-80 opacity-20"
                fill="none"
              >
                <circle cx="260" cy="60" r="110" stroke="#0E9CC4" strokeWidth="1.5" strokeDasharray="5 7" />
                <circle cx="260" cy="60" r="76" stroke="#FF8C3B" strokeWidth="1.5" strokeDasharray="4 6" />
              </svg>

              <div className="relative flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7DD3FC]">
                    {t('nextExpressFlight')}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-xs font-medium text-white/90 tabular-nums">
                    <CountryFlag region={nextFacility.region} className="h-3.5 w-5" />
                    <span className="truncate">
                      {nextDepartureTrip.tripCode} · {nextFacility.country}
                    </span>
                  </p>
                </div>
                <div className="shrink-0 whitespace-nowrap text-right">
                  <p className="font-display text-sm font-bold text-[#FF8C3B]">
                    {nextDepartureTrip.status === 'departed'
                      ? t('tripDeparted')
                      : daysUntilLabel(nextDepartureTrip.departureDate)}
                  </p>
                  <p className="font-mono text-[11px] text-white/75 tabular-nums">
                    {formatShortDate(nextDepartureTrip.departureDate)}
                  </p>
                </div>
              </div>

              {/* Big IATA Flight Path Visual */}
              <div className="relative mt-5 grid grid-cols-[auto_1fr_auto] items-end gap-3">
                <div>
                  <p className="font-display text-3xl font-extrabold leading-none tracking-tight tabular-nums">
                    {getHubIata(nextFacility, nextDepartureTrip.tripCode)}
                  </p>
                  <p className="mt-1 text-[11px] text-sky-100">{nextDepartureTrip.originCity}</p>
                </div>

                <div className="relative flex flex-col items-center pb-3">
                  <svg
                    viewBox="0 0 180 42"
                    className="h-9 w-full overflow-visible"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M6 34 Q 90 -8 174 34"
                      stroke="#7DD3FC"
                      strokeOpacity="0.65"
                      strokeWidth="2"
                      strokeDasharray="4 5"
                    />
                    <circle cx="6" cy="34" r="3.5" fill="#7DD3FC" />
                    <circle cx="174" cy="34" r="3.5" fill="#FF8C3B" />
                  </svg>
                  <span className="absolute top-0 rounded-full bg-white/15 p-1 backdrop-blur-xs">
                    <Plane className="h-3.5 w-3.5 rotate-12 text-[#FF8C3B]" aria-hidden="true" />
                  </span>
                  <span className="-mt-1 text-[10px] font-medium text-sky-100/85">
                    {t('estPrefix')} {nextDepartureTrip.estimatedDurationDays}
                  </span>
                </div>

                <div className="text-right">
                  <p className="font-display text-3xl font-extrabold leading-none tracking-tight tabular-nums">
                    RGN
                  </p>
                  <p className="mt-1 text-[11px] text-sky-100">{nextDepartureTrip.destinationCity}</p>
                </div>
              </div>

              <div className="relative mt-4 flex items-center justify-between gap-2 border-t border-white/15 pt-3.5">
                <button
                  type="button"
                  onClick={() => setActiveTrip(nextDepartureTrip)}
                  className="pressable text-xs font-semibold text-sky-100 underline-offset-4 hover:text-white hover:underline"
                >
                  {t('inspectHubRates')}
                </button>
                <button
                  type="button"
                  onClick={() => onBookRequest(nextDepartureTrip, nextFacility)}
                  className="pressable group flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#F26430] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#DC501F]"
                >
                  {t('quickBook')}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </div>
            </section>

            {/* Desktop Featured Hub Address Card */}
            <aside className="hidden rounded-[22px] border border-[#0B3C5D]/10 bg-white p-4 shadow-[0_4px_16px_rgba(11,60,93,0.04)] dark:border-sky-300/12 dark:bg-[#0D2134] lg:block">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#0A7EA4] dark:text-sky-300">
                  {t('featuredHubDesk')}
                </p>
                <CountryFlag region={nextFacility.region} className="h-3.5 w-5" />
              </div>
              <h2 className="mt-1 font-display text-base font-extrabold text-[#0B3C5D] dark:text-slate-100">
                {nextFacility.name}
              </h2>
              <div className="mt-3 space-y-2.5 text-xs">
                <div className="rounded-xl border border-[#0B3C5D]/12 bg-[#FAFDFE] p-2.5 dark:border-sky-300/15 dark:bg-[#091A2A]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {t('dropOffLabel')}
                    </span>
                    <CopyButton
                      text={nextFacility.facilityAddress}
                      ariaLabel={`${t('copyBtn')} ${t('facilityDropOffAddr')}`}
                      className="min-h-[26px] px-2 text-[11px]"
                    />
                  </div>
                  <p className="mt-1 select-all font-bold leading-snug text-[#0B3C5D] dark:text-white">
                    {nextFacility.facilityAddress}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700/80 dark:bg-[#091A2A]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {t('localPickupAddr')}
                    </span>
                    <CopyButton
                      text={nextFacility.pickupAddress}
                      ariaLabel={`${t('copyBtn')} ${t('localPickupAddr')}`}
                      className="min-h-[26px] px-2 text-[11px]"
                    />
                  </div>
                  <p className="mt-1 select-all font-bold leading-snug text-slate-800 dark:text-slate-100">
                    {nextFacility.pickupAddress}
                  </p>
                </div>
                <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {nextFacility.phone} · {nextFacility.operatingHours}
                </p>
              </div>
            </aside>
          </div>
        )}

        {/* Right Main Column: Terminal Filter + Boarding Pass Grid */}
        <div
          className={
            nextDepartureTrip && nextFacility
              ? 'space-y-4 lg:col-span-8'
              : 'space-y-4 lg:col-span-12'
          }
        >
          {/* Airport-Code Terminal Hub Filter Strip */}
          <div className="relative">
            <div
              role="tablist"
              aria-label="Filter departures by hub"
              className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 pr-8"
            >
              {REGION_FILTERS.map((region) => {
                const isActive = selectedRegion === region.code;
                return (
                  <button
                    key={region.code}
                    role="tab"
                    aria-selected={isActive}
                    type="button"
                    onClick={() => setSelectedRegion(region.code)}
                    className={`pressable flex min-h-[46px] shrink-0 flex-col items-center justify-center whitespace-nowrap rounded-2xl px-3.5 ${
                      isActive
                        ? 'bg-[#0B3C5D] text-white shadow-[0_6px_16px_rgba(11,60,93,0.2)] dark:bg-[#0A7EA4]'
                        : 'border border-[#0B3C5D]/10 bg-white text-[#0B3C5D] hover:border-[#0A7EA4]/40 hover:bg-[#E9F5FA] dark:border-sky-300/15 dark:bg-[#0D2134] dark:text-slate-100 dark:hover:bg-[#122C44]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 font-display text-xs font-extrabold leading-none tracking-wide">
                      <CountryFlag region={region.code} className="h-3 w-4" />
                      {region.iata}
                    </span>
                    <span
                      className={`mt-1 text-[10px] font-medium leading-none ${
                        isActive ? 'text-[#7DD3FC]' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {regionLabel(region.code)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-[#F4F8FB] to-transparent dark:from-[#071521]"
            />
          </div>

          {/* Section Heading */}
          <div className="flex items-baseline justify-between px-0.5">
            <h1 className="font-display text-base font-extrabold text-[#0B3C5D] dark:text-slate-100 md:text-lg">
              {t('airCargoDepartures')}
            </h1>
            <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
              {t('flightsNearestFirst', { count: visibleTrips.length })}
            </span>
          </div>

          {/* Perforated Boarding-Pass Trip Cards */}
          <section aria-label={t('airCargoDepartures')}>
            {!isCatalogLoaded ? (
              <div className="rounded-3xl border border-[#0B3C5D]/10 bg-white p-10 text-center dark:border-sky-300/12 dark:bg-[#0D2134]">
                <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#0A7EA4] border-t-transparent" />
                <p className="mt-3 text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('loadingApp')}
                </p>
              </div>
            ) : catalogError ? (
              <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-center dark:border-amber-600/35 dark:bg-amber-950/35">
                <p className="font-display text-sm font-bold text-amber-900 dark:text-amber-200">
                  Unable to load departures from Firebase
                </p>
                <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                  {catalogError}
                </p>
              </div>
            ) : visibleTrips.length === 0 ? (
              <div className="rounded-3xl border border-[#0B3C5D]/10 bg-white p-8 text-center dark:border-sky-300/12 dark:bg-[#0D2134]">
                <PlaneTakeoff className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <p className="mt-2 font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                  {t('noFlightsTitle')}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t('noFlightsSubtitle')}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {visibleTrips.map((trip, index) => {
                  const facility = facilitiesById[trip.facilityId];
                  if (!facility) return null;
                  const lowestRate = trip.rateCard.reduce((min, r) => (r.rate < min.rate ? r : min), trip.rateCard[0]);
                  const rateDisplay = lowestRate
                    ? formatPricePair(lowestRate.rate, facility.currency, facility.mmkFxRate, state.settings)
                    : null;
                  const isDeparted = trip.status === 'departed';
                  const isUrgent = trip.status === 'boarding';
                  const daysLabel = isDeparted ? t('tripDeparted') : daysUntilLabel(trip.departureDate);
                  const isSoon = isUrgent || daysLabel === t('dayTomorrow') || daysLabel === t('dayToday');
                  const originIata = getHubIata(facility, trip.tripCode);

                  return (
                    <article
                      key={trip.id}
                      style={{ animationDelay: `${Math.min(index * 45, 220)}ms` }}
                      className="trip-grid-item animate-card-in card-interactive group overflow-hidden rounded-[22px] border border-[#0B3C5D]/10 bg-white shadow-[0_4px_18px_rgba(11,60,93,0.05)] hover:border-[#0A7EA4]/35 hover:shadow-[0_12px_28px_rgba(11,60,93,0.1)] dark:border-sky-300/12 dark:bg-[#0D2134] dark:shadow-[0_8px_24px_rgba(0,0,0,0.3)]"
                    >
                      {/* Upper Ticket Stub */}
                      <div className="px-4 pt-4 pb-3.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="flex min-w-0 items-center gap-1.5 font-mono font-semibold text-[#0A7EA4] tabular-nums dark:text-sky-300">
                            <CountryFlag region={facility.region} className="h-3.5 w-5" />
                            <span className="truncate">{trip.tripCode}</span>
                            <span className="text-slate-300 dark:text-slate-600">/</span>
                            <span className="truncate text-slate-500 dark:text-slate-400">{facility.country}</span>
                          </span>
                          <span
                            className={`shrink-0 font-bold ${
                              isUrgent
                                ? 'text-[#F26430] dark:text-[#FF8C3B]'
                                : isDeparted
                                  ? 'text-slate-400'
                                  : 'text-[#0B3C5D] dark:text-sky-200'
                            }`}
                          >
                            {tripStatusLabel(trip.status)}
                          </span>
                        </div>

                        {/* Route Codes + Flight Line */}
                        <div className="mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-3">
                          <div>
                            <h2 className="font-display text-2xl font-extrabold leading-none tracking-tight text-[#0B3C5D] dark:text-white">
                              {originIata}
                            </h2>
                            <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {trip.originCity}
                            </p>
                          </div>

                          <div className="flex flex-col items-center px-1">
                            <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-400">
                              {trip.estimatedDurationDays}
                            </span>
                            <div className="mt-1 flex w-full items-center gap-1">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#0A7EA4] dark:bg-sky-400" aria-hidden="true" />
                              <span className="h-px flex-1 border-t border-dashed border-[#0A7EA4]/50 dark:border-sky-400/40" aria-hidden="true" />
                              <Plane
                                className={`h-3.5 w-3.5 transition-transform duration-300 group-hover:translate-x-1 ${isDeparted ? 'text-slate-300' : 'text-[#F26430] dark:text-[#FF8C3B]'}`}
                                aria-hidden="true"
                              />
                              <span className="h-px flex-1 border-t border-dashed border-[#0A7EA4]/50 dark:border-sky-400/40" aria-hidden="true" />
                              <span className="h-1.5 w-1.5 rounded-full bg-[#F26430]" aria-hidden="true" />
                            </div>
                            <span className="mt-1 text-[10px] font-medium text-slate-400">
                              {t('airExpress')}
                            </span>
                          </div>

                          <div className="text-right">
                            <p className="font-display text-2xl font-extrabold leading-none tracking-tight text-[#0B3C5D] dark:text-white">
                              RGN
                            </p>
                            <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              {trip.destinationCity}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Perforated Tear Line with Side Notches */}
                      <div className="relative flex items-center" aria-hidden="true">
                        <span className="absolute -left-2.5 h-5 w-5 rounded-full border border-[#0B3C5D]/10 bg-[#F4F8FB] dark:border-sky-300/12 dark:bg-[#071521]" />
                        <div className="mx-3.5 w-full border-t border-dashed border-[#0B3C5D]/18 dark:border-sky-300/15" />
                        <span className="absolute -right-2.5 h-5 w-5 rounded-full border border-[#0B3C5D]/10 bg-[#F4F8FB] dark:border-sky-300/12 dark:bg-[#071521]" />
                      </div>

                      {/* Lower Boarding-Pass Stub */}
                      <div className="flex items-center justify-between gap-3 bg-[#FAFDFE] px-4 py-3 dark:bg-[#091A2A]">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-[#0B3C5D] tabular-nums dark:text-slate-100">
                              {formatShortDate(trip.departureDate)}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <span
                              className={`font-semibold ${
                                isSoon && !isDeparted
                                  ? 'text-[#F26430] dark:text-[#FF8C3B]'
                                  : 'text-[#0A7EA4] dark:text-sky-300'
                              }`}
                            >
                              {daysLabel}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-slate-400">
                            <MapPin className="h-3 w-3 shrink-0 text-[#0A7EA4] dark:text-sky-400" aria-hidden="true" />
                            <span className="truncate">{facility.name}</span>
                          </div>

                          {rateDisplay && lowestRate && (
                            <p className="mt-1 font-mono text-xs text-[#0B3C5D] tabular-nums dark:text-slate-200">
                              {t('fromRate')} <strong className="font-bold">{rateDisplay.primary}</strong>/{lowestRate.unit}
                              {rateDisplay.mmkEquivalent && (
                                <span className="ml-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  ({rateDisplay.mmkEquivalent})
                                </span>
                              )}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveTrip(trip)}
                          aria-label={`${t('ratesAndBook')} ${trip.tripCode}`}
                          className={`pressable flex min-h-[40px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3.5 text-xs font-bold ${
                            isDeparted
                              ? 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              : 'bg-[#E9F5FA] text-[#0B3C5D] hover:bg-[#0B3C5D] hover:text-white dark:bg-sky-950/70 dark:text-sky-200 dark:hover:bg-[#0A7EA4] dark:hover:text-white'
                          }`}
                        >
                          {isDeparted ? t('detailsBtn') : t('ratesAndBook')}
                          <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Trip & Facility Detail Inspection Sheet */}
      {activeTrip && activeFacility && (
        <ModalPortal>
          <div
            className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-[#072942]/55 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="trip-detail-title"
            onClick={() => setActiveTrip(null)}
          >
            <div
              className="animate-sheet-up flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-3xl"
              onClick={(e) => e.stopPropagation()}
            >
            {/* Ocean Header Banner */}
            <div className="shrink-0 bg-gradient-to-r from-[#072942] via-[#0B3C5D] to-[#0A7EA4] px-5 py-4 text-white">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/30 sm:hidden" aria-hidden="true" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 font-mono text-xs font-medium text-[#7DD3FC] tabular-nums">
                    <CountryFlag region={activeFacility.region} className="h-3.5 w-5" />
                    {activeTrip.tripCode} · {activeFacility.code} · {activeFacility.currency}
                  </p>
                  <h2 id="trip-detail-title" className="mt-0.5 font-display text-xl font-extrabold">
                    {getHubIata(activeFacility, activeTrip.tripCode)} → RGN{' '}
                    <span className="text-sm font-medium text-sky-100">
                      ({activeTrip.originCity})
                    </span>
                  </h2>
                  <p className="mt-0.5 text-xs text-sky-100/90">
                    {t('departsPrefix')} {formatShortDate(activeTrip.departureDate)} · {activeFacility.country}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTrip(null)}
                  aria-label="Close trip details"
                  className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {/* Schedule summary */}
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#0A7EA4]/15 bg-[#E9F5FA]/60 p-3.5 text-xs dark:border-sky-300/15 dark:bg-[#091A2A]">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('cargoCutoff')}</span>
                  <p className="mt-0.5 font-mono font-bold text-[#0B3C5D] tabular-nums dark:text-slate-100">
                    {formatShortDate(activeTrip.cutoffDate)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('estimatedTransit')}</span>
                  <p className="mt-0.5 flex items-center gap-1 font-bold text-[#0B3C5D] dark:text-slate-100">
                    <Clock className="h-3.5 w-3.5 text-[#F26430]" aria-hidden="true" />
                    {activeTrip.estimatedDurationDays}
                  </p>
                </div>
              </div>

              {/* Rate card */}
              <section>
                <div className="flex items-baseline justify-between">
                  <h3 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                    {t('itemTypeRateCard')}
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    1 {activeFacility.currency} = {state.settings.customFxToMmk[activeFacility.currency] || activeFacility.mmkFxRate} MMK
                  </span>
                </div>
                <div className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-[#091A2A]">
                  {activeTrip.rateCard.map((rate) => {
                    const pair = formatPricePair(
                      rate.rate,
                      activeFacility.currency,
                      activeFacility.mmkFxRate,
                      state.settings,
                    );
                    return (
                      <div key={rate.id} className="flex items-center justify-between gap-3 px-3.5 py-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {rate.itemType}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t('perUnit')} {rate.unit}
                            {rate.note ? ` · ${rate.note}` : ''}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-sm font-bold text-[#0B3C5D] tabular-nums dark:text-sky-300">
                            {pair.primary}
                          </p>
                          {pair.mmkEquivalent && (
                            <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                              {pair.mmkEquivalent}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Facility & Pickup Addresses — Bold & Copyable */}
              <section className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <CountryFlag region={activeFacility.region} className="h-4 w-6" />
                  <h3 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                    {activeFacility.name}
                  </h3>
                </div>

                {/* Hub Drop-off Address (Bold + Copy) */}
                <div className="rounded-2xl border border-[#0B3C5D]/15 bg-[#FAFDFE] p-3.5 dark:border-sky-300/20 dark:bg-[#091A2A]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#0A7EA4] dark:text-sky-300">
                      {t('facilityDropOffAddr')}
                    </p>
                    <CopyButton
                      text={activeFacility.facilityAddress}
                      ariaLabel={`${t('copyBtn')} ${t('facilityDropOffAddr')}`}
                    />
                  </div>
                  <p className="mt-1.5 select-all text-sm font-extrabold leading-relaxed text-[#0B3C5D] dark:text-white">
                    {activeFacility.facilityAddress}
                  </p>
                </div>

                {/* Custom Address Format Tips */}
                {activeFacility.addressFormatTips && activeFacility.addressFormatTips.trim() && (
                  <div className="rounded-2xl border border-amber-200/80 bg-amber-50/75 p-3.5 dark:border-amber-500/25 dark:bg-amber-950/30">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {t('addressFormatTipsTitle')}
                      </p>
                      <CopyButton
                        text={activeFacility.addressFormatTips}
                        label={t('copyFormatBtn')}
                        ariaLabel={t('copyFormatBtn')}
                      />
                    </div>
                    <p className="mt-2 whitespace-pre-line font-sans text-xs font-medium leading-relaxed text-amber-950/90 dark:text-amber-100/90">
                      {activeFacility.addressFormatTips}
                    </p>
                  </div>
                )}

                {/* Local Pickup Address (Bold + Copy) */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-700/80 dark:bg-[#091A2A]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      {t('localPickupAddr')}
                    </p>
                    <CopyButton
                      text={activeFacility.pickupAddress}
                      ariaLabel={`${t('copyBtn')} ${t('localPickupAddr')}`}
                    />
                  </div>
                  <p className="mt-1.5 select-all text-sm font-extrabold leading-relaxed text-slate-900 dark:text-slate-100">
                    {activeFacility.pickupAddress}
                  </p>
                </div>

                <div className="space-y-1 text-xs">
                  <p className="font-medium text-slate-700 dark:text-slate-300">
                    <span className="text-slate-500 dark:text-slate-400">{t('hoursLabel')}: </span>
                    {activeFacility.operatingHours}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {activeFacility.phone} · Viber {activeFacility.viber} · WhatsApp {activeFacility.whatsapp}
                  </p>
                </div>
              </section>
            </div>

            <div className="pb-safe shrink-0 border-t border-slate-100 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#0D2134]">
              <button
                type="button"
                disabled={activeTrip.status === 'departed'}
                onClick={() => {
                  const tTrip = activeTrip;
                  const f = activeFacility;
                  setActiveTrip(null);
                  onBookRequest(tTrip, f);
                }}
                className="pressable min-h-[48px] w-full rounded-2xl bg-[#F26430] text-sm font-bold text-white shadow-sm hover:bg-[#DC501F] disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800"
              >
                {activeTrip.status === 'departed' ? t('tripAlreadyDeparted') : t('bookShipment')}
              </button>
            </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
