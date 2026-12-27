import React, { useMemo, useState } from 'react';
import { Check, Copy, FileText, Printer, Receipt, X } from 'lucide-react';
import type { Facility, Invoice, PackageBooking, PaymentRecord, ShipmentTrip } from '../../types/domain';
import { BrandLogo } from '../BrandLogo';
import { ModalPortal } from '../ModalPortal';
import { convertToMmk, formatMoney } from '../../utils/currency';
import { formatDateTime } from '../../utils/cargoLogic';
import { BOOKING_SOURCE_LABELS, PAYMENT_METHOD_LABELS } from '../../utils/posAccounting';

interface ReceiptPrintModalProps {
  invoice: Invoice;
  booking?: PackageBooking | null;
  trip?: ShipmentTrip | null;
  facility?: Facility | null;
  payments: PaymentRecord[];
  onClose: () => void;
}

export function ReceiptPrintModal({
  invoice,
  booking,
  trip,
  facility,
  payments,
  onClose,
}: ReceiptPrintModalProps) {
  const [formatMode, setFormatMode] = useState<'a4' | 'thermal'>('a4');
  const [copiedSlip, setCopiedSlip] = useState(false);

  const invoicePayments = useMemo(
    () =>
      payments
        .filter((p) => p.invoiceId === invoice.id)
        .sort((a, b) => new Date(a.paidAt).getTime() - new Date(b.paidAt).getTime()),
    [invoice.id, payments],
  );

  const mmkGrandTotal = useMemo(
    () => convertToMmk(invoice.grandTotal, invoice.currency, invoice.mmkFxRateSnapshot),
    [invoice.currency, invoice.grandTotal, invoice.mmkFxRateSnapshot],
  );

  const shareableSummary = useMemo(() => {
    const route = trip
      ? `${trip.originCity} -> ${trip.destinationCity} (${trip.tripCode})`
      : invoice.tripId;
    const lines = [
      `DropSwift Booking & Receipt`,
      `Tracking ID: ${invoice.trackingCode}`,
      `Invoice #: ${invoice.invoiceNumber}`,
      `Customer: ${invoice.customerName} (${invoice.customerPhone})`,
      `Route: ${route}`,
      `Items:`,
      ...invoice.lineItems.map(
        (li) => `- ${li.description} (${li.quantity} ${li.unit}): ${formatMoney(li.lineTotal, invoice.currency)}`,
      ),
      invoice.discountAmount > 0
        ? `Discount: -${formatMoney(invoice.discountAmount, invoice.currency)}`
        : null,
      invoice.taxAmount > 0
        ? `Tax (${invoice.taxRatePercent}%): ${formatMoney(invoice.taxAmount, invoice.currency)}`
        : null,
      `Total: ${formatMoney(invoice.grandTotal, invoice.currency)}${
        invoice.currency !== 'MMK' ? ` (~${formatMoney(mmkGrandTotal, 'MMK')})` : ''
      }`,
      `Paid: ${formatMoney(invoice.paidAmount, invoice.currency)}`,
      `Balance Due: ${formatMoney(invoice.balanceDue, invoice.currency)}`,
      `Status: ${invoice.status.toUpperCase()}`,
    ].filter(Boolean);
    return lines.join('\n');
  }, [invoice, mmkGrandTotal, trip]);

  const handleCopySlip = async () => {
    try {
      await navigator.clipboard.writeText(shareableSummary);
      setCopiedSlip(true);
      window.setTimeout(() => setCopiedSlip(false), 2200);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const stampStyles: Record<Invoice['status'], string> = {
    paid: 'border-emerald-600 text-emerald-700 bg-emerald-50',
    partial: 'border-amber-600 text-amber-700 bg-amber-50',
    unpaid: 'border-rose-600 text-rose-700 bg-rose-50',
    refunded: 'border-sky-700 text-sky-800 bg-sky-50',
    void: 'border-slate-500 text-slate-600 bg-slate-100',
  };

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-start justify-center bg-slate-900/60 px-2 pt-[max(1rem,env(safe-area-inset-top))] pb-[20dvh] backdrop-blur-[2px] dark:bg-black/75 sm:items-center sm:p-4 sm:pb-6"
        role="dialog"
        aria-modal="true"
        aria-label={`Invoice ${invoice.invoiceNumber}`}
      >
        <div className="animate-sheet-up flex max-h-[80dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 shadow-2xl dark:border-sky-300/15 dark:bg-[#071521]">
          {/* Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3 dark:border-sky-300/15 dark:bg-[#0D2134]">
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-sky-300/15 dark:bg-[#091A2A]">
                <button
                  type="button"
                  onClick={() => setFormatMode('a4')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                    formatMode === 'a4'
                      ? 'bg-[#0B3C5D] text-white dark:bg-[#0A7EA4]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  A4 Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setFormatMode('thermal')}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                    formatMode === 'thermal'
                      ? 'bg-[#0B3C5D] text-white dark:bg-[#0A7EA4]'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  80mm Thermal
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySlip}
                className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-sky-200"
              >
                {copiedSlip ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Copied Slip
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Slip
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white hover:bg-[#DC501F]"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close receipt preview"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Printable Document Surface */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div
              className={`print-receipt-root mx-auto bg-white text-slate-900 shadow-sm ${
                formatMode === 'thermal'
                  ? 'print-receipt-thermal max-w-[320px] rounded-xl border border-slate-200 p-4 font-mono text-[11px]'
                  : 'max-w-[720px] rounded-2xl border border-slate-200 p-6 sm:p-8'
              }`}
            >
              {formatMode === 'thermal' ? (
                /* 80MM THERMAL RECEIPT */
                <div className="space-y-2.5 text-slate-900">
                  <div className="border-b border-dashed border-slate-300 pb-2 text-center">
                    <div className="mx-auto mb-1 flex h-8 w-8 items-center justify-center">
                      <BrandLogo alt="DropSwift" />
                    </div>
                    <p className="text-sm font-extrabold tracking-tight text-[#0B3C5D]">DROPSWIFT LOGISTICS</p>
                    {facility && (
                      <p className="text-[10px] text-slate-600">
                        {facility.name} · {facility.city}
                      </p>
                    )}
                    <p className="mt-1 text-[10px] font-bold">
                      {invoice.invoiceNumber} · {invoice.status.toUpperCase()}
                    </p>
                    <p className="text-[10px] text-slate-500">{formatDateTime(invoice.updatedAt)}</p>
                  </div>

                  <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2 text-[10px]">
                    <p>
                      <span className="text-slate-500">TRK:</span>{' '}
                      <strong className="font-bold">{invoice.trackingCode}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">CUST:</span> {invoice.customerName}
                    </p>
                    <p>
                      <span className="text-slate-500">TEL:</span> {invoice.customerPhone}
                    </p>
                    {trip && (
                      <p>
                        <span className="text-slate-500">TRIP:</span> {trip.tripCode} ({trip.originCity} →{' '}
                        {trip.destinationCity})
                      </p>
                    )}
                    {booking?.confirmedWeightKg && (
                      <p>
                        <span className="text-slate-500">WEIGHT:</span> {booking.confirmedWeightKg} kg
                      </p>
                    )}
                  </div>

                  <div className="space-y-1 border-b border-dashed border-slate-300 pb-2">
                    {invoice.lineItems.map((li) => (
                      <div key={li.id} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold leading-tight">{li.description}</p>
                          <p className="text-[10px] text-slate-500">
                            {li.quantity} {li.unit} × {formatMoney(li.unitPrice, invoice.currency)}
                          </p>
                        </div>
                        <span className="shrink-0 font-bold tabular-nums">
                          {formatMoney(li.lineTotal, invoice.currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2 tabular-nums">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{formatMoney(invoice.subtotal, invoice.currency)}</span>
                    </div>
                    {invoice.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Discount</span>
                        <span>-{formatMoney(invoice.discountAmount, invoice.currency)}</span>
                      </div>
                    )}
                    {invoice.taxAmount > 0 && (
                      <div className="flex justify-between">
                        <span>Tax ({invoice.taxRatePercent}%)</span>
                        <span>{formatMoney(invoice.taxAmount, invoice.currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1 text-xs font-extrabold">
                      <span>GRAND TOTAL</span>
                      <span>{formatMoney(invoice.grandTotal, invoice.currency)}</span>
                    </div>
                    {invoice.currency !== 'MMK' && (
                      <div className="flex justify-between text-[10px] text-slate-500">
                        <span>MMK Equiv.</span>
                        <span>~{formatMoney(mmkGrandTotal, 'MMK')}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span>Paid</span>
                      <span>{formatMoney(invoice.paidAmount, invoice.currency)}</span>
                    </div>
                    <div className="flex justify-between font-bold">
                      <span>Balance Due</span>
                      <span>{formatMoney(invoice.balanceDue, invoice.currency)}</span>
                    </div>
                  </div>

                  {invoicePayments.length > 0 && (
                    <div className="space-y-0.5 border-b border-dashed border-slate-300 pb-2 text-[10px]">
                      <p className="font-bold">PAYMENTS</p>
                      {invoicePayments.map((p) => (
                        <div key={p.id} className="flex justify-between gap-2">
                          <span className="truncate">
                            {p.isRefund ? 'REFUND' : PAYMENT_METHOD_LABELS[p.method]}{' '}
                            {p.referenceNumber ? `#${p.referenceNumber}` : ''}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            {p.isRefund ? '-' : ''}
                            {formatMoney(p.amount, p.currency)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-1 text-center text-[10px] text-slate-500">
                    <p>Served by: {invoice.createdByAdminName}</p>
                    <p className="mt-0.5 font-semibold text-slate-700">Thank you for shipping with DropSwift!</p>
                  </div>
                </div>
              ) : (
                /* A4 INVOICE */
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white p-1.5">
                        <BrandLogo alt="DropSwift" />
                      </div>
                      <div>
                        <h2 className="font-display text-xl font-extrabold text-[#0B3C5D]">
                          Drop<span className="text-[#F26430]">Swift</span> Cargo &amp; Freight
                        </h2>
                        <p className="text-xs text-slate-500">
                          {facility
                            ? `${facility.name} · ${facility.city}, ${facility.country}`
                            : 'International Parcel Forwarding'}
                        </p>
                        {facility?.phone && (
                          <p className="font-mono text-[11px] text-slate-500">Tel: {facility.phone}</p>
                        )}
                      </div>
                    </div>

                    <div className="text-right">
                      <span
                        className={`inline-block rounded-lg border-2 px-3 py-1 font-mono text-xs font-extrabold uppercase tracking-wider ${
                          stampStyles[invoice.status]
                        }`}
                      >
                        {invoice.status}
                      </span>
                      <p className="mt-2 font-mono text-sm font-bold text-[#0B3C5D] tabular-nums">
                        {invoice.invoiceNumber}
                      </p>
                      <p className="text-xs text-slate-500">Issued: {formatDateTime(invoice.createdAt)}</p>
                      {invoice.dueDate && (
                        <p className="text-xs font-semibold text-amber-700">Due: {invoice.dueDate}</p>
                      )}
                    </div>
                  </div>

                  {/* Customer & Shipment Grid */}
                  <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                    <div className="space-y-1 text-xs">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Bill To</p>
                      <p className="text-sm font-bold text-slate-900">{invoice.customerName}</p>
                      <p className="font-mono text-slate-600">{invoice.customerPhone}</p>
                      {invoice.customerEmail && <p className="text-slate-600">{invoice.customerEmail}</p>}
                      {booking?.customerAddress && (
                        <p className="text-slate-600">{booking.customerAddress}</p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Source: {BOOKING_SOURCE_LABELS[invoice.bookingSource]}
                      </p>
                    </div>
                    <div className="space-y-1 text-xs sm:text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Shipment Details
                      </p>
                      <p className="font-mono text-sm font-bold text-[#0B3C5D]">{invoice.trackingCode}</p>
                      <p className="font-medium text-slate-700">
                        {trip ? `${trip.tripCode} (${trip.originCity} → ${trip.destinationCity})` : invoice.tripId}
                      </p>
                      {booking?.confirmedWeightKg !== undefined && (
                        <p className="font-mono text-slate-600">
                          Confirmed Weight: {booking.confirmedWeightKg} kg
                          {booking.volumetricWeightKg ? ` (Vol: ${booking.volumetricWeightKg} kg)` : ''}
                        </p>
                      )}
                      {typeof booking?.declaredValue === 'number' && booking.declaredValue > 0 && (
                        <p className="font-mono text-slate-600">
                          Declared Value: {formatMoney(booking.declaredValue, invoice.currency)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Line Items */}
                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <tr>
                          <th className="px-4 py-2.5">Description</th>
                          <th className="px-3 py-2.5 text-right">Qty</th>
                          <th className="px-3 py-2.5 text-right">Unit Price</th>
                          <th className="px-4 py-2.5 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {invoice.lineItems.map((li) => (
                          <tr key={li.id}>
                            <td className="px-4 py-2.5 font-medium text-slate-900">{li.description}</td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {li.quantity} {li.unit}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                              {formatMoney(li.unitPrice, invoice.currency)}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatMoney(li.lineTotal, invoice.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Totals & Payments */}
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Payment History
                      </p>
                      {invoicePayments.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
                          No payments recorded yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs">
                          {invoicePayments.map((p) => (
                            <div key={p.id} className="flex items-center justify-between gap-2 px-3 py-2">
                              <div>
                                <p className="font-semibold text-slate-800">
                                  {p.isRefund ? 'Refund · ' : ''}
                                  {PAYMENT_METHOD_LABELS[p.method]}
                                </p>
                                <p className="font-mono text-[10px] text-slate-500">
                                  {p.receiptNumber}
                                  {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                                  {' · '}
                                  {formatDateTime(p.paidAt)}
                                </p>
                              </div>
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  p.isRefund ? 'text-rose-600' : 'text-emerald-700'
                                }`}
                              >
                                {p.isRefund ? '-' : '+'}
                                {formatMoney(p.amount, p.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      {invoice.notes && (
                        <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                          <strong>Notes:</strong> {invoice.notes}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs tabular-nums">
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal</span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatMoney(invoice.subtotal, invoice.currency)}
                        </span>
                      </div>
                      {invoice.discountAmount > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>
                            Discount ({invoice.discountType === 'percent' ? `${invoice.discountValue}%` : 'Flat'})
                          </span>
                          <span className="font-mono font-semibold">
                            -{formatMoney(invoice.discountAmount, invoice.currency)}
                          </span>
                        </div>
                      )}
                      {invoice.taxAmount > 0 && (
                        <div className="flex justify-between text-slate-600">
                          <span>Tax ({invoice.taxRatePercent}%)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {formatMoney(invoice.taxAmount, invoice.currency)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-[#0B3C5D]">
                        <span>Grand Total</span>
                        <span className="font-mono">{formatMoney(invoice.grandTotal, invoice.currency)}</span>
                      </div>
                      {invoice.currency !== 'MMK' && (
                        <div className="flex justify-between text-[11px] text-slate-500">
                          <span>Approx. MMK (@ {invoice.mmkFxRateSnapshot})</span>
                          <span className="font-mono">~{formatMoney(mmkGrandTotal, 'MMK')}</span>
                        </div>
                      )}
                      <div className="flex justify-between pt-1 text-emerald-700">
                        <span>Total Paid</span>
                        <span className="font-mono font-bold">
                          {formatMoney(invoice.paidAmount, invoice.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-[#F26430]">
                        <span>Balance Due</span>
                        <span className="font-mono">{formatMoney(invoice.balanceDue, invoice.currency)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
