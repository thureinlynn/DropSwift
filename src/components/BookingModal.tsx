import React, { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Plus, Scale, Tag, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import type { Facility, PackageItem, PromoCode, ShipmentTrip } from '../types/domain';
import {
  calculateBookingTotals,
  calculatePackageItemLineTotal,
  formatShortDate,
} from '../utils/cargoLogic';
import { formatMoney, formatPricePair, getEffectiveFxRate } from '../utils/currency';
import {
  calculateBookingDiscounts,
  computeUserTierStatus,
  validatePromoCode,
} from '../utils/loyalty';
import { CountryFlag } from './CountryFlag';
import { ModalPortal } from './ModalPortal';

interface BookingModalProps {
  trip: ShipmentTrip | null;
  facility: Facility | null;
  initialDraftItems?: Array<{
    rateCardItemId: string;
    quantity: number;
    description?: string;
  }>;
  initialPromoCode?: string;
  onClose: () => void;
  onBooked: (trackingCode: string) => void;
}

interface DraftLine {
  key: string;
  rateCardItemId: string;
  quantity: string;
  description: string;
}

export function BookingModal({
  trip,
  facility,
  initialDraftItems,
  initialPromoCode,
  onClose,
  onBooked,
}: BookingModalProps) {
  const { currentUser, state, promoCodes, loyaltyConfig, createBooking } = useApp();
  const { t } = useI18n();

  const [recipientName, setRecipientName] = useState(currentUser?.name || '');
  const [recipientPhone, setRecipientPhone] = useState(currentUser?.phone || '');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>(() => {
    if (initialDraftItems && initialDraftItems.length > 0) {
      return initialDraftItems.map((item, idx) => ({
        key: `line-${Date.now()}-${idx}`,
        rateCardItemId:
          trip?.rateCard.some((r) => r.id === item.rateCardItemId)
            ? item.rateCardItemId
            : trip?.rateCard[0]?.id || '',
        quantity: String(item.quantity > 0 ? item.quantity : 1),
        description: item.description || '',
      }));
    }
    return [
      {
        key: `line-${Date.now()}`,
        rateCardItemId: trip?.rateCard[0]?.id || '',
        quantity: '1',
        description: '',
      },
    ];
  });

  const [promoInput, setPromoInput] = useState(() => (initialPromoCode || '').trim().toUpperCase());
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const computedItems = useMemo<PackageItem[]>(() => {
    if (!trip) return [];
    const result: PackageItem[] = [];
    for (const line of lines) {
      const rateItem =
        trip.rateCard.find((r) => r.id === line.rateCardItemId) || trip.rateCard[0];
      const qty = parseFloat(line.quantity);
      if (!rateItem || !Number.isFinite(qty) || qty <= 0) continue;
      result.push({
        id: `item-${line.key}`,
        rateCardItemId: rateItem.id,
        itemType: rateItem.itemType,
        unit: rateItem.unit,
        quantity: qty,
        unitRate: rateItem.rate,
        lineTotal: calculatePackageItemLineTotal(rateItem, qty),
        description: line.description.trim() || undefined,
      });
    }
    return result;
  }, [lines, trip]);

  const tierStatus = useMemo(
    () => computeUserTierStatus(currentUser?.points ?? 0, loyaltyConfig),
    [currentUser?.points, loyaltyConfig],
  );

  const effectiveFx = facility
    ? getEffectiveFxRate(facility.currency, state.settings.customFxToMmk, facility.mmkFxRate)
    : 1;

  const rawTotals = useMemo(
    () =>
      facility
        ? calculateBookingTotals(computedItems, facility.currency, effectiveFx)
        : { subtotal: 0, handlingFee: 0, totalAmount: 0, totalMmkSnapshot: 0 },
    [computedItems, effectiveFx, facility],
  );

  // Auto-apply initialPromoCode if provided from AI assistant draft
  useEffect(() => {
    if (!initialPromoCode || !facility) return;
    const res = validatePromoCode({
      promoCodes,
      codeInput: initialPromoCode,
      facilityId: facility.id,
      subtotalMmk: rawTotals.totalMmkSnapshot,
    });
    if (res.valid) {
      setAppliedPromoCode(res.promo.code);
      setPromoError(null);
    } else {
      setAppliedPromoCode(null);
      setPromoError(res.reason);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPromoCode, facility?.id]);

  // Keep applied promo validated when cart items or promos update
  const appliedPromo: PromoCode | null = useMemo(() => {
    if (!appliedPromoCode || !facility) return null;
    const res = validatePromoCode({
      promoCodes,
      codeInput: appliedPromoCode,
      facilityId: facility.id,
      subtotalMmk: rawTotals.totalMmkSnapshot,
    });
    return res.valid ? res.promo : null;
  }, [appliedPromoCode, facility, promoCodes, rawTotals.totalMmkSnapshot]);

  useEffect(() => {
    if (!appliedPromoCode || !facility) return;
    const res = validatePromoCode({
      promoCodes,
      codeInput: appliedPromoCode,
      facilityId: facility.id,
      subtotalMmk: rawTotals.totalMmkSnapshot,
    });
    if (!res.valid) {
      setPromoError(res.reason);
      setAppliedPromoCode(null);
    }
  }, [appliedPromoCode, facility, promoCodes, rawTotals.totalMmkSnapshot]);

  const discountCalc = useMemo(
    () =>
      facility
        ? calculateBookingDiscounts({
            subtotal: rawTotals.subtotal,
            handlingFee: 0,
            currency: facility.currency,
            fxRateToMmk: effectiveFx,
            tierDiscountPercent: tierStatus.discountPercent,
            promo: appliedPromo,
          })
        : {
            subtotalAmount: 0,
            handlingFee: 0,
            tierDiscountPercent: 0,
            tierDiscountAmount: 0,
            afterTierAmount: 0,
            promoDiscountAmount: 0,
            finalTotalAmount: 0,
            finalTotalMmk: 0,
          },
    [appliedPromo, effectiveFx, facility, rawTotals.subtotal, tierStatus.discountPercent],
  );

  if (!trip || !facility) return null;

  const finalPricePair = formatPricePair(
    discountCalc.finalTotalAmount,
    facility.currency,
    effectiveFx,
    state.settings,
  );

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}-${prev.length}`,
        rateCardItemId: trip.rateCard[0]?.id || '',
        quantity: '1',
        description: '',
      },
    ]);
  };

  const removeLine = (key: string) => {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  };

  const updateLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const handleApplyPromo = () => {
    setPromoError(null);
    const res = validatePromoCode({
      promoCodes,
      codeInput: promoInput,
      facilityId: facility.id,
      subtotalMmk: rawTotals.totalMmkSnapshot,
    });
    if (!res.valid) {
      setAppliedPromoCode(null);
      setPromoError(res.reason);
      return;
    }
    setPromoInput(res.promo.code);
    setAppliedPromoCode(res.promo.code);
    setPromoError(null);
  };

  const handleRemovePromo = () => {
    setAppliedPromoCode(null);
    setPromoInput('');
    setPromoError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!recipientName.trim() || !recipientPhone.trim()) {
      setError(t('errRecipientRequired'));
      return;
    }
    if (trip.rateCard.length === 0) {
      setError(t('errItemsRequired'));
      return;
    }
    const hasInvalidLine = lines.some((line) => {
      const qty = parseFloat(line.quantity);
      return !Number.isFinite(qty) || qty <= 0;
    });
    if (hasInvalidLine || computedItems.length === 0 || computedItems.length !== lines.length) {
      setError(t('errItemsRequired'));
      return;
    }
    setSubmitting(true);
    try {
      const res = await createBooking({
        tripId: trip.id,
        recipientName,
        recipientPhone,
        deliveryNotes,
        items: computedItems,
        promoCode: appliedPromo?.code,
      });
      if (!res.ok || !res.booking) {
        setError(res.error || t('errSaveBooking'));
        return;
      }
      onBooked(res.booking.trackingCode);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-[#072942]/55 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-modal-title"
      >
        <div
          className="animate-sheet-up flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
        >
        <div className="shrink-0 border-b border-slate-100 px-5 py-4 dark:border-sky-300/10">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-600 sm:hidden" aria-hidden="true" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 font-mono text-xs font-medium text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                <CountryFlag region={facility.region} className="h-3.5 w-5" />
                {trip.tripCode} · {t('departsPrefix')} {formatShortDate(trip.departureDate)}
              </p>
              <h2 id="booking-modal-title" className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('bookingModalTitle', { origin: trip.originCity, destination: trip.destinationCity })}
              </h2>
              {/* User Tier Discount Indicator */}
              <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-[#1B365D]/15 bg-[#E9F5FA]/70 px-2 py-0.5 text-[11px] font-bold text-[#1B365D] tabular-nums dark:border-sky-300/20 dark:bg-[#112A42] dark:text-[#7DD3FC]">
                <Award className="h-3.5 w-3.5 shrink-0 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                <span>
                  {tierStatus.tier} · {t('loyaltyDiscountLabel', { percent: tierStatus.discountPercent })}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close booking form"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {/* Items */}
            <section>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('shipmentItems')}
                </h3>
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-[#0A7EA4] hover:bg-[#E9F5FA] dark:text-[#38BDF8] dark:hover:bg-[#132E47]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('addItem')}
                </button>
              </div>

              <div className="mt-2.5 space-y-3">
                {lines.map((line, index) => {
                  const selectedRate = trip.rateCard.find((r) => r.id === line.rateCardItemId);
                  return (
                    <div
                      key={line.key}
                      className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-sky-300/15 dark:bg-[#112A42]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`rate-${line.key}`}
                          className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          {t('itemCategoryLabel', { num: index + 1 })}
                        </label>
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeLine(line.key)}
                            aria-label={`Remove item ${index + 1}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white hover:text-red-600 dark:hover:bg-white/10 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <select
                        id={`rate-${line.key}`}
                        value={line.rateCardItemId}
                        onChange={(e) => updateLine(line.key, { rateCardItemId: e.target.value })}
                        className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]"
                      >
                        {trip.rateCard.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.itemType} — {formatMoney(r.rate, facility.currency)} / {r.unit}
                          </option>
                        ))}
                      </select>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label
                            htmlFor={`qty-${line.key}`}
                            className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                          >
                            {t('qtyLabel', { unit: selectedRate?.unit || 'unit' })}
                          </label>
                          <input
                            id={`qty-${line.key}`}
                            type="number"
                            step={selectedRate?.unit === 'kg' ? 'any' : '1'}
                            min={selectedRate?.unit === 'kg' ? '0.1' : '1'}
                            required
                            value={line.quantity}
                            onChange={(e) => updateLine(line.key, { quantity: e.target.value })}
                            className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]"
                          />
                        </div>
                        <div className="col-span-2">
                          <label
                            htmlFor={`desc-${line.key}`}
                            className="block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                          >
                            {t('descriptionOptional')}
                          </label>
                          <input
                            id={`desc-${line.key}`}
                            type="text"
                            value={line.description}
                            onChange={(e) => updateLine(line.key, { description: e.target.value })}
                            placeholder={t('descriptionPlaceholder')}
                            className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {selectedRate?.minCharge
                            ? `${t('minChargePrefix')} ${formatMoney(selectedRate.minCharge, facility.currency)}`
                            : selectedRate?.note || t('standardAirCargo')}
                        </span>
                        <span className="font-mono font-semibold text-[#1B365D] tabular-nums dark:text-[#7DD3FC]">
                          {selectedRate
                            ? formatMoney(
                                calculatePackageItemLineTotal(
                                  selectedRate,
                                  Math.max(0, parseFloat(line.quantity) || 0),
                                ),
                                facility.currency,
                              )
                            : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Recipient info */}
            <section className="space-y-3 border-t border-slate-100 pt-4 dark:border-sky-300/10">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('recipientDetails')}
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="book-recipient"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t('recipientName')}
                  </label>
                  <input
                    id="book-recipient"
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="book-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t('recipientPhone')}
                  </label>
                  <input
                    id="book-phone"
                    type="tel"
                    required
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    placeholder="+95 9 ..."
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="book-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {t('deliveryNotesOptional')}
                </label>
                <textarea
                  id="book-notes"
                  rows={2}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder={t('deliveryNotesPlaceholder')}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]"
                />
              </div>
            </section>

            {/* Promo Code Input & Instant Validation */}
            <section className="space-y-2 border-t border-slate-100 pt-4 dark:border-sky-300/10">
              <label
                htmlFor="book-promo-code"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                <Tag className="h-3.5 w-3.5 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                {t('promoCodeLabel')}
              </label>
              <div className="flex gap-2">
                <input
                  id="book-promo-code"
                  type="text"
                  value={promoInput}
                  onChange={(e) => {
                    setPromoInput(e.target.value.toUpperCase());
                    if (promoError) setPromoError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyPromo();
                    }
                  }}
                  placeholder={t('promoCodePlaceholder')}
                  className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm uppercase text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:text-slate-400 focus:border-[#1B365D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]"
                />
                {appliedPromo ? (
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="pressable shrink-0 whitespace-nowrap rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-sky-300/20 dark:bg-[#112A42] dark:text-slate-200 dark:hover:bg-white/10"
                  >
                    {t('removePromoBtn')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="pressable shrink-0 whitespace-nowrap rounded-xl bg-[#1B365D] px-4 text-xs font-bold text-white hover:bg-[#0B3C5D] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                  >
                    {t('applyPromoBtn')}
                  </button>
                )}
              </div>

              {appliedPromo && (
                <p
                  role="status"
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-700/40 dark:bg-emerald-950/45 dark:text-emerald-200"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {t('promoAppliedBadge', { code: appliedPromo.code })} — {appliedPromo.description}
                  </span>
                </p>
              )}

              {promoError && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/45 dark:text-red-300"
                >
                  {promoError}
                </p>
              )}
            </section>

            {/* Crystal-Clear Itemized Fee Breakdown + Hub Confirmation Note */}
            <section className="space-y-2.5 rounded-2xl border border-[#1B365D]/15 bg-[#F8FBFD] p-4 text-xs dark:border-sky-300/20 dark:bg-[#091A2A]">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>{t('subtotalLabel')} ({facility.currency})</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatMoney(discountCalc.subtotalAmount, facility.currency)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[#0A7EA4] dark:text-sky-300">
                  <span>
                    {t('tierDiscountLine', {
                      tier: tierStatus.tier,
                      percent: discountCalc.tierDiscountPercent,
                    })}
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {discountCalc.tierDiscountAmount > 0
                      ? `-${formatMoney(discountCalc.tierDiscountAmount, facility.currency)}`
                      : formatMoney(0, facility.currency)}
                  </span>
                </div>

                {discountCalc.promoCodeUsed && (
                  <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-300">
                    <span>{t('promoDiscountLine', { code: discountCalc.promoCodeUsed })}</span>
                    <span className="font-mono font-bold tabular-nums">
                      -{formatMoney(discountCalc.promoDiscountAmount, facility.currency)}
                    </span>
                  </div>
                )}

                <div className="flex items-baseline justify-between border-t border-slate-200/80 pt-2.5 dark:border-sky-300/15">
                  <span className="text-sm font-extrabold text-[#1B365D] dark:text-white">
                    {t('estimatedTotal')} ({facility.currency})
                  </span>
                  <div className="text-right">
                    <p className="font-mono text-base font-extrabold tabular-nums text-[#F26430] dark:text-[#FF8C3B]">
                      {finalPricePair.primary}
                    </p>
                    {finalPricePair.mmkEquivalent && (
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {finalPricePair.mmkEquivalent}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50/75 p-2.5 text-[11px] dark:border-amber-500/25 dark:bg-amber-950/30">
                <Scale className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <p className="leading-relaxed text-amber-900/90 dark:text-amber-100/85">
                  {t('estimatedEstimateNote')}
                </p>
              </div>
            </section>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </p>
            )}
          </div>

          <div className="shrink-0 border-t border-slate-100 bg-white px-5 py-3.5 pb-safe dark:border-sky-300/10 dark:bg-[#0D2134]">
            <button
              type="submit"
              disabled={submitting}
              className="pressable min-h-[48px] w-full rounded-2xl bg-[#F26430] text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#DC501F] disabled:opacity-60"
            >
              {submitting ? t('pleaseWait') : t('confirmBooking')}
            </button>
          </div>
        </form>
        </div>
      </div>
    </ModalPortal>
  );
}

