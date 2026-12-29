import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Info,
  Package,
  Plane,
  Scale,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import type { PackageBooking, PackageStatus } from '../types/domain';
import {
  canUserManageBooking,
  formatDateTime,
  formatShortDate,
  isPricingConfirmed,
  resolveAddressFormatGuide,
  STATUS_SEQUENCE,
} from '../utils/cargoLogic';
import { formatMoney, formatPricePair } from '../utils/currency';
import { BookingItemsEditorModal } from './BookingItemsEditorModal';
import { CopyButton } from './CopyButton';
import { CountryFlag } from './CountryFlag';
import { FormattedAddress, FormattedAddressGuide } from './FormattedAddress';

const STATUS_TEXT_COLOR: Record<PackageStatus, string> = {
  booked: 'text-amber-700 dark:text-amber-300',
  received: 'text-[#0A7EA4] dark:text-sky-300',
  in_transit: 'text-[#F26430] dark:text-[#FF8C3B]',
  ready_for_pickup: 'text-teal-700 dark:text-teal-300',
  delivered: 'text-emerald-700 dark:text-emerald-300',
  cancelled: 'text-rose-700 dark:text-rose-300',
};

interface PackagesViewProps {
  onExploreTrips: () => void;
  initialSelectedTrackingCode?: string | null;
  onConsumeInitialSelection?: () => void;
}

