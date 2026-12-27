import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CreditCard,
  FilePlus2,
  Plus,
  Printer,
  RotateCcw,
  Scale,
  Search,
  Split,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  DiscountType,
  Invoice,
  InvoiceLineCategory,
  InvoiceLineItem,
  PackageBooking,
  PaymentMethod,
  PaymentSplitPart,
  PosIntakeStage,
} from '../../types/domain';
import { formatDateTime } from '../../utils/cargoLogic';
import { formatMoney } from '../../utils/currency';
import {
  BOOKING_SOURCE_LABELS,
  calculateLineItemTotal,
  calculateWeightVariance,
  computeInvoiceTotals,
  derivePosIntakeStage,
  PAYMENT_METHOD_LABELS,
  POS_INTAKE_STAGE_LABELS,
  POS_INTAKE_STAGE_ORDER,
  roundCurrencyAmount,
  validateSplitPayment,
} from '../../utils/posAccounting';
import { CountryFlag } from '../CountryFlag';

interface PosCounterPanelProps {
  selectedBookingId: string;
  onSelectBookingId: (bookingId: string) => void;
  onOpenProxyBooking: () => void;
  onOpenReceipt: (invoice: Invoice) => void;
  onToast: (msg: string) => void;
}

const POS_QUICK_FEE_PRESETS: {
  label: string;
  category: InvoiceLineCategory;
  unit: string;
  defaultPrice: number;
}[] = [
  { label: 'Repackaging Fee', category: 'repackaging', unit: 'box', defaultPrice: 3 },
  { label: 'Customs / Duty Pass-Through', category: 'customs_duty', unit: 'flat', defaultPrice: 10 },
  { label: 'Warehouse Storage Fee', category: 'storage', unit: 'day', defaultPrice: 2 },
  { label: 'Local Delivery Fee', category: 'local_delivery', unit: 'flat', defaultPrice: 4 },
  { label: 'Refund / Credit Adjustment', category: 'refund_adjustment', unit: 'flat', defaultPrice: -5 },
];

