import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Printer,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Invoice, PaymentMethod } from '../../types/domain';
import { formatShortDate } from '../../utils/cargoLogic';
import { formatMoney } from '../../utils/currency';
import {
  computeFinanceAnalytics,
  PAYMENT_METHOD_LABELS,
} from '../../utils/posAccounting';
import { ModalPortal } from '../ModalPortal';

interface FinanceDashboardPanelProps {
  onOpenReceipt: (invoice: Invoice) => void;
  onJumpToPosBooking: (bookingId: string) => void;
  onToast: (msg: string) => void;
}

export function FinanceDashboardPanel({
  onOpenReceipt,
  onJumpToPosBooking,
  onToast,
}: FinanceDashboardPanelProps) {
  const {
    state,
    invoices,
    payments,
    expenses,
    activeShift,
    recordPosPayment,
  } = useApp();

  const analytics = useMemo(
    () =>
      computeFinanceAnalytics({
        invoices,
        payments,
        expenses,
        bookings: state.bookings,
        trips: state.trips,
      }),
    [expenses, invoices, payments, state.bookings, state.trips],
  );

  // Accounts Receivable filter & quick payment modal
  const [arSearch, setArSearch] = useState('');
  const [arFilter, setArFilter] = useState<'all_open' | 'unpaid' | 'partial'>('all_open');
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [quickPayAmount, setQuickPayAmount] = useState('');
  const [quickPayMethod, setQuickPayMethod] = useState<Exclude<PaymentMethod, 'split'>>('cash');
  const [quickPayRef, setQuickPayRef] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const openReceivables = useMemo(() => {
    const q = arSearch.trim().toLowerCase();
    return invoices
      .filter((inv) => inv.balanceDue > 0 && (inv.status === 'unpaid' || inv.status === 'partial'))
      .filter((inv) => (arFilter === 'all_open' ? true : inv.status === arFilter))
      .filter((inv) => {
        if (!q) return true;
        return (
          inv.invoiceNumber.toLowerCase().includes(q) ||
          inv.trackingCode.toLowerCase().includes(q) ||
          inv.customerName.toLowerCase().includes(q) ||
          inv.customerPhone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.balanceDue - a.balanceDue);
  }, [arFilter, arSearch, invoices]);

  const maxDailyChartValue = useMemo(() => {
    const maxVal = analytics.dailyTrend.reduce(
      (m, d) => Math.max(m, d.collectedMmk, d.expenseMmk),
      1,
    );
    return maxVal;
  }, [analytics.dailyTrend]);

  const methodRows = useMemo(
    () =>
      (['cash', 'bank_transfer', 'card', 'mobile_wallet'] as const).map((method) => ({
        method,
        amountMmk: analytics.revenueByMethodMmk[method],
      })),
    [analytics.revenueByMethodMmk],
  );

  const maxMethodTotal = useMemo(
    () => methodRows.reduce((m, row) => Math.max(m, row.amountMmk), 1),
    [methodRows],
  );

  const openQuickPay = (inv: Invoice) => {
    setPayingInvoice(inv);
    setQuickPayAmount(String(inv.balanceDue));
    setQuickPayMethod('cash');
    setQuickPayRef('');
    setPayError(null);
  };

  const handleSubmitQuickPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice || submittingPay) return;
    const amt = Number(quickPayAmount) || 0;
    if (amt <= 0) {
      setPayError('Enter a valid payment amount.');
      return;
    }
    setSubmittingPay(true);
    setPayError(null);
    try {
      const res = await recordPosPayment({
        invoiceId: payingInvoice.id,
        amount: amt,
        method: quickPayMethod,
        referenceNumber: quickPayRef.trim() || undefined,
        shiftId: activeShift?.id,
      });
      if (!res.ok) {
        setPayError(res.error || 'Could not record payment.');
        return;
      }
      onToast(
        `Recorded ${formatMoney(amt, payingInvoice.currency)} on ${payingInvoice.invoiceNumber}.`,
      );
      setPayingInvoice(null);
    } finally {
      setSubmittingPay(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 7 Accounting & Operations KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {[
          {
            label: "Today's Collections",
            value: formatMoney(analytics.kpis.todaysCollectionsMmk, 'MMK'),
            accent: 'border-t-emerald-600',
            text: 'text-emerald-700 dark:text-emerald-400',
          },
          {
            label: 'Total Revenue',
            value: formatMoney(analytics.kpis.totalRevenueMmk, 'MMK'),
            accent: 'border-t-[#0B3C5D] dark:border-t-[#38BDF8]',
            text: 'text-[#0B3C5D] dark:text-sky-200',
          },
          {
            label: 'Accounts Receivable',
            value: formatMoney(analytics.kpis.accountsReceivableMmk, 'MMK'),
            accent: 'border-t-[#F26430]',
            text: 'text-[#F26430] dark:text-[#FF8C3B]',
          },
          {
            label: 'Total Expenses',
            value: formatMoney(analytics.kpis.totalExpensesMmk, 'MMK'),
            accent: 'border-t-rose-600',
            text: 'text-rose-700 dark:text-rose-400',
          },
          {
            label: 'Net Profit',
            value: formatMoney(analytics.kpis.netProfitMmk, 'MMK'),
            accent: analytics.kpis.netProfitMmk >= 0 ? 'border-t-[#0A7EA4]' : 'border-t-rose-600',
            text:
              analytics.kpis.netProfitMmk >= 0
                ? 'text-[#0A7EA4] dark:text-sky-300'
                : 'text-rose-700 dark:text-rose-400',
          },
          {
            label: 'Packages Handled',
            value: String(analytics.kpis.packagesHandled),
            accent: 'border-t-slate-500',
            text: 'text-slate-900 dark:text-white',
          },
          {
            label: 'Avg Revenue / kg',
            value: formatMoney(analytics.kpis.avgRevenuePerKgMmk, 'MMK'),
            accent: 'border-t-amber-500',
            text: 'text-amber-700 dark:text-amber-300',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className={`rounded-2xl border border-slate-200 border-t-4 ${kpi.accent} bg-white p-3.5 dark:border-sky-300/15 dark:bg-[#0D2134]`}
          >
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className={`mt-1.5 font-mono text-base font-extrabold tabular-nums ${kpi.text}`}>
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Charts Row: Daily Trend & Revenue by Payment Method */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Daily Revenue vs Expense Trend */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0B3C5D] dark:text-white">
              <TrendingUp className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
              14-Day Collections vs. Expenses (MMK)
            </h3>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#0A7EA4]" aria-hidden="true" />
                Collections
              </span>
              <span className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#F26430]" aria-hidden="true" />
                Expenses
              </span>
            </div>
          </div>

          <div className="mt-4 flex h-44 items-end gap-1.5 overflow-x-auto pb-1">
            {analytics.dailyTrend.map((d) => {
              const revPct = Math.round((d.collectedMmk / maxDailyChartValue) * 100);
              const expPct = Math.round((d.expenseMmk / maxDailyChartValue) * 100);
              return (
                <div
                  key={d.dateKey}
                  className="flex min-w-[26px] flex-1 flex-col items-center gap-1"
                  title={`${d.dateKey}: Collected ${formatMoney(d.collectedMmk, 'MMK')} | Expense ${formatMoney(d.expenseMmk, 'MMK')}`}
                >
                  <div className="flex h-36 w-full items-end justify-center gap-0.5">
                    <div
                      className="w-2.5 rounded-t bg-[#0A7EA4] transition-all dark:bg-[#38BDF8]"
                      style={{ height: `${Math.max(revPct, d.collectedMmk > 0 ? 4 : 0)}%` }}
                    />
                    <div
                      className="w-2.5 rounded-t bg-[#F26430] transition-all"
                      style={{ height: `${Math.max(expPct, d.expenseMmk > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                  <span className="font-mono text-[9px] text-slate-400 tabular-nums">
                    {d.dateKey.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Revenue by Payment Method */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:col-span-5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0B3C5D] dark:text-white">
            <CreditCard className="h-4 w-4 text-[#F26430]" aria-hidden="true" />
            Collections by Payment Method (MMK)
          </h3>
          <div className="mt-4 space-y-3">
            {methodRows.map((row) => {
              const pct = Math.round((row.amountMmk / maxMethodTotal) * 100);
              return (
                <div key={row.method} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {PAYMENT_METHOD_LABELS[row.method]}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#0B3C5D] dark:text-sky-200">
                      {formatMoney(row.amountMmk, 'MMK')}
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#091A2A]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0B3C5D] to-[#0A7EA4] dark:from-[#0A7EA4] dark:to-[#38BDF8]"
                      style={{ width: `${row.amountMmk > 0 ? Math.max(pct, 3) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Trip Profitability Comparison */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
        <div className="border-b border-slate-200 px-4 py-3 dark:border-sky-300/10">
          <h3 className="text-sm font-bold text-[#0B3C5D] dark:text-white">
            Trip Profitability Comparison (Revenue vs. Cost vs. Net Profit in MMK)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Trip / Route</th>
                <th className="px-3 py-2.5 text-right">Pkgs</th>
                <th className="px-3 py-2.5 text-right">Invoiced</th>
                <th className="px-3 py-2.5 text-right">Collected</th>
                <th className="px-3 py-2.5 text-right">A/R</th>
                <th className="px-3 py-2.5 text-right">Expenses</th>
                <th className="px-4 py-2.5 text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-sky-300/10">
              {analytics.tripPnl.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No trips available for profitability tracking yet.
                  </td>
                </tr>
              ) : (
                analytics.tripPnl.map((row) => (
                  <tr key={row.tripId} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                    <td className="px-4 py-2.5">
                      <p className="font-mono font-bold text-[#0B3C5D] dark:text-sky-200">
                        {row.tripCode}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{row.routeLabel}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">{row.packageCount}</td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      {formatMoney(row.invoicedRevenueMmk, 'MMK')}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {formatMoney(row.collectedMmk, 'MMK')}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-amber-700 dark:text-amber-300">
                      {formatMoney(row.receivableMmk, 'MMK')}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-rose-700 dark:text-rose-400">
                      {formatMoney(row.expenseMmk, 'MMK')}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-extrabold ${
                        row.netProfitMmk >= 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {formatMoney(row.netProfitMmk, 'MMK')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Accounts Receivable (A/R) Ledger */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-sky-300/10">
          <div>
            <h3 className="text-sm font-bold text-[#0B3C5D] dark:text-white">
              Accounts Receivable Ledger ({openReceivables.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Unpaid &amp; partial invoices with one-click payment collection.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={arSearch}
                onChange={(e) => setArSearch(e.target.value)}
                placeholder="Search customer, invoice #, tracking..."
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white pl-8 pr-3 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
              />
            </div>
            <select
              aria-label="Filter A/R status"
              value={arFilter}
              onChange={(e) => setArFilter(e.target.value as 'all_open' | 'unpaid' | 'partial')}
              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            >
              <option value="all_open">All Open Balances</option>
              <option value="unpaid">Unpaid Only</option>
              <option value="partial">Partial / Deposit</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Invoice / Tracking</th>
                <th className="px-3 py-2.5">Customer</th>
                <th className="px-3 py-2.5">Due Date</th>
                <th className="px-3 py-2.5 text-right">Total</th>
                <th className="px-3 py-2.5 text-right">Paid</th>
                <th className="px-3 py-2.5 text-right">Balance Due</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-sky-300/10">
              {openReceivables.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    All invoices are settled — zero open receivables.
                  </td>
                </tr>
              ) : (
                openReceivables.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onJumpToPosBooking(inv.bookingId)}
                        className="font-mono font-bold text-[#0B3C5D] hover:underline dark:text-sky-200"
                      >
                        {inv.invoiceNumber}
                      </button>
                      <p className="font-mono text-[11px] text-slate-500">{inv.trackingCode}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {inv.customerName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{inv.customerPhone}</p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {inv.dueDate ? formatShortDate(inv.dueDate) : 'On receipt'}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      {formatMoney(inv.grandTotal, inv.currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {formatMoney(inv.paidAmount, inv.currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-extrabold text-[#F26430] dark:text-[#FF8C3B]">
                      {formatMoney(inv.balanceDue, inv.currency)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(inv)}
                          aria-label={`Print invoice ${inv.invoiceNumber}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-300"
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openQuickPay(inv)}
                          className="pressable inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#F26430] px-2.5 text-[11px] font-bold text-white hover:bg-[#DC501F]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Record Payment
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* One-Click Record Payment Modal */}
      {payingInvoice && (
        <ModalPortal>
          <div
            className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/55 backdrop-blur-[2px] dark:bg-black/75 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Record payment for ${payingInvoice.invoiceNumber}`}
          >
            <form
              onSubmit={handleSubmitQuickPay}
              className="animate-sheet-up pb-safe w-full max-w-md space-y-4 rounded-t-3xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-bold text-[#0A7EA4] dark:text-sky-300">
                    {payingInvoice.invoiceNumber} · {payingInvoice.trackingCode}
                  </p>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Collect Payment — {payingInvoice.customerName}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingInvoice(null)}
                  aria-label="Close modal"
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="rounded-xl bg-slate-50 p-3 text-xs tabular-nums dark:bg-[#091A2A]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Outstanding Balance</span>
                  <strong className="font-mono text-sm text-[#F26430]">
                    {formatMoney(payingInvoice.balanceDue, payingInvoice.currency)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Amount ({payingInvoice.currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={quickPayAmount}
                  onChange={(e) => setQuickPayAmount(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-bold tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Payment Method
                </label>
                <select
                  value={quickPayMethod}
                  onChange={(e) =>
                    setQuickPayMethod(e.target.value as Exclude<PaymentMethod, 'split'>)
                  }
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-white"
                >
                  {(['cash', 'bank_transfer', 'card', 'mobile_wallet'] as const).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Reference / Slip Number (Optional)
                </label>
                <input
                  value={quickPayRef}
                  onChange={(e) => setQuickPayRef(e.target.value)}
                  placeholder="e.g. KBZ-44219"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-white"
                />
              </div>

              {payError && (
                <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
                  {payError}
                </p>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPayingInvoice(null)}
                  className="min-h-[40px] flex-1 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 dark:border-sky-300/20 dark:text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="min-h-[40px] flex-1 rounded-xl bg-[#F26430] text-xs font-bold text-white hover:bg-[#DC501F] disabled:opacity-60"
                >
                  {submittingPay ? 'Saving...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