export function PackagesView({
  onExploreTrips,
  initialSelectedTrackingCode,
  onConsumeInitialSelection,
}: PackagesViewProps) {
  const { currentUser, state, facilitiesById, updateBookingDetails, deleteBooking } = useApp();
  const { t, regionLabel, packageStatusLabel, packageStageShortLabel } = useI18n();
  const [statusFilter, setStatusFilter] = useState<'all' | PackageStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingBooking, setEditingBooking] = useState<PackageBooking | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!initialSelectedTrackingCode || !currentUser) return;
    const matched = state.bookings.find(
      (b) => b.userId === currentUser.id && b.trackingCode === initialSelectedTrackingCode,
    );
    if (matched) {
      setSelectedId(matched.id);
      onConsumeInitialSelection?.();
    }
  }, [currentUser, initialSelectedTrackingCode, onConsumeInitialSelection, state.bookings]);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback((curr) => (curr === msg ? null : curr)), 3200);
  };

  const userBookings = useMemo(() => {
    if (!currentUser) return [];
    return state.bookings
      .filter((b) => b.userId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [currentUser, state.bookings]);

  const filteredBookings = useMemo(() => {
    if (statusFilter === 'all') return userBookings;
    return userBookings.filter((b) => b.status === statusFilter);
  }, [statusFilter, userBookings]);

  const selectedBooking: PackageBooking | undefined = selectedId
    ? userBookings.find((b) => b.id === selectedId)
    : undefined;

  if (selectedBooking) {
    const trip = state.trips.find((tTrip) => tTrip.id === selectedBooking.tripId);
    const facility = facilitiesById[selectedBooking.facilityId];
    const originCountry =
      facility?.country || (facility ? regionLabel(facility.region) : trip?.originCity || 'Origin');
    const destinationLabel = trip?.destinationCity || t('destinationMyanmar');
    const confirmed = isPricingConfirmed(selectedBooking);
    const totalPair = formatPricePair(
      selectedBooking.totalAmount,
      selectedBooking.currency,
      selectedBooking.mmkFxRateSnapshot,
      state.settings,
    );
    const currentStageIndex = STATUS_SEQUENCE.indexOf(selectedBooking.status);
    const canManage = canUserManageBooking(selectedBooking.status);
    const rawGuide = facility ? resolveAddressFormatGuide(facility) : '';
    const personalizedTips = rawGuide
      ? rawGuide.replace(/\[Tracking Code\]/gi, selectedBooking.trackingCode)
      : '';

    return (
      <div className="animate-view-enter space-y-4 px-4 py-4 md:px-6 md:py-6">
        <button
          type="button"
          onClick={() => {
            setConfirmCancelId(null);
            setSelectedId(null);
          }}
          className="pressable inline-flex min-h-[40px] items-center gap-1.5 text-sm font-bold text-[#0B3C5D] hover:text-[#F26430] dark:text-sky-300 dark:hover:text-[#FF8C3B]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('backToPackages')}
        </button>

        {feedback && (
          <div
            role="status"
            className="animate-card-in rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-700/40 dark:bg-emerald-950/50 dark:text-emerald-200"
          >
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
          <div className="space-y-4 lg:col-span-5">
            {/* Boarding-pass header summary */}
            <section className="overflow-hidden rounded-[24px] bg-gradient-to-br from-[#072942] via-[#0B3C5D] to-[#0A7EA4] p-5 text-white shadow-[0_12px_28px_rgba(11,60,93,0.18)] dark:border dark:border-sky-300/15">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 font-mono text-xs font-medium text-[#7DD3FC] tabular-nums">
                    <CountryFlag region={facility?.region} className="h-3.5 w-5" />
                    {selectedBooking.trackingCode}
                  </p>
                  <h1 className="mt-1 font-display text-xl font-extrabold tracking-tight sm:text-2xl">
                    {originCountry} → {destinationLabel}
                  </h1>
                  <p className="text-xs text-sky-100">
                    {facility?.city || trip?.originCity || 'Origin'} · {trip?.tripCode || '—'}
                    {trip ? ` · ${formatShortDate(trip.departureDate)}` : ''}
                  </p>
                </div>
                <span className="shrink-0 whitespace-nowrap rounded-full bg-[#F26430] px-3 py-1 text-[11px] font-bold text-white">
                  {packageStatusLabel(selectedBooking.status)}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-3.5 text-xs">
                <div>
                  <span className="text-sky-200/80">{t('recipient')}</span>
                  <p className="mt-0.5 font-bold text-white">{selectedBooking.recipientName}</p>
                  <p className="font-mono text-sky-100 tabular-nums">{selectedBooking.recipientPhone}</p>
                </div>
                <div>
                  <span className="text-sky-200/80">{t('bookedOn')}</span>
                  <p className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                    {formatShortDate(selectedBooking.createdAt)}
                  </p>
                  <p className="truncate text-sky-100/90">{facility?.name}</p>
                </div>
              </div>

              {selectedBooking.deliveryNotes && (
                <div className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-xs text-sky-50">
                  {t('notePrefix')} {selectedBooking.deliveryNotes}
                </div>
              )}
            </section>

            {/* Drop-off Address & Format Tips (shown while awaiting drop-off) */}
            {selectedBooking.status === 'booked' && facility && (
              <section className="space-y-3 rounded-[22px] border border-[#0B3C5D]/12 bg-white p-4 shadow-[0_4px_16px_rgba(11,60,93,0.04)] dark:border-sky-300/15 dark:bg-[#0D2134]">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                    {t('dropOffInstructionsTitle')}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t('dropOffInstructionsSub')}
                  </p>
                </div>
                <div className="rounded-xl border border-[#0B3C5D]/15 bg-[#FAFDFE] p-3 dark:border-sky-300/20 dark:bg-[#091A2A]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#0A7EA4] dark:text-sky-300">
                      {t('facilityDropOffAddr')}
                    </span>
                    <CopyButton
                      text={facility.facilityAddress}
                      ariaLabel={`${t('copyBtn')} ${t('facilityDropOffAddr')}`}
                    />
                  </div>
                  <div className="mt-1.5">
                    <FormattedAddress
                      address={facility.facilityAddress}
                      city={facility.city}
                      country={facility.country}
                      showCityCountry
                    />
                  </div>
                </div>
                {personalizedTips && (
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/75 p-3 dark:border-amber-500/25 dark:bg-amber-950/30">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {t('addressFormatTipsTitle')}
                      </span>
                      <CopyButton
                        text={personalizedTips}
                        label={t('copyFormatBtn')}
                        ariaLabel={t('copyFormatBtn')}
                      />
                    </div>
                    <FormattedAddressGuide text={personalizedTips} />
                  </div>
                )}
              </section>
            )}
          </div>

          <div className="space-y-4 lg:col-span-7">
            {/* Flight-Path Progress Tracker & Timeline */}
            <section className="rounded-[22px] border border-[#0B3C5D]/10 bg-white p-4 shadow-[0_4px_16px_rgba(11,60,93,0.04)] dark:border-sky-300/12 dark:bg-[#0D2134]">
              <h2 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('flightParcelTimeline')}
              </h2>

              {/* Connected Flight-Path Nodes — aligned mathematically on all viewports */}
              {selectedBooking.status === 'cancelled' ? (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200">
                  {t('statusCancelled')}
                </div>
              ) : (
              <div className="relative mt-4 flex items-start justify-between">
                <div className="absolute top-3 right-[10%] left-[10%] h-0.5 bg-slate-200 dark:bg-slate-700" aria-hidden="true">
                  <div
                    className="h-full bg-[#0A7EA4] transition-all duration-300"
                    style={{
                      width: `${(Math.max(0, currentStageIndex) / (STATUS_SEQUENCE.length - 1)) * 100}%`,
                    }}
                  />
                </div>
                {STATUS_SEQUENCE.map((step, idx) => {
                  const isCompleted = idx < currentStageIndex;
                  const isCurrent = idx === currentStageIndex;
                  const shortStepLabel =
                    step === 'ready_for_pickup'
                      ? t('shortPickup')
                      : step === 'in_transit'
                        ? t('shortTransit')
                        : packageStatusLabel(step).split(' ')[0];
                  return (
                    <div key={step} className="relative z-10 flex w-1/5 flex-col items-center text-center">
                      <div
                        className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                          isCurrent
                            ? 'border-[#F26430] bg-[#F26430] text-white shadow-xs'
                            : isCompleted
                              ? 'border-[#0A7EA4] bg-[#0A7EA4] text-white'
                              : 'border-slate-200 bg-white text-slate-300 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-600'
                        }`}
                      >
                        {isCurrent ? (
                          <Plane className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        )}
                      </div>
                      <p
                        className={`mt-1.5 text-[10px] leading-tight ${
                          isCurrent
                            ? 'font-bold text-[#F26430] dark:text-[#FF8C3B]'
                            : isCompleted
                              ? 'font-semibold text-[#0B3C5D] dark:text-slate-200'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {shortStepLabel}
                      </p>
                    </div>
                  );
                })}
              </div>
              )}

              <ol className="mt-5 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
                {[...selectedBooking.timeline].reverse().map((event, idx) => (
                  <li key={`${event.status}-${event.timestamp}-${idx}`} className="relative flex gap-3">
                    <div className="flex flex-col items-center">
                      <div
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                          idx === 0
                            ? 'bg-[#F26430] text-white'
                            : 'bg-[#E9F5FA] text-[#0A7EA4] dark:bg-sky-950/70 dark:text-sky-300'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                      {idx < selectedBooking.timeline.length - 1 && (
                        <div className="mt-1 h-full w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 pb-2">
                      <p className="text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                        {packageStatusLabel(event.status)}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{event.note}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                        {formatDateTime(event.timestamp)} · {event.location}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Items & Fee Breakdown */}
            <section className="rounded-[22px] border border-[#0B3C5D]/10 bg-white p-4 shadow-[0_4px_16px_rgba(11,60,93,0.04)] dark:border-sky-300/12 dark:bg-[#0D2134]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                  {t('itemsFeeBreakdown')}
                </h2>
                {canManage && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingBooking({
                          ...selectedBooking,
                          items: selectedBooking.items.map((i) => ({ ...i })),
                        })
                      }
                      className="pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#E9F5FA] px-3 text-xs font-bold text-[#0B3C5D] hover:bg-[#0B3C5D] hover:text-white dark:bg-sky-950/70 dark:text-sky-200 dark:hover:bg-[#0A7EA4] dark:hover:text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('manageBookingItems')}
                    </button>
                    {confirmCancelId === selectedBooking.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            const code = selectedBooking.trackingCode;
                            const res = await deleteBooking(selectedBooking.id);
                            if (res.ok) {
                              setConfirmCancelId(null);
                              setSelectedId(null);
                              showFeedback(t('bookingCancelledToast', { trackingCode: code }));
                            } else if (res.error) {
                              showFeedback(res.error);
                            }
                          }}
                          className="pressable min-h-[34px] rounded-full bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
                        >
                          {t('confirmCancelBooking')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="pressable min-h-[34px] rounded-full border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-white/10"
                        >
                          {t('keepBooking')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(selectedBooking.id)}
                        className="pressable inline-flex min-h-[34px] items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:bg-transparent dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('cancelBooking')}
                      </button>
                    )}
                  </div>
                )}
              </div>
              {!canManage && (
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                  {t('lockedAfterReceiveNote')}
                </p>
              )}
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {selectedBooking.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.itemType}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {item.quantity} {item.unit}
                        {confirmed && <> × {formatMoney(item.unitRate, selectedBooking.currency)}</>}
                        {item.description ? ` · ${item.description}` : ''}
                      </p>
                    </div>
                    {confirmed ? (
                      <p className="shrink-0 font-mono text-sm font-bold text-[#0B3C5D] tabular-nums dark:text-sky-300">
                        {formatMoney(item.lineTotal, selectedBooking.currency)}
                      </p>
                    ) : (
                      <span className="shrink-0 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        {t('pendingScaleShort')}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {confirmed ? (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {t('hubConfirmedBadge')}
                      {selectedBooking.confirmedWeightKg !== undefined && (
                        <> · <span className="font-mono tabular-nums">{selectedBooking.confirmedWeightKg} kg</span></>
                      )}
                    </span>
                    {selectedBooking.confirmedAt && (
                      <span className="font-mono text-[11px] text-emerald-700 tabular-nums dark:text-emerald-300">
                        {formatShortDate(selectedBooking.confirmedAt)}
                        {selectedBooking.confirmedBy ? ` · ${selectedBooking.confirmedBy}` : ''}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                      <span>{t('subtotalLabel')} ({selectedBooking.currency})</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(selectedBooking.subtotalAmount ?? selectedBooking.subtotal, selectedBooking.currency)}
                      </span>
                    </div>
                    {(selectedBooking.tierDiscountAmount ?? 0) > 0 && (
                      <div className="flex items-center justify-between text-[#0A7EA4] dark:text-sky-300">
                        <span>
                          {t('tierDiscountLine', {
                            tier: 'Member',
                            percent: selectedBooking.tierDiscountPercent ?? 0,
                          })}
                        </span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatMoney(selectedBooking.tierDiscountAmount ?? 0, selectedBooking.currency)}
                        </span>
                      </div>
                    )}
                    {selectedBooking.promoCodeUsed && (selectedBooking.promoDiscountAmount ?? 0) > 0 && (
                      <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
                        <span>{t('promoDiscountLine', { code: selectedBooking.promoCodeUsed })}</span>
                        <span className="font-mono font-bold tabular-nums">
                          -{formatMoney(selectedBooking.promoDiscountAmount ?? 0, selectedBooking.currency)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between pt-1">
                    <span className="font-bold text-[#0B3C5D] dark:text-slate-100">
                      {t('confirmedDueLabel')} ({selectedBooking.currency})
                    </span>
                    <div className="text-right">
                      <p className="font-mono text-base font-extrabold text-[#F26430] tabular-nums dark:text-[#FF8C3B]">
                        {totalPair.primary}
                      </p>
                      {state.settings.showMmkEquivalent && selectedBooking.currency !== 'MMK' && (
                        <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                          ≈ {formatMoney(selectedBooking.totalMmkSnapshot, 'MMK')} {t('snapshotSuffix')}
                        </p>
                      )}
                    </div>
                  </div>

                  {selectedBooking.pointsAwarded && (selectedBooking.pointsEarned ?? 0) > 0 && (
                    <div className="flex items-center justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-700/40 dark:bg-emerald-950/35 dark:text-emerald-200">
                      <span>{t('pointsEarnedLabel')}</span>
                      <span className="font-mono tabular-nums">
                        +{selectedBooking.pointsEarned} {t('loyaltyPointsUnit')}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {((selectedBooking.tierDiscountAmount ?? 0) > 0 || selectedBooking.promoCodeUsed) && (
                    <div className="space-y-1 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 text-xs dark:border-sky-300/15 dark:bg-[#091A2A]">
                      {(selectedBooking.tierDiscountAmount ?? 0) > 0 && (
                        <div className="flex items-center justify-between text-[#0A7EA4] dark:text-sky-300">
                          <span>
                            {t('tierDiscountLine', {
                              tier: 'Member',
                              percent: selectedBooking.tierDiscountPercent ?? 0,
                            })}
                          </span>
                          <span className="font-mono font-bold tabular-nums">
                            -{formatMoney(selectedBooking.tierDiscountAmount ?? 0, selectedBooking.currency)}
                          </span>
                        </div>
                      )}
                      {selectedBooking.promoCodeUsed && (
                        <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
                          <span>{t('promoDiscountLine', { code: selectedBooking.promoCodeUsed })}</span>
                          <span className="font-mono font-bold tabular-nums">
                            -{formatMoney(selectedBooking.promoDiscountAmount ?? 0, selectedBooking.currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/75 p-3 text-xs dark:border-amber-500/25 dark:bg-amber-950/30">
                    <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-amber-900 dark:text-amber-200">
                        {t('awaitingWeightPriceTitle')}
                      </p>
                      <p className="mt-0.5 leading-relaxed text-amber-900/85 dark:text-amber-100/85">
                        {t('awaitingWeightPriceBody')}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>

        {editingBooking && (
          <BookingItemsEditorModal
            booking={editingBooking}
            rateCard={trip?.rateCard || []}
            mode="user"
            onClose={() => setEditingBooking(null)}
            onSave={async (patch) => {
              const res = await updateBookingDetails(editingBooking.id, patch);
              if (res.ok) {
                const code = editingBooking.trackingCode;
                setEditingBooking(null);
                showFeedback(t('bookingUpdatedToast', { trackingCode: code }));
              }
              return res;
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="animate-view-enter space-y-4 px-4 py-4 md:px-6 md:py-6">
      {feedback && (
        <div
          role="status"
          className="animate-card-in rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-700/40 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {feedback}
        </div>
      )}
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[#0B3C5D] dark:text-slate-100">
          {t('navMyPackages')}
        </h1>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {userBookings.length}{' '}
          {userBookings.length === 1 ? t('shipmentsTrackedSingle') : t('shipmentsTrackedPlural')}
        </p>
      </div>

      {/* Compact non-scrollable status stage tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#0B3C5D]/10 bg-slate-100/90 p-1 dark:border-sky-300/15 dark:bg-[#0D2134] sm:inline-flex sm:flex-wrap sm:items-center">
        {(['all', ...STATUS_SEQUENCE] as const).map((status) => {
          const isActive = statusFilter === status;
          const label = status === 'all' ? t('statusAll') : packageStageShortLabel(status);
          return (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`pressable min-h-[30px] truncate rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                isActive
                  ? 'bg-[#0B3C5D] text-white shadow-xs dark:bg-[#0A7EA4]'
                  : 'bg-white/75 text-slate-600 hover:bg-white hover:text-[#0B3C5D] dark:bg-[#112A42]/70 dark:text-slate-300 dark:hover:bg-[#163654] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {filteredBookings.length === 0 ? (
        <div className="rounded-3xl border border-[#0B3C5D]/10 bg-white p-8 text-center dark:border-sky-300/12 dark:bg-[#0D2134]">
          <Package className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h2 className="mt-3 font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
            {userBookings.length === 0 ? t('noPackagesTitle') : t('noPackagesFilteredTitle')}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {userBookings.length === 0 ? t('noPackagesSubtitle') : t('noPackagesFilteredSubtitle')}
          </p>
          {userBookings.length === 0 && (
            <button
              type="button"
              onClick={onExploreTrips}
              className="pressable mt-4 min-h-[42px] rounded-full bg-[#F26430] px-5 text-xs font-bold text-white hover:bg-[#DC501F]"
            >
              {t('browseDepartures')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {filteredBookings.map((booking) => {
            const trip = state.trips.find((tTrip) => tTrip.id === booking.tripId);
            const facility = facilitiesById[booking.facilityId];
            const originCountry =
              facility?.country ||
              (facility ? regionLabel(facility.region) : trip?.originCity || 'Origin');
            const confirmed = isPricingConfirmed(booking);
            const totalPair = formatPricePair(
              booking.totalAmount,
              booking.currency,
              booking.mmkFxRateSnapshot,
              state.settings,
            );
            return (
              <button
                key={booking.id}
                type="button"
                onClick={() => setSelectedId(booking.id)}
                className="card-interactive block w-full overflow-hidden rounded-[22px] border border-[#0B3C5D]/10 bg-white text-left shadow-[0_4px_14px_rgba(11,60,93,0.04)] hover:border-[#0A7EA4]/40 hover:shadow-[0_10px_24px_rgba(11,60,93,0.08)] dark:border-sky-300/12 dark:bg-[#0D2134]"
              >
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-1.5 font-mono font-semibold text-[#0A7EA4] tabular-nums dark:text-sky-300">
                      <CountryFlag region={facility?.region} className="h-3.5 w-5" />
                      <span className="truncate">{booking.trackingCode}</span>
                    </span>
                    <span className={`shrink-0 font-bold ${STATUS_TEXT_COLOR[booking.status]}`}>
                      {packageStatusLabel(booking.status)}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-display text-base font-extrabold text-[#0B3C5D] dark:text-white">
                        <span className="truncate">{originCountry}</span>
                        <Plane className="h-3.5 w-3.5 shrink-0 text-[#F26430]" aria-hidden="true" />
                        <span className="truncate">{trip?.destinationCity || t('destinationMyanmar')}</span>
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        {booking.items.length}{' '}
                        {booking.items.length === 1 ? t('itemSingle') : t('itemPlural')} ·{' '}
                        {trip?.tripCode || t('scheduledFallback')}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {confirmed ? (
                        <div className="text-right">
                          <p className="font-mono text-sm font-bold text-[#0B3C5D] tabular-nums dark:text-sky-200">
                            {totalPair.primary}
                          </p>
                          <p className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                            {booking.confirmedWeightKg !== undefined
                              ? `${booking.confirmedWeightKg} kg`
                              : totalPair.mmkEquivalent || t('hubConfirmedShort')}
                          </p>
                        </div>
                      ) : (
                        <div className="text-right">
                          <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                            {t('pendingScaleShort')}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            {t('awaitingHubWeighIn')}
                          </p>
                        </div>
                      )}
                      <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
