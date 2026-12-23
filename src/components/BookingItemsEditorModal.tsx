import React, { useMemo, useState } from 'react';
import { Plus, Scale, Trash2, X } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import type { PackageBooking, PackageItem, RateCardItem } from '../types/domain';
import {
  calculateBookingTotals,
  calculatePackageItemLineTotal,
  calculateTotalWeightKg,
  validateBookingItems,
} from '../utils/cargoLogic';
import { formatMoney } from '../utils/currency';
import { ModalPortal } from './ModalPortal';

interface BookingItemsEditorModalProps {
  booking: PackageBooking;
  rateCard?: RateCardItem[];
  mode: 'user' | 'admin';
  onClose: () => void;
  onSave: (patch: {
    recipientName: string;
    recipientPhone: string;
    deliveryNotes?: string;
    items: PackageItem[];
    confirmedWeightKg?: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
}

export function BookingItemsEditorModal({
  booking,
  rateCard = [],
  mode,
  onClose,
  onSave,
}: BookingItemsEditorModalProps) {
  const { t } = useI18n();
  const [recipientName, setRecipientName] = useState(booking.recipientName);
  const [recipientPhone, setRecipientPhone] = useState(booking.recipientPhone);
  const [deliveryNotes, setDeliveryNotes] = useState(booking.deliveryNotes || '');
  const [items, setItems] = useState<PackageItem[]>(() =>
    booking.items.map((item) => ({ ...item })),
  );
  const [confirmedWeightInput, setConfirmedWeightInput] = useState<string>(
    booking.confirmedWeightKg !== undefined ? String(booking.confirmedWeightKg) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isAdmin = mode === 'admin';

  const recomputeLine = (item: PackageItem): PackageItem => {
    const matchedPreset = rateCard.find((r) => r.id === item.rateCardItemId);
    const rateSpec: RateCardItem = {
      id: item.rateCardItemId,
      itemType: item.itemType,
      unit: item.unit,
      rate: item.unitRate,
      minCharge:
        matchedPreset && matchedPreset.rate === item.unitRate && matchedPreset.unit === item.unit
          ? matchedPreset.minCharge
          : undefined,
    };
    return {
      ...item,
      lineTotal: calculatePackageItemLineTotal(rateSpec, item.quantity),
    };
  };

  const updateItem = (idx: number, patch: Partial<PackageItem>) => {
    setError(null);
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        return recomputeLine({ ...item, ...patch });
      }),
    );
  };

