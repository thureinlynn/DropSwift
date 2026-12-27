import React, { useMemo, useState } from 'react';
import {
  Box,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Plus,
  Printer,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  BookingAddOn,
  BookingSource,
  DiscountType,
  Invoice,
  PackageBooking,
  PackageItem,
  PaymentMethod,
  PaymentRecord,
} from '../../types/domain';
import { convertToMmk, formatMoney } from '../../utils/currency';
import {
  calculatePackageItemLineTotal,
  formatShortDate,
} from '../../utils/cargoLogic';
import {
  BOOKING_SOURCE_LABELS,
  calculateLineItemTotal,
  calculateVolumetricWeightKg,
  computeInvoiceTotals,
  PAYMENT_METHOD_LABELS,
  resolveChargeableWeightKg,
} from '../../utils/posAccounting';
import { ModalPortal } from '../ModalPortal';
import { CountryFlag } from '../CountryFlag';
import { ReceiptPrintModal } from './ReceiptPrintModal';

interface AdminProxyBookingModalProps {
  preselectedTripId?: string;
  onClose: () => void;
  onCreated?: (result: { booking: PackageBooking; invoice: Invoice }) => void;
}

const QUICK_ADDON_PRESETS = [
  { label: 'Cargo Insurance', defaultAmount: 5 },
  { label: 'Fragile Handling', defaultAmount: 3 },
  { label: 'Local Pickup / Delivery Fee', defaultAmount: 4 },
];

