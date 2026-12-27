import React, { useMemo, useState } from 'react';
import { Lock, Plus, Trash2, Unlock, Wallet } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { CurrencyCode, ExpenseCategory } from '../../types/domain';
import { formatDateTime } from '../../utils/cargoLogic';
import { formatMoney } from '../../utils/currency';
import {
  computeShiftSummary,
  EXPENSE_CATEGORY_LABELS,
} from '../../utils/posAccounting';

interface ShiftExpensesPanelProps {
  onToast: (msg: string) => void;
}

const CURRENCIES: CurrencyCode[] = ['MMK', 'USD', 'THB', 'JPY', 'KRW', 'SGD', 'CNY', 'EUR'];

export function ShiftExpensesPanel({ onToast }: ShiftExpensesPanelProps) {
  const {
    state,
    shifts,
    payments,
    expenses,
    activeShift,
    openCashShift,
    closeCashShift,
    saveExpense,
    deleteExpense,
  } = useApp();

  // Open Shift form
  const [registerName, setRegisterName] = useState('Main Counter Drawer');
  const [shiftCurrency, setShiftCurrency] = useState<CurrencyCode>('MMK');
  const [openingFloatInput, setOpeningFloatInput] = useState('100000');
  const [shiftNotes, setShiftNotes] = useState('');
  const [openingShift, setOpeningShift] = useState(false);

  // Close Shift form
  const [actualClosingInput, setActualClosingInput] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [closingShift, setClosingShift] = useState(false);

  // Expense form
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('air_sea_linehaul');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState<CurrencyCode>('MMK');
  const [expTripId, setExpTripId] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expRef, setExpRef] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deductPettyCash, setDeductPettyCash] = useState(false);
  const [savingExp, setSavingExp] = useState(false);
  const [expFilterCat, setExpFilterCat] = useState<'all' | ExpenseCategory>('all');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeShiftSummary = useMemo(() => {
    if (!activeShift) return null;
    const counted = Number(actualClosingInput);
    const tally = computeShiftSummary({
      openingFloat: activeShift.openingFloat,
      currency: activeShift.currency,
      payments,
      expenses,
      shiftId: activeShift.id,
      actualClosingCash:
        Number.isFinite(counted) && actualClosingInput !== '' ? counted : undefined,
    });
    return {
      ...tally,
      nonCashCollected:
        tally.transferCollected + tally.cardCollected + tally.walletCollected,
    };
  }, [activeShift, actualClosingInput, expenses, payments]);

  const filteredExpenses = useMemo(() => {
    return expenses
      .filter((e) => (expFilterCat === 'all' ? true : e.category === expFilterCat))
      .sort((a, b) => new Date(b.incurredAt).getTime() - new Date(a.incurredAt).getTime());
  }, [expFilterCat, expenses]);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (openingShift) return;
    setErrorMsg(null);
    setOpeningShift(true);
    try {
      const res = await openCashShift({
        registerName: registerName.trim() || 'Main Counter',
        currency: shiftCurrency,
        openingFloat: Math.max(0, Number(openingFloatInput) || 0),
        notes: shiftNotes.trim() || undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not open shift.');
        return;
      }
      setShiftNotes('');
      onToast(`Opened cash shift "${res.shift?.registerName}".`);
    } finally {
      setOpeningShift(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift || closingShift) return;
    const counted = Number(actualClosingInput);
    if (!Number.isFinite(counted) || counted < 0) {
      setErrorMsg('Enter the actual counted cash amount in drawer.');
      return;
    }
    setErrorMsg(null);
    setClosingShift(true);
    try {
      const res = await closeCashShift({
        shiftId: activeShift.id,
        actualClosingCash: counted,
        notes: closingNotes.trim() || undefined,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not close shift.');
        return;
      }
      setActualClosingInput('');
      setClosingNotes('');
      onToast(`Closed shift with variance ${formatMoney(res.shift?.variance || 0, activeShift.currency)}.`);
    } finally {
      setClosingShift(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingExp) return;
    const amt = Number(expAmount) || 0;
    if (!expDesc.trim() || amt <= 0) {
      setErrorMsg('Enter an expense description and amount greater than 0.');
      return;
    }
    setErrorMsg(null);
    setSavingExp(true);
    try {
      const res = await saveExpense({
        category: expCategory,
        description: expDesc.trim(),
        amount: amt,
        currency: expCurrency,
        tripId: expTripId || undefined,
        shiftId: deductPettyCash && activeShift ? activeShift.id : undefined,
        vendor: expVendor.trim() || undefined,
        referenceNumber: expRef.trim() || undefined,
        incurredAt: expDate,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not log expense.');
        return;
      }
      setExpDesc('');
      setExpAmount('');
      setExpVendor('');
      setExpRef('');
      setDeductPettyCash(false);
      onToast(`Logged ${EXPENSE_CATEGORY_LABELS[expCategory]} expense.`);
    } finally {
      setSavingExp(false);
    }
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
        >
          {errorMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Cash Drawer / Shift Management */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B3C5D] dark:text-white">
              <Wallet className="h-4 w-4 text-[#F26430]" aria-hidden="true" />
              Cash Drawer &amp; Shift Register
            </h3>
            <span
              className={`rounded-lg px-2 py-0.5 text-[11px] font-bold uppercase ${
                activeShift
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {activeShift ? 'Shift Open' : 'No Open Shift'}
            </span>
          </div>

          {activeShift && activeShiftSummary ? (
            <form onSubmit={handleCloseShift} className="space-y-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-500/25 dark:bg-emerald-950/25">
                <p className="font-bold text-emerald-900 dark:text-emerald-200">
                  {activeShift.registerName} · {activeShift.currency}
                </p>
                <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                  Opened {formatDateTime(activeShift.openedAt)} by {activeShift.openedByAdminName}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs tabular-nums dark:bg-[#091A2A]">
                <div>
                  <span className="text-[10px] text-slate-500">Opening Float</span>
                  <p className="font-mono font-bold text-slate-900 dark:text-white">
                    {formatMoney(activeShift.openingFloat, activeShift.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500">Cash Collected</span>
                  <p className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    +{formatMoney(activeShift.cashCollected, activeShift.currency)}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500">Bank / Card / Wallet</span>
                  <p className="font-mono font-bold text-[#0A7EA4] dark:text-sky-300">
                    {formatMoney(
                      activeShiftSummary.nonCashCollected,
                      activeShift.currency,
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500">Cash Refunds &amp; Petty Cash</span>
                  <p className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    -{formatMoney(activeShift.cashRefunds + activeShift.pettyCashTotal, activeShift.currency)}
                  </p>
                </div>
                <div className="col-span-2 border-t border-slate-200 pt-2 dark:border-sky-300/10">
                  <div className="flex justify-between font-extrabold text-[#0B3C5D] dark:text-sky-200">
                    <span>Expected Closing Cash</span>
                    <span className="font-mono">
                      {formatMoney(activeShiftSummary.expectedClosingCash, activeShift.currency)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Actual Counted Cash ({activeShift.currency}) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={actualClosingInput}
                  onChange={(e) => setActualClosingInput(e.target.value)}
                  placeholder={String(activeShiftSummary.expectedClosingCash)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-bold tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-white"
                />
                {actualClosingInput !== '' && activeShiftSummary.variance !== null && (
                  <p
                    className={`mt-1 font-mono text-xs font-bold tabular-nums ${
                      activeShiftSummary.variance === 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : activeShiftSummary.variance > 0
                          ? 'text-sky-700 dark:text-sky-300'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    Variance: {activeShiftSummary.variance > 0 ? '+' : ''}
                    {formatMoney(activeShiftSummary.variance, activeShift.currency)}
                  </p>
                )}
              </div>

              <input
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="Shift handover notes (optional)"
                className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
              />

              <button
                type="submit"
                disabled={closingShift}
                className="pressable flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#0B3C5D] text-xs font-bold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4]"
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                {closingShift ? 'Closing Shift...' : 'Close & Reconcile Shift'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleOpenShift} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Register / Counter Name
                </label>
                <input
                  required
                  value={registerName}
                  onChange={(e) => setRegisterName(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Drawer Currency
                  </label>
                  <select
                    value={shiftCurrency}
                    onChange={(e) => setShiftCurrency(e.target.value as CurrencyCode)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Opening Float
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={openingFloatInput}
                    onChange={(e) => setOpeningFloatInput(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  />
                </div>
              </div>
              <input
                value={shiftNotes}
                onChange={(e) => setShiftNotes(e.target.value)}
                placeholder="Opening notes (optional)"
                className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={openingShift}
                className="pressable flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#F26430] text-xs font-bold text-white hover:bg-[#DC501F] disabled:opacity-60"
              >
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                {openingShift ? 'Opening...' : 'Open Daily Cash Shift'}
              </button>
            </form>
          )}

          {/* Recent Closed Shifts */}
          {shifts.filter((s) => s.status === 'closed').length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-sky-300/10">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Recent Closed Shifts
              </p>
              <div className="max-h-48 space-y-1.5 overflow-y-auto">
                {shifts
                  .filter((s) => s.status === 'closed')
                  .slice(0, 8)
                  .map((sh) => (
                    <div
                      key={sh.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] dark:bg-[#091A2A]"
                    >
                      <div>
                        <p className="font-bold text-slate-800 dark:text-slate-200">{sh.registerName}</p>
                        <p className="text-[10px] text-slate-500">
                          {sh.closedAt ? formatDateTime(sh.closedAt) : ''} · {sh.closedByAdminName}
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {formatMoney(sh.actualClosingCash ?? 0, sh.currency)}
                        </p>
                        <p
                          className={`text-[10px] font-bold ${
                            (sh.variance ?? 0) === 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          Var: {formatMoney(sh.variance ?? 0, sh.currency)}
                        </p>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </section>

        {/* Expense Logger & Operations Cost Ledger */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:col-span-7">
          <h3 className="text-sm font-extrabold text-[#0B3C5D] dark:text-white">
            Log Operational Expense
          </h3>

          <form onSubmit={handleAddExpense} className="space-y-3 rounded-xl bg-slate-50 p-3.5 dark:bg-[#091A2A]">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Category *
                </label>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                >
                  {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {EXPENSE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Amount *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold tabular-nums dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Currency
                </label>
                <select
                  value={expCurrency}
                  onChange={(e) => setExpCurrency(e.target.value as CurrencyCode)}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Description *
                </label>
                <input
                  required
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="e.g. BKK-YGN air cargo pallet clearance"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Link to Trip (Optional)
                </label>
                <select
                  value={expTripId}
                  onChange={(e) => setExpTripId(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                >
                  <option value="">General Operations (No Trip)</option>
                  {state.trips.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.tripCode} ({tr.originCity} → {tr.destinationCity})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="date"
                required
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                aria-label="Incurred Date"
                className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
              />
              <input
                value={expVendor}
                onChange={(e) => setExpVendor(e.target.value)}
                placeholder="Vendor / Payee"
                className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
              />
              <input
                value={expRef}
                onChange={(e) => setExpRef(e.target.value)}
                placeholder="Voucher / Ref #"
                className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label
                className={`flex items-center gap-2 text-xs font-semibold ${
                  activeShift
                    ? 'cursor-pointer text-slate-700 dark:text-slate-200'
                    : 'cursor-not-allowed text-slate-400'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={!activeShift}
                  checked={deductPettyCash}
                  onChange={(e) => setDeductPettyCash(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Deduct from active cash drawer petty cash
              </label>

              <button
                type="submit"
                disabled={savingExp}
                className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-4 text-xs font-bold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {savingExp ? 'Saving...' : 'Log Expense'}
              </button>
            </div>
          </form>

          {/* Expenses Table */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Posted Expenses ({filteredExpenses.length})
              </h4>
              <select
                aria-label="Filter expenses by category"
                value={expFilterCat}
                onChange={(e) => setExpFilterCat(e.target.value as 'all' | ExpenseCategory)}
                className="min-h-[32px] rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
              >
                <option value="all">All Categories</option>
                {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((c) => (
                  <option key={c} value={c}>
                    {EXPENSE_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-sky-300/15">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Date / Category</th>
                    <th className="px-3 py-2">Description</th>
                    <th className="px-3 py-2">Trip</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="px-2 py-2 text-right">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-sky-300/10">
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        No operational expenses logged yet.
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                        <td className="px-3 py-2">
                          <p className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200">
                            {exp.incurredAt}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {EXPENSE_CATEGORY_LABELS[exp.category]}
                          </p>
                        </td>
                        <td className="px-3 py-2">
                          <p className="font-medium text-slate-900 dark:text-slate-100">
                            {exp.description}
                          </p>
                          {(exp.vendor || exp.referenceNumber) && (
                            <p className="text-[10px] text-slate-500">
                              {[exp.vendor, exp.referenceNumber].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-[#0B3C5D] dark:text-sky-200">
                          {exp.tripCode || 'General'}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <p className="font-mono font-bold text-rose-700 dark:text-rose-400">
                            {formatMoney(exp.amount, exp.currency)}
                          </p>
                          {exp.currency !== 'MMK' && (
                            <p className="font-mono text-[10px] text-slate-400">
                              ~{formatMoney(exp.amountMmkSnapshot, 'MMK')}
                            </p>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await deleteExpense(exp.id);
                              if (res.ok) onToast('Expense deleted.');
                              else if (res.error) setErrorMsg(res.error);
                            }}
                            aria-label={`Delete expense ${exp.description}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