  const applyPreset = (idx: number, presetId: string) => {
    setError(null);
    if (presetId === '__custom__') {
      updateItem(idx, { rateCardItemId: `custom-${Date.now()}` });
      return;
    }
    const preset = rateCard.find((r) => r.id === presetId);
    if (!preset) return;
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const safeQty =
          preset.unit === 'kg'
            ? item.quantity > 0
              ? item.quantity
              : 1
            : Math.max(1, Math.round(item.quantity || 1));
        return recomputeLine({
          ...item,
          rateCardItemId: preset.id,
          itemType: preset.itemType,
          unit: preset.unit,
          unitRate: preset.rate,
          quantity: safeQty,
        });
      }),
    );
  };

  const addItem = () => {
    setError(null);
    const defaultPreset = rateCard[0];
    const newItem: PackageItem = defaultPreset
      ? recomputeLine({
          id: `item-${Date.now()}-${items.length}`,
          rateCardItemId: defaultPreset.id,
          itemType: defaultPreset.itemType,
          unit: defaultPreset.unit,
          quantity: 1,
          unitRate: defaultPreset.rate,
          lineTotal: defaultPreset.rate,
          description: '',
        })
      : {
          id: `item-${Date.now()}-${items.length}`,
          rateCardItemId: `custom-${Date.now()}`,
          itemType: '',
          unit: 'kg',
          quantity: 1,
          unitRate: 0,
          lineTotal: 0,
          description: '',
        };
    setItems((prev) => [...prev, newItem]);
  };

  const removeItem = (idx: number) => {
    setError(null);
    setItems((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const totals = useMemo(
    () => calculateBookingTotals(items, booking.currency, booking.mmkFxRateSnapshot),
    [booking.currency, booking.mmkFxRateSnapshot, items],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!recipientName.trim() || !recipientPhone.trim()) {
      setError(t('errRecipientRequired'));
      return;
    }
    const validation = validateBookingItems(items);
    if (!validation.ok) {
      setError(items.length === 0 ? t('errBookingEmpty') : t('errInvalidItemQty'));
      return;
    }
    const parsedWeight = parseFloat(confirmedWeightInput);
    const derivedWeight =
      Number.isFinite(parsedWeight) && parsedWeight > 0
        ? parsedWeight
        : calculateTotalWeightKg(items) || undefined;
    setSaving(true);
    try {
      const res = await onSave({
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim(),
        deliveryNotes: deliveryNotes.trim() || undefined,
        items: items.map((item) => ({
          ...item,
          itemType: item.itemType.trim(),
          description: item.description?.trim() || undefined,
        })),
        ...(isAdmin ? { confirmedWeightKg: derivedWeight } : {}),
      });
      if (!res.ok) {
        setError(res.error || t('errSaveBooking'));
      }
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]';

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-[#072942]/55 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-items-editor-title"
        onClick={onClose}
      >
        <div
          className="animate-sheet-up flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="shrink-0 border-b border-slate-100 px-5 py-4 dark:border-sky-300/10">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-600 sm:hidden" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {booking.trackingCode} · {booking.currency}
                </p>
                <h2
                  id="booking-items-editor-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  {isAdmin ? t('editBookingItems') : t('manageBookingItems')}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close booking items editor"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {/* Recipient info */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-bk-recipient"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t('recipientName')}
                  </label>
                  <input
                    id="edit-bk-recipient"
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label
                    htmlFor="edit-bk-phone"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t('recipientPhone')}
                  </label>
                  <input
                    id="edit-bk-phone"
                    type="tel"
                    required
                    value={recipientPhone}
                    onChange={(e) => setRecipientPhone(e.target.value)}
                    className={fieldCls}
                  />
                </div>
              </div>

              {/* Line items */}
              <section className="space-y-2.5 border-t border-slate-100 pt-3.5 dark:border-sky-300/10">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    {t('lineItemsLabel')} ({items.length})
                  </h3>
                  <button
                    type="button"
                    onClick={addItem}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-xs font-bold text-[#0A7EA4] hover:bg-[#E9F5FA] dark:text-[#38BDF8] dark:hover:bg-[#132E47]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('addItem')}
                  </button>
                </div>

                <div className="space-y-3">
                  {items.map((item, idx) => {
                    const matchedPreset = rateCard.find((r) => r.id === item.rateCardItemId);
                    const selectValue = matchedPreset ? matchedPreset.id : '__custom__';
                    return (
                      <div
                        key={item.id}
                        className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-sky-300/15 dark:bg-[#112A42]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                            {isAdmin ? `#${idx + 1}` : t('itemCategoryLabel', { num: idx + 1 })}
                          </span>
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeItem(idx)}
                              aria-label={`${t('removeItemLabel')} item ${idx + 1}`}
                              className="inline-flex min-h-[28px] items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-slate-500 hover:bg-white hover:text-red-600 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('removeItemLabel')}
                            </button>
                          )}
                        </div>

                        {rateCard.length > 0 && (
                          <div>
                            <label
                              htmlFor={`bk-preset-${item.id}`}
                              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                            >
                              {t('selectRatePreset')}
                            </label>
                            <select
                              id={`bk-preset-${item.id}`}
                              value={selectValue}
                              onChange={(e) => applyPreset(idx, e.target.value)}
                              className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                            >
                              {rateCard.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.itemType} — {formatMoney(r.rate, booking.currency)} / {r.unit}
                                </option>
                              ))}
                              {isAdmin && (
                                <option value="__custom__">{t('customItemPreset')}</option>
                              )}
                            </select>
                          </div>
                        )}

                        {isAdmin && (
                          <div>
                            <label
                              htmlFor={`bk-type-${item.id}`}
                              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                            >
                              {t('itemCategoryLabel', { num: idx + 1 })}
                            </label>
                            <input
                              id={`bk-type-${item.id}`}
                              type="text"
                              required
                              value={item.itemType}
                              onChange={(e) => updateItem(idx, { itemType: e.target.value })}
                              className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                            />
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label
                              htmlFor={`bk-qty-${item.id}`}
                              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                            >
                              {t('qtyLabel', { unit: item.unit })}
                            </label>
                            <input
                              id={`bk-qty-${item.id}`}
                              type="number"
                              step={item.unit === 'kg' ? 'any' : '1'}
                              min={item.unit === 'kg' ? '0.1' : '1'}
                              required
                              value={item.quantity}
                              onChange={(e) =>
                                updateItem(idx, { quantity: parseFloat(e.target.value) || 0 })
                              }
                              className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 tabular-nums focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                            />
                          </div>

                          {isAdmin ? (
                            <>
                              <div>
                                <label
                                  htmlFor={`bk-unit-${item.id}`}
                                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                                >
                                  {t('unitLabel')}
                                </label>
                                <select
                                  id={`bk-unit-${item.id}`}
                                  value={item.unit}
                                  onChange={(e) =>
                                    updateItem(idx, {
                                      unit: e.target.value as PackageItem['unit'],
                                    })
                                  }
                                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                                >
                                  <option value="kg">kg</option>
                                  <option value="piece">piece</option>
                                  <option value="box">box</option>
                                </select>
                              </div>
                              <div>
                                <label
                                  htmlFor={`bk-rate-${item.id}`}
                                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                                >
                                  {t('unitRateLabel')}
                                </label>
                                <input
                                  id={`bk-rate-${item.id}`}
                                  type="number"
                                  step="any"
                                  min="0"
                                  required
                                  value={item.unitRate}
                                  onChange={(e) =>
                                    updateItem(idx, { unitRate: parseFloat(e.target.value) || 0 })
                                  }
                                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 tabular-nums focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                                />
                              </div>
                            </>
                          ) : (
                            <div className="col-span-2 flex flex-col justify-end text-right">
                              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                {t('confirmedAtHubLabel')}
                              </span>
                            </div>
                          )}
                        </div>

                        <div>
                          <label
                            htmlFor={`bk-desc-${item.id}`}
                            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                          >
                            {t('descriptionOptional')}
                          </label>
                          <input
                            id={`bk-desc-${item.id}`}
                            type="text"
                            value={item.description || ''}
                            onChange={(e) => updateItem(idx, { description: e.target.value })}
                            placeholder={t('descriptionPlaceholder')}
                            className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500"
                          />
                        </div>

                        {isAdmin && (
                          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                            <span>{t('colTotal')}</span>
                            <span className="font-mono font-bold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                              {formatMoney(item.lineTotal, booking.currency)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Notes */}
              <div>
                <label
                  htmlFor="edit-bk-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {t('notesLabel')}
                </label>
                <textarea
                  id="edit-bk-notes"
                  rows={2}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                />
              </div>

              {/* Admin Confirmed Weight Field */}
              {isAdmin && (
                <div>
                  <label
                    htmlFor="edit-bk-weight"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    {t('confirmedWeightLabel')}
                  </label>
                  <input
                    id="edit-bk-weight"
                    type="number"
                    step="0.01"
                    min="0"
                    value={confirmedWeightInput}
                    onChange={(e) => setConfirmedWeightInput(e.target.value)}
                    placeholder={
                      calculateTotalWeightKg(items) > 0
                        ? String(calculateTotalWeightKg(items))
                        : 'e.g. 2.5'
                    }
                    className={`${fieldCls} font-mono tabular-nums`}
                  />
                </div>
              )}

              {/* Live Fee Breakdown (Admin) OR Pending Confirmation Notice (User) */}
              {isAdmin ? (
                <section className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-sky-300/15 dark:bg-[#112A42]">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>{t('subtotalCurrency', { currency: booking.currency })}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.subtotal, booking.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>{t('handlingDocFee')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(totals.handlingFee, booking.currency)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-slate-100 pt-2 text-sm dark:border-sky-300/10">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {t('totalLabel')} ({booking.currency})
                    </span>
                    <div className="text-right">
                      <p className="font-mono font-extrabold text-[#F26430] tabular-nums dark:text-[#FF8C3B]">
                        {formatMoney(totals.totalAmount, booking.currency)}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        ≈ {formatMoney(totals.totalMmkSnapshot, 'MMK')}
                      </p>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/75 p-3 text-xs dark:border-amber-500/25 dark:bg-amber-950/30">
                  <Scale className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                  <p className="leading-relaxed text-amber-950/90 dark:text-amber-100/90">
                    {t('bookingNoPriceBody')}
                  </p>
                </section>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
                >
                  {error}
                </p>
              )}
            </div>

            <div className="pb-safe flex shrink-0 gap-2 border-t border-slate-100 bg-white px-5 py-3.5 dark:border-sky-300/10 dark:bg-[#0D2134]">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="pressable min-h-[44px] flex-1 rounded-xl bg-[#0B3C5D] text-sm font-bold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
              >
                {saving ? t('pleaseWait') : t('saveChanges')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