export function AdminProxyBookingModal({
  preselectedTripId,
  onClose,
  onCreated,
}: AdminProxyBookingModalProps) {
  const {
    state,
    sortedTrips,
    facilitiesById,
    payments,
    activeShift,
    createAdminProxyBooking,
  } = useApp();

  const bookableTrips = useMemo(() => {
    const open = sortedTrips.filter((t) => t.status !== 'arrived');
    return open.length > 0 ? open : sortedTrips;
  }, [sortedTrips]);

  const [tripId, setTripId] = useState<string>(
    preselectedTripId || bookableTrips[0]?.id || '',
  );
  const selectedTrip = useMemo(
    () => sortedTrips.find((t) => t.id === tripId) ?? bookableTrips[0],
    [bookableTrips, sortedTrips, tripId],
  );
  const facility = selectedTrip ? facilitiesById[selectedTrip.facilityId] : undefined;
  const currency = facility?.currency || 'USD';
  const fxRate =
    currency === 'MMK'
      ? 1
      : state.settings.customFxToMmk[currency] || facility?.mmkFxRate || 1;

  // Customer lookup vs Walk-in
  const [isWalkIn, setIsWalkIn] = useState(true);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [bookingSource, setBookingSource] = useState<BookingSource>('walk_in');

  // Items & volumetric calculator
  const [items, setItems] = useState<PackageItem[]>(() => {
    const firstRate = selectedTrip?.rateCard[0];
    return [
      {
        id: `item-${Date.now()}`,
        rateCardItemId: firstRate?.id || 'custom',
        itemType: firstRate?.itemType || 'General Cargo',
        unit: firstRate?.unit || 'kg',
        quantity: 1,
        unitRate: firstRate?.rate ?? 10,
        lineTotal: firstRate ? calculatePackageItemLineTotal(firstRate, 1) : 10,
        description: '',
      },
    ];
  });
  const [actualWeightInput, setActualWeightInput] = useState('');
  const [dimL, setDimL] = useState('');
  const [dimW, setDimW] = useState('');
  const [dimH, setDimH] = useState('');
  const [declaredValueInput, setDeclaredValueInput] = useState('');
  const [addOns, setAddOns] = useState<BookingAddOn[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [adminNotes, setAdminNotes] = useState('');

  // Discount, tax & upfront payment
  const [discountType, setDiscountType] = useState<DiscountType>('flat');
  const [discountValueInput, setDiscountValueInput] = useState('0');
  const [taxRateInput, setTaxRateInput] = useState('0');
  const [dueDate, setDueDate] = useState('');
  const [collectUpfront, setCollectUpfront] = useState(false);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payMethod, setPayMethod] = useState<Exclude<PaymentMethod, 'split'>>('cash');
  const [payRef, setPayRef] = useState('');

  // Submission & confirmation
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    booking: PackageBooking;
    invoice: Invoice;
    payment?: PaymentRecord;
  } | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [copiedConfirm, setCopiedConfirm] = useState(false);

  const matchingUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = state.users.filter((u) => !u.id.startsWith('walkin-'));
    if (!q) return list.slice(0, 6);
    return list
      .filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.phone.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [state.users, userSearch]);

  const dimensionsCm = useMemo(() => {
    const length = Number(dimL) || 0;
    const width = Number(dimW) || 0;
    const height = Number(dimH) || 0;
    if (length <= 0 || width <= 0 || height <= 0) return undefined;
    return { length, width, height };
  }, [dimH, dimL, dimW]);

  const volumetricKg = useMemo(
    () => calculateVolumetricWeightKg(dimensionsCm),
    [dimensionsCm],
  );
  const actualKg = Math.max(0, Number(actualWeightInput) || 0);
  const chargeableKg = useMemo(
    () => resolveChargeableWeightKg(actualKg, volumetricKg),
    [actualKg, volumetricKg],
  );

  const previewTotals = useMemo(() => {
    const lines = [
      ...items.map((it) => ({
        id: it.id,
        description: it.itemType,
        category: 'freight' as const,
        quantity: it.quantity,
        unit: it.unit,
        unitPrice: it.unitRate,
        lineTotal: it.lineTotal,
      })),
      ...addOns.map((a) => ({
        id: a.id,
        description: a.label,
        category: 'other' as const,
        quantity: 1,
        unit: 'flat',
        unitPrice: a.amount,
        lineTotal: a.amount,
      })),
    ];
    return computeInvoiceTotals({
      lineItems: lines,
      currency,
      discountType,
      discountValue: Math.max(0, Number(discountValueInput) || 0),
      taxRatePercent: Math.max(0, Number(taxRateInput) || 0),
      paidAmount: collectUpfront ? Math.max(0, Number(payAmountInput) || 0) : 0,
    });
  }, [
    addOns,
    collectUpfront,
    currency,
    discountType,
    discountValueInput,
    items,
    payAmountInput,
    taxRateInput,
  ]);

  const handleTripChange = (nextTripId: string) => {
    setTripId(nextTripId);
    const nextTrip = sortedTrips.find((t) => t.id === nextTripId);
    const firstRate = nextTrip?.rateCard[0];
    if (firstRate) {
      setItems((prev) =>
        prev.map((it, idx) =>
          idx === 0
            ? {
                ...it,
                rateCardItemId: firstRate.id,
                itemType: firstRate.itemType,
                unit: firstRate.unit,
                unitRate: firstRate.rate,
                lineTotal: calculatePackageItemLineTotal(firstRate, it.quantity),
              }
            : it,
        ),
      );
    }
  };

  const handleSelectUser = (userId: string) => {
    const u = state.users.find((acc) => acc.id === userId);
    if (!u) return;
    setSelectedUserId(u.id);
    setCustomerName(u.name);
    setCustomerPhone(u.phone || '');
    setCustomerEmail(u.email || '');
    setCustomerAddress([u.city, u.country].filter(Boolean).join(', '));
  };

  const updateItemRow = (idx: number, patch: Partial<PackageItem>) => {
    setItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const merged = { ...row, ...patch };
        const matchedRate = selectedTrip?.rateCard.find((r) => r.id === merged.rateCardItemId);
        const lineTotal = matchedRate && matchedRate.rate === merged.unitRate && matchedRate.unit === merged.unit
          ? calculatePackageItemLineTotal(matchedRate, merged.quantity)
          : calculateLineItemTotal(merged.quantity, merged.unitRate, currency);
        return { ...merged, lineTotal };
      }),
    );
  };

  const handleApplyChargeableWeight = () => {
    if (chargeableKg <= 0) return;
    const kgIdx = items.findIndex((i) => i.unit === 'kg');
    const targetIdx = kgIdx >= 0 ? kgIdx : 0;
    updateItemRow(targetIdx, { unit: 'kg', quantity: chargeableKg });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !selectedTrip) return;
    setError(null);

    if (!customerName.trim() || customerPhone.trim().length < 3) {
      setError('Customer name and valid phone number are required.');
      return;
    }

    const cleanPayAmount = collectUpfront ? Math.max(0, Number(payAmountInput) || 0) : 0;
    if (collectUpfront && cleanPayAmount <= 0) {
      setError('Enter the upfront payment amount or uncheck "Record Payment Now".');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createAdminProxyBooking({
        tripId: selectedTrip.id,
        existingUserId: isWalkIn ? undefined : selectedUserId || undefined,
        isWalkInCustomer: isWalkIn || !selectedUserId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        deliveryNotes: deliveryNotes.trim() || undefined,
        adminNotes: adminNotes.trim() || undefined,
        bookingSource,
        items,
        actualWeightKg: actualKg > 0 ? actualKg : undefined,
        dimensionsCm,
        volumetricWeightKg: volumetricKg > 0 ? volumetricKg : undefined,
        declaredValue: Number(declaredValueInput) > 0 ? Number(declaredValueInput) : undefined,
        addOns,
        discountType,
        discountValue: Math.max(0, Number(discountValueInput) || 0),
        taxRatePercent: Math.max(0, Number(taxRateInput) || 0),
        dueDate: dueDate || undefined,
        initialPayment:
          cleanPayAmount > 0
            ? {
                amount: cleanPayAmount,
                method: payMethod,
                referenceNumber: payRef.trim() || undefined,
              }
            : undefined,
      });

      if (!res.ok || !res.booking || !res.invoice) {
        setError(res.error || 'Could not create proxy booking.');
        return;
      }

      setCreatedResult({
        booking: res.booking,
        invoice: res.invoice,
        payment: res.payment,
      });
      onCreated?.({ booking: res.booking, invoice: res.invoice });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyConfirmation = async () => {
    if (!createdResult || !selectedTrip) return;
    const { booking, invoice } = createdResult;
    const text = [
      `DropSwift Booking Confirmation`,
      `Tracking ID: ${booking.trackingCode}`,
      `Invoice #: ${invoice.invoiceNumber}`,
      `Customer: ${booking.recipientName} (${booking.recipientPhone})`,
      `Trip: ${selectedTrip.tripCode} (${selectedTrip.originCity} -> ${selectedTrip.destinationCity})`,
      `Departure: ${formatShortDate(selectedTrip.departureDate)}`,
      `Total: ${formatMoney(invoice.grandTotal, invoice.currency)}`,
      `Paid: ${formatMoney(invoice.paidAmount, invoice.currency)}`,
      `Balance Due: ${formatMoney(invoice.balanceDue, invoice.currency)}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedConfirm(true);
      window.setTimeout(() => setCopiedConfirm(false), 2200);
    } catch {
      // ignore
    }
  };

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A7EA4] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]';

  if (createdResult) {
    return (
      <>
        <ModalPortal>
          <div
            className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-[2px] dark:bg-black/75 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Booking Created"
          >
            <div className="animate-sheet-up pb-safe w-full max-w-lg rounded-t-3xl border border-slate-200 bg-white p-6 dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Proxy Booking Confirmed
                    </p>
                    <h2 className="font-display text-lg font-extrabold text-[#0B3C5D] dark:text-white">
                      {createdResult.booking.trackingCode}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close confirmation"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-4 space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-sky-300/15 dark:bg-[#091A2A]">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Invoice Number</span>
                  <span className="font-mono font-bold text-[#0B3C5D] dark:text-sky-200">
                    {createdResult.invoice.invoiceNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Customer</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {createdResult.booking.recipientName} ({createdResult.booking.recipientPhone})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Grand Total</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-white">
                    {formatMoney(createdResult.invoice.grandTotal, createdResult.invoice.currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Paid / Balance Due</span>
                  <span className="font-mono font-bold tabular-nums text-[#F26430] dark:text-[#FF8C3B]">
                    {formatMoney(createdResult.invoice.paidAmount, createdResult.invoice.currency)} paid ·{' '}
                    {formatMoney(createdResult.invoice.balanceDue, createdResult.invoice.currency)} due
                  </span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={handleCopyConfirmation}
                  className="pressable inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-sky-200"
                >
                  {copiedConfirm ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      Copied Slip
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      Copy Summary
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowReceiptModal(true)}
                  className="pressable inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4]"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Print Receipt
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="pressable inline-flex min-h-[42px] items-center justify-center rounded-xl bg-[#F26430] px-3 text-xs font-bold text-white hover:bg-[#DC501F]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>

        {showReceiptModal && (
          <ReceiptPrintModal
            invoice={createdResult.invoice}
            booking={createdResult.booking}
            trip={selectedTrip}
            facility={facility}
            payments={
              createdResult.payment
                ? [...payments.filter((p) => p.id !== createdResult.payment?.id), createdResult.payment]
                : payments
            }
            onClose={() => setShowReceiptModal(false)}
          />
        )}
      </>
    );
  }

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-[2px] dark:bg-black/75 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="New Booking on Behalf of Customer"
      >
        <form
          onSubmit={handleSubmit}
          className="animate-sheet-up pb-safe flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-[#072942] via-[#0B3C5D] to-[#0A7EA4] px-5 py-4 text-white">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7DD3FC]">
                Admin Proxy Intake
              </p>
              <h2 className="font-display text-lg font-extrabold">
                + New Booking (On Behalf of Customer)
              </h2>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              aria-label="Close modal"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            {/* Section 1: Customer Lookup / Walk-in */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-sky-300/15 dark:bg-[#091A2A]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0B3C5D] dark:text-sky-200">
                  {isWalkIn ? (
                    <UserPlus className="h-4 w-4 text-[#F26430]" aria-hidden="true" />
                  ) : (
                    <UserCheck className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
                  )}
                  1. Customer Profile
                </h3>
                <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 dark:border-sky-300/20 dark:bg-[#0D2134]">
                  <button
                    type="button"
                    onClick={() => setIsWalkIn(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                      isWalkIn
                        ? 'bg-[#F26430] text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Walk-in / Offline
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsWalkIn(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                      !isWalkIn
                        ? 'bg-[#0B3C5D] text-white dark:bg-[#0A7EA4]'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Existing App User
                  </button>
                </div>
              </div>

              {!isWalkIn && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search existing user by name, phone, or email..."
                      className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                    />
                  </div>
                  {matchingUsers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {matchingUsers.map((u) => {
                        const selected = selectedUserId === u.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => handleSelectUser(u.id)}
                            className={`rounded-xl border px-2.5 py-1.5 text-left text-xs transition-colors ${
                              selected
                                ? 'border-[#0A7EA4] bg-[#E9F5FA] font-bold text-[#0B3C5D] dark:bg-sky-950/60 dark:text-sky-200'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-sky-300/15 dark:bg-[#0D2134] dark:text-slate-200'
                            }`}
                          >
                            <span>{u.name}</span>
                            <span className="ml-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              {u.phone || u.email}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Customer / Recipient Name *
                  </label>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Su Myat Noe"
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Phone Number *
                  </label>
                  <input
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="e.g. +95 9 771 23456"
                    className={`${fieldCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="customer@example.com"
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Booking Source
                  </label>
                  <select
                    value={bookingSource}
                    onChange={(e) => setBookingSource(e.target.value as BookingSource)}
                    className={fieldCls}
                  >
                    {(Object.keys(BOOKING_SOURCE_LABELS) as BookingSource[]).map((src) => (
                      <option key={src} value={src}>
                        {BOOKING_SOURCE_LABELS[src]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Delivery Address (Optional)
                </label>
                <input
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Township, street, building / pickup preference"
                  className={fieldCls}
                />
              </div>
            </section>

            {/* Section 2: Trip & Parcel Details */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0B1C2D]">
              <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0B3C5D] dark:text-sky-200">
                <Box className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
                2. Trip, Items &amp; Volumetric Weight
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Trip / Route *
                  </label>
                  <select
                    value={selectedTrip?.id || ''}
                    onChange={(e) => handleTripChange(e.target.value)}
                    className={fieldCls}
                  >
                    {bookableTrips.map((tr) => {
                      const fac = facilitiesById[tr.facilityId];
                      return (
                        <option key={tr.id} value={tr.id}>
                          {tr.tripCode} · {tr.originCity} → {tr.destinationCity} ({fac?.currency || 'USD'}) ·{' '}
                          {formatShortDate(tr.departureDate)}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Actual Scale Weight (kg)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={actualWeightInput}
                      onChange={(e) => setActualWeightInput(e.target.value)}
                      placeholder="e.g. 2.5"
                      className={`${fieldCls} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Declared Value ({currency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={declaredValueInput}
                      onChange={(e) => setDeclaredValueInput(e.target.value)}
                      placeholder="0.00"
                      className={`${fieldCls} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>

              {/* Dimensions & Volumetric Weight */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-sky-300/15 dark:bg-[#091A2A]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    Dimensions (cm) &amp; Volumetric Weight (L × W × H ÷ 5000)
                  </p>
                  {chargeableKg > 0 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono font-bold text-[#0B3C5D] dark:text-sky-200">
                        Vol: {volumetricKg} kg · Chargeable: {chargeableKg} kg
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyChargeableWeight}
                        className="rounded-lg bg-[#0A7EA4] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#086788]"
                      >
                        Apply {chargeableKg} kg
                      </button>
                    </div>
                  )}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={dimL}
                    onChange={(e) => setDimL(e.target.value)}
                    placeholder="L (cm)"
                    aria-label="Length in cm"
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={dimW}
                    onChange={(e) => setDimW(e.target.value)}
                    placeholder="W (cm)"
                    aria-label="Width in cm"
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={dimH}
                    onChange={(e) => setDimH(e.target.value)}
                    placeholder="H (cm)"
                    aria-label="Height in cm"
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Package Line Items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Package Cargo Items ({currency})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const firstRate = selectedTrip?.rateCard[0];
                      setItems((prev) => [
                        ...prev,
                        {
                          id: `item-${Date.now()}-${prev.length}`,
                          rateCardItemId: firstRate?.id || 'custom',
                          itemType: firstRate?.itemType || 'Parcel',
                          unit: firstRate?.unit || 'kg',
                          quantity: 1,
                          unitRate: firstRate?.rate ?? 10,
                          lineTotal: firstRate ? calculatePackageItemLineTotal(firstRate, 1) : 10,
                        },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#E9F5FA] px-2.5 py-1 text-xs font-bold text-[#0B3C5D] hover:bg-[#D5ECF5] dark:bg-sky-950/60 dark:text-sky-200"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Item
                  </button>
                </div>

                {items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3 dark:border-sky-300/15 dark:bg-[#091A2A]"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                      <div className="sm:col-span-5">
                        <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          Category / Rate Card
                        </label>
                        {selectedTrip && selectedTrip.rateCard.length > 0 ? (
                          <select
                            value={item.rateCardItemId}
                            onChange={(e) => {
                              const rc = selectedTrip.rateCard.find((r) => r.id === e.target.value);
                              if (rc) {
                                updateItemRow(idx, {
                                  rateCardItemId: rc.id,
                                  itemType: rc.itemType,
                                  unit: rc.unit,
                                  unitRate: rc.rate,
                                });
                              } else {
                                updateItemRow(idx, { rateCardItemId: 'custom' });
                              }
                            }}
                            className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                          >
                            {selectedTrip.rateCard.map((rc) => (
                              <option key={rc.id} value={rc.id}>
                                {rc.itemType} ({formatMoney(rc.rate, currency)}/{rc.unit})
                              </option>
                            ))}
                            <option value="custom">Custom Item...</option>
                          </select>
                        ) : (
                          <input
                            value={item.itemType}
                            onChange={(e) => updateItemRow(idx, { itemType: e.target.value })}
                            placeholder="Item category"
                            className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                          />
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 sm:col-span-6">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Qty ({item.unit})
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={item.quantity}
                            onChange={(e) =>
                              updateItemRow(idx, { quantity: Math.max(0, parseFloat(e.target.value) || 0) })
                            }
                            className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Rate ({currency})
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.unitRate}
                            onChange={(e) =>
                              updateItemRow(idx, { unitRate: Math.max(0, parseFloat(e.target.value) || 0) })
                            }
                            className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Line Total
                          </label>
                          <div className="mt-0.5 flex min-h-[36px] items-center justify-end rounded-lg bg-white px-2 font-mono text-xs font-bold text-[#0B3C5D] tabular-nums dark:bg-[#0D2134] dark:text-sky-200">
                            {formatMoney(item.lineTotal, currency)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-end justify-end sm:col-span-1">
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove item"
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {item.rateCardItemId === 'custom' && (
                        <input
                          value={item.itemType}
                          onChange={(e) => updateItemRow(idx, { itemType: e.target.value })}
                          placeholder="Custom category name"
                          className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                        />
                      )}
                      <input
                        value={item.description || ''}
                        onChange={(e) => updateItemRow(idx, { description: e.target.value })}
                        placeholder="Item description (e.g. Nike sneakers x2 boxes)"
                        className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Optional Add-ons */}
              <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-sky-300/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Optional Add-ons
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_ADDON_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          setAddOns((prev) => [
                            ...prev,
                            {
                              id: `addon-${Date.now()}-${prev.length}`,
                              label: preset.label,
                              amount: preset.defaultAmount,
                            },
                          ])
                        }
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-sky-300/15 dark:bg-[#091A2A] dark:text-slate-300"
                      >
                        + {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                {addOns.map((addon, idx) => (
                  <div key={addon.id} className="grid grid-cols-12 gap-2">
                    <input
                      value={addon.label}
                      onChange={(e) =>
                        setAddOns((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, label: e.target.value } : a)),
                        )
                      }
                      placeholder="Add-on description"
                      className="col-span-7 min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={addon.amount}
                      onChange={(e) =>
                        setAddOns((prev) =>
                          prev.map((a, i) =>
                            i === idx ? { ...a, amount: Math.max(0, parseFloat(e.target.value) || 0) } : a,
                          ),
                        )
                      }
                      className="col-span-4 min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setAddOns((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove add-on"
                      className="col-span-1 flex h-9 items-center justify-center rounded-lg border border-red-200 text-red-600 dark:border-red-900/50 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Delivery Notes (Customer-visible)
                  </label>
                  <input
                    value={deliveryNotes}
                    onChange={(e) => setDeliveryNotes(e.target.value)}
                    placeholder="e.g. Call before delivery"
                    className={fieldCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Internal Admin Notes
                  </label>
                  <input
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Counter staff remarks / Viber ref"
                    className={fieldCls}
                  />
                </div>
              </div>
            </section>

            {/* Section 3: Pricing, Discount, Tax & Payment */}
            <section className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-sky-300/15 dark:bg-[#091A2A] sm:grid-cols-2">
              <div className="space-y-3">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0B3C5D] dark:text-sky-200">
                  <CreditCard className="h-4 w-4 text-[#F26430]" aria-hidden="true" />
                  3. Discounts, Tax &amp; Payment
                </h3>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Discount Type
                    </label>
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                      className={fieldCls}
                    >
                      <option value="flat">Flat ({currency})</option>
                      <option value="percent">Percent (%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Discount Value
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={discountValueInput}
                      onChange={(e) => setDiscountValueInput(e.target.value)}
                      className={`${fieldCls} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Tax %
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={taxRateInput}
                      onChange={(e) => setTaxRateInput(e.target.value)}
                      className={`${fieldCls} font-mono tabular-nums`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Invoice Due Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className={`${fieldCls} font-mono`}
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-bold text-[#0B3C5D] dark:text-sky-200">
                  <input
                    type="checkbox"
                    checked={collectUpfront}
                    onChange={(e) => {
                      setCollectUpfront(e.target.checked);
                      if (e.target.checked && !payAmountInput) {
                        setPayAmountInput(String(previewTotals.grandTotal));
                      }
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-[#0B3C5D]"
                  />
                  Record Deposit / Full Payment Now
                </label>

                {collectUpfront && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-sky-300/15 dark:bg-[#0D2134]">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          Amount Paid ({currency})
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={payAmountInput}
                          onChange={(e) => setPayAmountInput(e.target.value)}
                          className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs font-bold tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          Payment Method
                        </label>
                        <select
                          value={payMethod}
                          onChange={(e) =>
                            setPayMethod(e.target.value as Exclude<PaymentMethod, 'split'>)
                          }
                          className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                        >
                          {(['cash', 'bank_transfer', 'card', 'mobile_wallet'] as const).map((m) => (
                            <option key={m} value={m}>
                              {PAYMENT_METHOD_LABELS[m]}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <input
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      placeholder="Slip / Reference # (e.g. KBZPay-8841)"
                      className="min-h-[34px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                    />
                    {activeShift ? (
                      <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Will post to active shift: {activeShift.registerName}
                      </p>
                    ) : (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        No open drawer shift — payment still logs to financial ledger.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Live Pricing Card */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#0B3C5D]/15 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134]">
                <div className="space-y-2 text-xs tabular-nums">
                  <div className="flex items-center gap-2 pb-1">
                    <CountryFlag region={facility?.region} className="h-3.5 w-5" />
                    <span className="font-bold text-[#0B3C5D] dark:text-sky-200">
                      {selectedTrip?.tripCode || 'Trip'} · {currency}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Subtotal</span>
                    <span className="font-mono font-semibold">{formatMoney(previewTotals.subtotal, currency)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Discount</span>
                    <span className="font-mono font-semibold">
                      -{formatMoney(previewTotals.discountAmount, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Tax</span>
                    <span className="font-mono font-semibold">{formatMoney(previewTotals.taxAmount, currency)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-[#0B3C5D] dark:border-sky-300/15 dark:text-white">
                    <span>Grand Total</span>
                    <span className="font-mono">{formatMoney(previewTotals.grandTotal, currency)}</span>
                  </div>
                  {currency !== 'MMK' && (
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>MMK Equivalent (@ {fxRate})</span>
                      <span className="font-mono">
                        ~{formatMoney(convertToMmk(previewTotals.grandTotal, currency, fxRate), 'MMK')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 text-xs tabular-nums dark:border-sky-300/10">
                  <div className="flex justify-between font-semibold text-emerald-700 dark:text-emerald-400">
                    <span>Upfront Paid</span>
                    <span className="font-mono">{formatMoney(previewTotals.paidAmount, currency)}</span>
                  </div>
                  <div className="mt-1 flex justify-between font-bold text-[#F26430] dark:text-[#FF8C3B]">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatMoney(previewTotals.balanceDue, currency)}</span>
                  </div>
                </div>
              </div>
            </section>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </p>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 bg-white px-5 py-3.5 dark:border-sky-300/15 dark:bg-[#0D2134]">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedTrip}
              className="pressable inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#F26430] px-5 text-xs font-bold text-white shadow-sm hover:bg-[#DC501F] disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Creating Booking...' : 'Create Booking & Issue Invoice'}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