export function PosCounterPanel({
  selectedBookingId,
  onSelectBookingId,
  onOpenProxyBooking,
  onOpenReceipt,
  onToast,
}: PosCounterPanelProps) {
  const {
    state,
    facilitiesById,
    invoices,
    payments,
    activeShift,
    savePosInvoice,
    recordPosPayment,
    voidPosInvoice,
    updateBookingPosStage,
  } = useApp();

  const [lookupQuery, setLookupQuery] = useState('');
  const [queueFilter, setQueueFilter] = useState<'all' | 'awaiting' | 'unpaid' | 'pickup'>('all');

  const filteredQueue = useMemo(() => {
    const q = lookupQuery.trim().toLowerCase();
    return state.bookings
      .filter((b) => {
        const linkedInv = invoices.find((inv) => inv.id === b.invoiceId || (inv.bookingId === b.id && inv.status !== 'void'));
        if (queueFilter === 'awaiting') return b.status === 'booked' || b.status === 'received';
        if (queueFilter === 'unpaid') {
          const st = linkedInv?.status ?? b.paymentStatus ?? 'unpaid';
          return st === 'unpaid' || st === 'partial';
        }
        if (queueFilter === 'pickup') return b.status === 'ready_for_pickup';
        return true;
      })
      .filter((b) => {
        if (!q) return true;
        return (
          b.trackingCode.toLowerCase().includes(q) ||
          b.recipientName.toLowerCase().includes(q) ||
          b.recipientPhone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [invoices, lookupQuery, queueFilter, state.bookings]);

  const selectedBooking: PackageBooking | null = useMemo(() => {
    return (
      state.bookings.find((b) => b.id === selectedBookingId) ??
      filteredQueue[0] ??
      null
    );
  }, [filteredQueue, selectedBookingId, state.bookings]);

  const linkedInvoice: Invoice | null = useMemo(() => {
    if (!selectedBooking) return null;
    return (
      invoices.find((inv) => inv.id === selectedBooking.invoiceId) ??
      invoices.find((inv) => inv.bookingId === selectedBooking.id && inv.status !== 'void') ??
      null
    );
  }, [invoices, selectedBooking]);

  const selectedTrip = useMemo(
    () => (selectedBooking ? state.trips.find((t) => t.id === selectedBooking.tripId) ?? null : null),
    [selectedBooking, state.trips],
  );
  const selectedFacility = selectedBooking ? facilitiesById[selectedBooking.facilityId] : undefined;

  // Draft invoice lines synced to selectedBooking / linkedInvoice
  const [lineItems, setLineItems] = useState<InvoiceLineItem[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType>('flat');
  const [discountValueInput, setDiscountValueInput] = useState('0');
  const [taxRateInput, setTaxRateInput] = useState('0');
  const [dueDate, setDueDate] = useState('');
  const [invoiceNotes, setInvoiceNotes] = useState('');
  const [actualWeightInput, setActualWeightInput] = useState('');
  const [stageNote, setStageNote] = useState('');
  const [savingInvoice, setSavingInvoice] = useState(false);
  const [updatingStage, setUpdatingStage] = useState(false);

  // Payment / Refund terminal state
  const [payMode, setPayMode] = useState<'collect' | 'refund'>('collect');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payRefInput, setPayRefInput] = useState('');
  const [payNotesInput, setPayNotesInput] = useState('');
  const [splitParts, setSplitParts] = useState<PaymentSplitPart[]>([
    { method: 'cash', amount: 0, referenceNumber: '' },
    { method: 'bank_transfer', amount: 0, referenceNumber: '' },
  ]);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [voidingInvoice, setVoidingInvoice] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    if (!selectedBooking) {
      setLineItems([]);
      return;
    }
    if (linkedInvoice) {
      setLineItems(linkedInvoice.lineItems.map((li) => ({ ...li })));
      setDiscountType(linkedInvoice.discountType);
      setDiscountValueInput(String(linkedInvoice.discountValue));
      setTaxRateInput(String(linkedInvoice.taxRatePercent));
      setDueDate(linkedInvoice.dueDate || '');
      setInvoiceNotes(linkedInvoice.notes || '');
      setPayAmountInput(linkedInvoice.balanceDue > 0 ? String(linkedInvoice.balanceDue) : '');
    } else {
      const bookingLines: InvoiceLineItem[] = [
        ...selectedBooking.items.map((it) => ({
          id: `li-${it.id}`,
          description: it.description ? `${it.itemType} (${it.description})` : it.itemType,
          category: 'freight' as const,
          quantity: it.quantity,
          unit: it.unit,
          unitPrice: it.unitRate,
          lineTotal: it.lineTotal,
          taxable: true,
        })),
        ...(selectedBooking.addOns || []).map((a) => ({
          id: `li-${a.id}`,
          description: a.label,
          category: 'other' as const,
          quantity: 1,
          unit: 'flat',
          unitPrice: a.amount,
          lineTotal: a.amount,
          taxable: true,
        })),
      ];
      setLineItems(bookingLines);
      setDiscountType('flat');
      setDiscountValueInput('0');
      setTaxRateInput('0');
      setDueDate('');
      setInvoiceNotes(selectedBooking.adminNotes || '');
      setPayAmountInput(String(selectedBooking.totalAmount));
    }

    const estWeight = selectedBooking.items
      .filter((i) => i.unit === 'kg')
      .reduce((sum, i) => sum + i.quantity, 0);
    setActualWeightInput(
      selectedBooking.confirmedWeightKg !== undefined
        ? String(selectedBooking.confirmedWeightKg)
        : estWeight > 0
          ? String(estWeight)
          : '',
    );
    setPayMode('collect');
    setPayRefInput('');
    setPayNotesInput('');
  }, [linkedInvoice, selectedBooking]);

  const currency = selectedBooking?.currency || 'USD';

  const draftTotals = useMemo(
    () =>
      computeInvoiceTotals({
        lineItems,
        currency,
        discountType,
        discountValue: Math.max(0, Number(discountValueInput) || 0),
        taxRatePercent: Math.max(0, Number(taxRateInput) || 0),
        paidAmount: linkedInvoice?.paidAmount ?? 0,
        isVoid: linkedInvoice?.status === 'void',
        isRefunded: linkedInvoice?.status === 'refunded',
      }),
    [currency, discountType, discountValueInput, lineItems, linkedInvoice, taxRateInput],
  );

  const weightVariance = useMemo(() => {
    if (!selectedBooking) return null;
    const estKg = selectedBooking.items
      .filter((i) => i.unit === 'kg')
      .reduce((sum, i) => sum + i.quantity, 0);
    const actualKg = Number(actualWeightInput) || 0;
    const kgRateItem =
      selectedTrip?.rateCard.find((r) => r.unit === 'kg') ??
      selectedBooking.items.find((i) => i.unit === 'kg');
    const ratePerKg = kgRateItem ? ('rate' in kgRateItem ? kgRateItem.rate : kgRateItem.unitRate) : 0;
    if (actualKg <= 0 || ratePerKg <= 0) return null;
    return {
      ...calculateWeightVariance({
        estimatedKg: estKg,
        actualKg,
        unitRatePerKg: ratePerKg,
        currency,
      }),
      estimatedKg: estKg,
      actualKg,
    };
  }, [actualWeightInput, currency, selectedBooking, selectedTrip?.rateCard]);

  const currentStage: PosIntakeStage = useMemo(() => {
    if (!selectedBooking) return 'booked';
    return derivePosIntakeStage(selectedBooking, linkedInvoice);
  }, [linkedInvoice, selectedBooking]);

  const bookingPayments = useMemo(() => {
    if (!selectedBooking) return [];
    return payments.filter(
      (p) => p.bookingId === selectedBooking.id || (linkedInvoice && p.invoiceId === linkedInvoice.id),
    );
  }, [linkedInvoice, payments, selectedBooking]);

  const updateLine = (idx: number, patch: Partial<InvoiceLineItem>) => {
    setLineItems((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const merged = { ...row, ...patch };
        return {
          ...merged,
          lineTotal: calculateLineItemTotal(merged.quantity, merged.unitPrice, currency),
        };
      }),
    );
  };

  const handleApplyWeightAdjustment = () => {
    if (!weightVariance || weightVariance.deltaKg === 0) return;
    setLineItems((prev) => [
      ...prev,
      {
        id: `li-wt-${Date.now()}`,
        description: `Weight adjustment (${weightVariance.deltaKg > 0 ? '+' : ''}${weightVariance.deltaKg} kg actual vs est.)`,
        category: 'weight_adjustment',
        quantity: Math.abs(weightVariance.deltaKg),
        unit: 'kg',
        unitPrice:
          weightVariance.deltaAmount >= 0
            ? Math.abs(roundCurrencyAmount(weightVariance.deltaAmount / Math.abs(weightVariance.deltaKg), currency))
            : -Math.abs(roundCurrencyAmount(weightVariance.deltaAmount / Math.abs(weightVariance.deltaKg), currency)),
        lineTotal: weightVariance.deltaAmount,
        taxable: true,
      },
    ]);
  };

  const handleSaveInvoice = async () => {
    if (!selectedBooking || savingInvoice) return;
    setErrorMsg(null);
    setSavingInvoice(true);
    try {
      const actualKg = Number(actualWeightInput);
      const res = await savePosInvoice({
        bookingId: selectedBooking.id,
        invoiceId: linkedInvoice?.id,
        lineItems,
        discountType,
        discountValue: Math.max(0, Number(discountValueInput) || 0),
        taxRatePercent: Math.max(0, Number(taxRateInput) || 0),
        dueDate: dueDate || undefined,
        notes: invoiceNotes.trim() || undefined,
        confirmedWeightKg: Number.isFinite(actualKg) && actualKg > 0 ? actualKg : undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not save invoice.');
        return;
      }
      onToast(`Saved invoice ${res.invoice?.invoiceNumber} (${formatMoney(draftTotals.grandTotal, currency)}).`);
    } finally {
      setSavingInvoice(false);
    }
  };

  const handleStageTransition = async (stage: PosIntakeStage) => {
    if (!selectedBooking || updatingStage) return;
    setErrorMsg(null);
    setUpdatingStage(true);
    try {
      const actualKg = Number(actualWeightInput);
      const location =
        stage === 'arrived' || stage === 'ready_for_pickup' || stage === 'delivered'
          ? selectedTrip?.destinationCity || 'Destination Hub'
          : selectedFacility?.name || 'Origin Counter';
      const res = await updateBookingPosStage(
        selectedBooking.id,
        stage,
        location,
        stageNote.trim() || undefined,
        Number.isFinite(actualKg) && actualKg > 0 ? actualKg : undefined,
      );
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not update package stage.');
        return;
      }
      setStageNote('');
      onToast(`${selectedBooking.trackingCode} moved to ${POS_INTAKE_STAGE_LABELS[stage]}.`);
    } finally {
      setUpdatingStage(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking || recordingPayment) return;
    setErrorMsg(null);

    let targetInvoice = linkedInvoice;
    setRecordingPayment(true);
    try {
      // Auto-issue invoice first if package has none yet
      if (!targetInvoice) {
        const actualKg = Number(actualWeightInput);
        const invRes = await savePosInvoice({
          bookingId: selectedBooking.id,
          lineItems,
          discountType,
          discountValue: Math.max(0, Number(discountValueInput) || 0),
          taxRatePercent: Math.max(0, Number(taxRateInput) || 0),
          dueDate: dueDate || undefined,
          notes: invoiceNotes.trim() || undefined,
          confirmedWeightKg: Number.isFinite(actualKg) && actualKg > 0 ? actualKg : undefined,
        });
        if (!invRes.ok || !invRes.invoice) {
          setErrorMsg(invRes.error || 'Could not create invoice before payment.');
          return;
        }
        targetInvoice = invRes.invoice;
      }

      const amount = Number(payAmountInput) || 0;
      if (amount <= 0) {
        setErrorMsg('Enter an amount greater than 0.');
        return;
      }

      if (payMethod === 'split') {
        const cleanParts = splitParts.filter((p) => p.amount > 0);
        const check = validateSplitPayment(cleanParts, amount, currency);
        if (!check.ok) {
          setErrorMsg(check.error || 'Split payment total must match amount.');
          return;
        }
      }

      const res = await recordPosPayment({
        invoiceId: targetInvoice.id,
        amount,
        method: payMethod,
        splitParts: payMethod === 'split' ? splitParts.filter((p) => p.amount > 0) : undefined,
        referenceNumber: payRefInput.trim() || undefined,
        shiftId: activeShift?.id,
        isRefund: payMode === 'refund',
        notes: payNotesInput.trim() || undefined,
      });

      if (!res.ok) {
        setErrorMsg(res.error || 'Payment failed.');
        return;
      }

      setPayRefInput('');
      setPayNotesInput('');
      onToast(
        `${payMode === 'refund' ? 'Refund' : 'Payment'} ${res.payment?.receiptNumber} recorded (${formatMoney(amount, currency)}).`,
      );
    } finally {
      setRecordingPayment(false);
    }
  };

  const handleVoidInvoice = async () => {
    if (!linkedInvoice || voidingInvoice) return;
    setErrorMsg(null);
    setVoidingInvoice(true);
    try {
      const res = await voidPosInvoice(linkedInvoice.id, 'Voided from POS Counter');
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not void invoice.');
        return;
      }
      onToast(`Invoice ${linkedInvoice.invoiceNumber} voided.`);
    } finally {
      setVoidingInvoice(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start">
      {/* LEFT: Fast Lookup & Intake Queue */}
      <aside className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134] lg:col-span-4">
        <div className="space-y-3 border-b border-slate-200 p-4 dark:border-sky-300/10">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-extrabold text-[#0B3C5D] dark:text-white">
              Counter Queue ({filteredQueue.length})
            </h3>
            <button
              type="button"
              onClick={onOpenProxyBooking}
              className="pressable inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#F26430] px-2.5 text-xs font-bold text-white hover:bg-[#DC501F]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Booking
            </button>
          </div>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={lookupQuery}
              onChange={(e) => setLookupQuery(e.target.value)}
              placeholder="Scan/type Tracking ID, name, or phone..."
              className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0A7EA4] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            />
          </div>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['all', 'All'],
                ['awaiting', 'Intake'],
                ['unpaid', 'Unpaid'],
                ['pickup', 'Pickup'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setQueueFilter(id)}
                className={`min-h-[32px] rounded-lg text-[11px] font-bold transition-colors ${
                  queueFilter === id
                    ? 'bg-[#0B3C5D] text-white dark:bg-[#0A7EA4]'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-[#091A2A] dark:text-slate-300'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto dark:divide-sky-300/10">
          {filteredQueue.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No packages match your counter filter.
            </p>
          ) : (
            filteredQueue.slice(0, 60).map((b) => {
              const isSelected = selectedBooking?.id === b.id;
              const inv = invoices.find((i) => i.id === b.invoiceId || (i.bookingId === b.id && i.status !== 'void'));
              const paySt = inv?.status ?? b.paymentStatus ?? 'unpaid';
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onSelectBookingId(b.id)}
                  className={`w-full px-4 py-3 text-left transition-colors ${
                    isSelected
                      ? 'border-l-4 border-l-[#F26430] bg-[#E9F5FA]/70 dark:bg-[#112A42]'
                      : 'hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-bold text-[#0B3C5D] tabular-nums dark:text-sky-200">
                        {b.trackingCode}
                      </p>
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {b.recipientName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {b.recipientPhone}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-white">
                        {formatMoney(inv?.grandTotal ?? b.totalAmount, b.currency)}
                      </p>
                      <span
                        className={`mt-0.5 inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          paySt === 'paid'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : paySt === 'partial'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : paySt === 'refunded'
                                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        }`}
                      >
                        {paySt}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* RIGHT: Active Package POS Terminal */}
      <div className="space-y-4 lg:col-span-8">
        {!selectedBooking ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-sky-300/15 dark:bg-[#0D2134]">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
              Select a package from the queue or create a walk-in booking to begin checkout.
            </p>
          </div>
        ) : (
          <>
            {/* Package & Lifecycle Header */}
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <CountryFlag region={selectedFacility?.region} className="h-4 w-6" />
                    <span className="font-mono text-base font-extrabold text-[#0B3C5D] dark:text-sky-200">
                      {selectedBooking.trackingCode}
                    </span>
                    {linkedInvoice && (
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-xs font-bold text-slate-700 dark:bg-[#091A2A] dark:text-slate-300">
                        {linkedInvoice.invoiceNumber}
                      </span>
                    )}
                    <span className="rounded-lg bg-[#E9F5FA] px-2 py-0.5 text-[11px] font-bold text-[#0B3C5D] dark:bg-sky-950/60 dark:text-sky-200">
                      {BOOKING_SOURCE_LABELS[selectedBooking.bookingSource || 'app']}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                    {selectedBooking.recipientName} ·{' '}
                    <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                      {selectedBooking.recipientPhone}
                    </span>
                  </p>
                  {selectedTrip && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {selectedTrip.tripCode} ({selectedTrip.originCity} → {selectedTrip.destinationCity})
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {linkedInvoice && (
                    <button
                      type="button"
                      onClick={() => onOpenReceipt(linkedInvoice)}
                      className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-sky-200"
                    >
                      <Printer className="h-4 w-4" aria-hidden="true" />
                      Print A4 / 80mm
                    </button>
                  )}
                  {linkedInvoice && linkedInvoice.paidAmount === 0 && linkedInvoice.status !== 'void' && (
                    <button
                      type="button"
                      disabled={voidingInvoice}
                      onClick={handleVoidInvoice}
                      className="pressable inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 px-3 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/50 dark:text-red-300"
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      Void Invoice
                    </button>
                  )}
                </div>
              </div>

              {/* 9-Stage Intake & Lifecycle Transitions */}
              <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-sky-300/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Intake &amp; Lifecycle Stage ({POS_INTAKE_STAGE_LABELS[currentStage]})
                  </span>
                  <input
                    value={stageNote}
                    onChange={(e) => setStageNote(e.target.value)}
                    placeholder="Optional stage transition note..."
                    className="min-h-[32px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs dark:border-sky-300/15 dark:bg-[#091A2A] dark:text-slate-100 sm:w-64"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {POS_INTAKE_STAGE_ORDER.map((stage) => {
                    const active = currentStage === stage;
                    return (
                      <button
                        key={stage}
                        type="button"
                        disabled={updatingStage}
                        onClick={() => handleStageTransition(stage)}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                          active
                            ? stage === 'cancelled'
                              ? 'bg-red-600 text-white'
                              : 'bg-[#0B3C5D] text-white dark:bg-[#0A7EA4]'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-sky-300/15 dark:bg-[#091A2A] dark:text-slate-300'
                        }`}
                      >
                        {POS_INTAKE_STAGE_LABELS[stage]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Weigh-In & Variance Detector */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
                  <div>
                    <h4 className="text-xs font-extrabold text-[#0B3C5D] dark:text-white">
                      Actual vs. Estimated Weight Check
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Capture counter scale weight to auto-flag balance top-up or credit.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Actual (kg):
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={actualWeightInput}
                    onChange={(e) => setActualWeightInput(e.target.value)}
                    className="min-h-[36px] w-24 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  />
                </div>
              </div>

              {weightVariance && weightVariance.deltaKg !== 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-100">
                  <span>
                    Variance: Est <strong>{weightVariance.estimatedKg} kg</strong> vs Actual{' '}
                    <strong>{weightVariance.actualKg} kg</strong> ({weightVariance.deltaKg > 0 ? '+' : ''}
                    {weightVariance.deltaKg} kg →{' '}
                    <strong className="font-mono">
                      {weightVariance.deltaAmount > 0 ? '+' : ''}
                      {formatMoney(weightVariance.deltaAmount, currency)}
                    </strong>
                    )
                  </span>
                  <button
                    type="button"
                    onClick={handleApplyWeightAdjustment}
                    className="rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-800"
                  >
                    + Add {weightVariance.isTopUp ? 'Top-up' : 'Credit'} Line Item
                  </button>
                </div>
              )}
            </section>

            {/* Editable Invoice Builder & Payment Terminal */}
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
              {/* Line Items & Discounts */}
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] xl:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0B3C5D] dark:text-sky-200">
                    Invoice Charges ({currency})
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setLineItems((prev) => [
                        ...prev,
                        {
                          id: `li-${Date.now()}`,
                          description: 'Custom Charge',
                          category: 'other',
                          quantity: 1,
                          unit: 'flat',
                          unitPrice: 0,
                          lineTotal: 0,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-[#E9F5FA] px-2.5 py-1 text-[11px] font-bold text-[#0B3C5D] dark:bg-sky-950/60 dark:text-sky-200"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Line
                  </button>
                </div>

                {/* Quick Fee Buttons */}
                <div className="flex flex-wrap gap-1.5">
                  {POS_QUICK_FEE_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setLineItems((prev) => [
                          ...prev,
                          {
                            id: `li-${Date.now()}-${prev.length}`,
                            description: preset.label,
                            category: preset.category,
                            quantity: 1,
                            unit: preset.unit,
                            unitPrice: preset.defaultPrice,
                            lineTotal: preset.defaultPrice,
                          },
                        ])
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-sky-300/15 dark:bg-[#091A2A] dark:text-slate-300"
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-2">
                  {lineItems.map((li, idx) => (
                    <div
                      key={li.id}
                      className="grid grid-cols-12 items-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2 dark:border-sky-300/10 dark:bg-[#091A2A]"
                    >
                      <input
                        value={li.description}
                        onChange={(e) => updateLine(idx, { description: e.target.value })}
                        placeholder="Description"
                        className="col-span-5 min-h-[34px] rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={li.quantity}
                        onChange={(e) =>
                          updateLine(idx, { quantity: Math.max(0, parseFloat(e.target.value) || 0) })
                        }
                        aria-label="Quantity"
                        className="col-span-2 min-h-[34px] rounded-lg border border-slate-300 bg-white px-1.5 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={li.unitPrice}
                        onChange={(e) =>
                          updateLine(idx, { unitPrice: parseFloat(e.target.value) || 0 })
                        }
                        aria-label="Unit price"
                        className="col-span-2 min-h-[34px] rounded-lg border border-slate-300 bg-white px-1.5 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                      />
                      <span className="col-span-2 text-right font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatMoney(li.lineTotal, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remove line"
                        className="col-span-1 flex h-8 items-center justify-center text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                {/* Discount, Tax, Due Date */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Discount Type
                    </label>
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                      className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                    >
                      <option value="flat">Flat</option>
                      <option value="percent">%</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Discount Val
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={discountValueInput}
                      onChange={(e) => setDiscountValueInput(e.target.value)}
                      className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                      Tax %
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={taxRateInput}
                      onChange={(e) => setTaxRateInput(e.target.value)}
                      className="mt-0.5 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    aria-label="Due Date"
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  />
                  <input
                    value={invoiceNotes}
                    onChange={(e) => setInvoiceNotes(e.target.value)}
                    placeholder="Invoice remarks..."
                    className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-sky-300/10">
                  <div className="text-xs tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">Net Total: </span>
                    <strong className="font-mono text-sm text-[#0B3C5D] dark:text-white">
                      {formatMoney(draftTotals.grandTotal, currency)}
                    </strong>
                    {draftTotals.balanceDue > 0 && (
                      <span className="ml-2 font-mono font-bold text-[#F26430] dark:text-[#FF8C3B]">
                        (Due: {formatMoney(draftTotals.balanceDue, currency)})
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={savingInvoice}
                    onClick={handleSaveInvoice}
                    className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3.5 text-xs font-bold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4]"
                  >
                    <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {savingInvoice ? 'Saving...' : linkedInvoice ? 'Update Invoice' : 'Issue Invoice'}
                  </button>
                </div>
              </section>

              {/* Multi-Method / Split Payment & Refund Checkout */}
              <form
                onSubmit={handleRecordPayment}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] xl:col-span-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0B3C5D] dark:text-sky-200">
                    <CreditCard className="h-4 w-4 text-[#F26430]" aria-hidden="true" />
                    POS Checkout
                  </h4>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-sky-300/15 dark:bg-[#091A2A]">
                    <button
                      type="button"
                      onClick={() => setPayMode('collect')}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                        payMode === 'collect'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Payment
                    </button>
                    <button
                      type="button"
                      disabled={!linkedInvoice || linkedInvoice.paidAmount <= 0}
                      onClick={() => setPayMode('refund')}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-bold disabled:opacity-40 ${
                        payMode === 'refund'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      Refund
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 p-3 text-xs tabular-nums dark:bg-[#091A2A]">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>Paid to Date</span>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {formatMoney(draftTotals.paidAmount, currency)}
                    </span>
                  </div>
                  <div className="mt-1 flex justify-between text-sm font-extrabold text-[#F26430] dark:text-[#FF8C3B]">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatMoney(draftTotals.balanceDue, currency)}</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      {payMode === 'refund' ? 'Refund Amount' : 'Tender Amount'} ({currency})
                    </label>
                    {payMode === 'collect' && draftTotals.balanceDue > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayAmountInput(String(draftTotals.balanceDue))}
                        className="text-[11px] font-bold text-[#0A7EA4] hover:underline dark:text-sky-300"
                      >
                        Fill Full Balance
                      </button>
                    )}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payAmountInput}
                    onChange={(e) => setPayAmountInput(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-bold tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Method
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-1.5">
                    {(['cash', 'bank_transfer', 'card', 'mobile_wallet', 'split'] as PaymentMethod[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPayMethod(m)}
                        className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-bold ${
                          payMethod === m
                            ? 'border-[#0B3C5D] bg-[#0B3C5D] text-white dark:border-[#0A7EA4] dark:bg-[#0A7EA4]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-sky-300/15 dark:bg-[#091A2A] dark:text-slate-200'
                        }`}
                      >
                        {m === 'split' && <Split className="h-3 w-3" aria-hidden="true" />}
                        {PAYMENT_METHOD_LABELS[m]}
                      </button>
                    ))}
                  </div>
                </div>

                {payMethod === 'split' && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-sky-300/15 dark:bg-[#091A2A]">
                    <p className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                      Split Breakdown (Must equal tender amount)
                    </p>
                    {splitParts.map((part, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-1.5">
                        <select
                          value={part.method}
                          onChange={(e) =>
                            setSplitParts((prev) =>
                              prev.map((sp, i) =>
                                i === idx
                                  ? { ...sp, method: e.target.value as Exclude<PaymentMethod, 'split'> }
                                  : sp,
                              ),
                            )
                          }
                          className="col-span-5 min-h-[32px] rounded-lg border border-slate-300 bg-white px-1.5 text-[11px] dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                        >
                          {(['cash', 'bank_transfer', 'card', 'mobile_wallet'] as const).map((m) => (
                            <option key={m} value={m}>
                              {PAYMENT_METHOD_LABELS[m]}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={part.amount}
                          onChange={(e) =>
                            setSplitParts((prev) =>
                              prev.map((sp, i) =>
                                i === idx ? { ...sp, amount: parseFloat(e.target.value) || 0 } : sp,
                              ),
                            )
                          }
                          className="col-span-4 min-h-[32px] rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                        />
                        <input
                          value={part.referenceNumber || ''}
                          onChange={(e) =>
                            setSplitParts((prev) =>
                              prev.map((sp, i) => (i === idx ? { ...sp, referenceNumber: e.target.value } : sp)),
                            )
                          }
                          placeholder="Ref"
                          className="col-span-3 min-h-[32px] rounded-lg border border-slate-300 bg-white px-1.5 font-mono text-[11px] dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <input
                  value={payRefInput}
                  onChange={(e) => setPayRefInput(e.target.value)}
                  placeholder="Bank slip / Wallet Ref # (optional)"
                  className="min-h-[36px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                />
                <input
                  value={payNotesInput}
                  onChange={(e) => setPayNotesInput(e.target.value)}
                  placeholder="Payment note (optional)"
                  className="min-h-[36px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                />

                {errorMsg && (
                  <p
                    role="alert"
                    className="flex items-start gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={recordingPayment || linkedInvoice?.status === 'void'}
                  className={`pressable flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-white disabled:opacity-50 ${
                    payMode === 'refund'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-[#F26430] hover:bg-[#DC501F]'
                  }`}
                >
                  {payMode === 'refund' ? (
                    <>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      {recordingPayment ? 'Refunding...' : 'Post Refund Entry'}
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {recordingPayment ? 'Recording...' : 'Record Payment'}
                    </>
                  )}
                </button>

                {/* Recent Payment Receipts for Package */}
                {bookingPayments.length > 0 && (
                  <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-sky-300/10">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Receipts ({bookingPayments.length})
                    </p>
                    <div className="max-h-36 space-y-1 overflow-y-auto">
                      {bookingPayments.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-[#091A2A]"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-mono font-bold text-slate-800 dark:text-slate-200">
                              {p.receiptNumber} · {PAYMENT_METHOD_LABELS[p.method]}
                            </p>
                            <p className="truncate text-[10px] text-slate-500">
                              {formatDateTime(p.paidAt)}
                              {p.referenceNumber ? ` · #${p.referenceNumber}` : ''}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 font-mono font-bold tabular-nums ${
                              p.isRefund
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {p.isRefund ? '-' : '+'}
                            {formatMoney(p.amount, p.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
