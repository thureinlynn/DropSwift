import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  LayoutDashboard,
  MessageSquareText,
  PlaneLanding,
  PlaneTakeoff,
  PlusCircle,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type {
  AiAdminBulkArriveCard,
  AiAdminBulkDispatchCard,
  AiAdminExpenseCard,
  AiAdminFxUpdateCard,
  AiAdminMessageDraftCard,
  AiAdminNavigateCard,
  AiAdminOpenProxyCard,
  AiAdminOpsBriefingCard,
  AiAdminPaymentCard,
  AiAdminRecordsCard,
  AiAdminSectionTarget,
  AiAdminShiftCard,
  AiAdminStatusCard,
  AiAdminTripCard,
} from '../../lib/aiAssistant';
import { formatShortDate, STATUS_LABELS } from '../../utils/cargoLogic';
import { formatMoney } from '../../utils/currency';
import { EXPENSE_CATEGORY_LABELS, PAYMENT_METHOD_LABELS } from '../../utils/posAccounting';
import { CopyButton } from '../CopyButton';

const SECTION_LABELS: Record<AiAdminSectionTarget, string> = {
  overview: 'Overview',
  pos: 'POS & Finance',
  facilities: 'Hubs / Facilities',
  trips: 'Trips & Rates',
  bookings: 'Bookings',
  rewards: 'Rewards & Promos',
  admins: 'Accounts & Roles',
};

interface AdminAiActionCardProps {
  card:
    | AiAdminStatusCard
    | AiAdminBulkDispatchCard
    | AiAdminBulkArriveCard
    | AiAdminFxUpdateCard
    | AiAdminPaymentCard
    | AiAdminExpenseCard
    | AiAdminShiftCard
    | AiAdminTripCard
    | AiAdminOpsBriefingCard
    | AiAdminMessageDraftCard
    | AiAdminRecordsCard
    | AiAdminOpenProxyCard
    | AiAdminNavigateCard;
  busy: boolean;
  onCancel: (cardId: string) => void;
  onConfirmStatus: (card: AiAdminStatusCard) => void;
  onConfirmBulkDispatch: (card: AiAdminBulkDispatchCard) => void;
  onConfirmBulkArrive: (card: AiAdminBulkArriveCard) => void;
  onConfirmFxUpdate: (card: AiAdminFxUpdateCard) => void;
  onConfirmPayment: (card: AiAdminPaymentCard) => void;
  onConfirmExpense: (card: AiAdminExpenseCard) => void;
  onConfirmShift: (card: AiAdminShiftCard) => void;
  onConfirmTrip: (card: AiAdminTripCard) => void;
  onOpenProxyBooking: (tripId?: string) => void;
  onAdminNavigate: (section: AiAdminSectionTarget, bookingSearch?: string) => void;
  onQuickPrompt: (prompt: string) => void;
}

export function AdminAiActionCards({
  card,
  busy,
  onCancel,
  onConfirmStatus,
  onConfirmBulkDispatch,
  onConfirmBulkArrive,
  onConfirmFxUpdate,
  onConfirmPayment,
  onConfirmExpense,
  onConfirmShift,
  onConfirmTrip,
  onOpenProxyBooking,
  onAdminNavigate,
  onQuickPrompt,
}: AdminAiActionCardProps) {
  if (card.type === 'admin_ops_briefing') {
    return (
      <div className="mt-2.5 overflow-hidden rounded-xl border border-[#1B365D]/20 bg-white dark:border-sky-300/20 dark:bg-[#0D2134]">
        <div className="flex items-center justify-between bg-[#1B365D] px-3 py-2 text-white">
          <span className="flex items-center gap-1.5 text-xs font-bold">
            <LayoutDashboard className="h-3.5 w-3.5 text-[#FF8C3B]" aria-hidden="true" />
            Live Operations Briefing
          </span>
          <span className="font-mono text-[10px] font-semibold text-sky-200 tabular-nums">
            {card.totalBookings} pkgs
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-2.5 text-center text-[11px]">
          <div className="rounded-lg bg-amber-50 p-1.5 dark:bg-amber-950/40">
            <p className="font-mono text-sm font-extrabold text-amber-800 tabular-nums dark:text-amber-300">
              {card.bookedCount}
            </p>
            <p className="text-[10px] font-semibold text-amber-700/80 dark:text-amber-200/80">Booked</p>
          </div>
          <div className="rounded-lg bg-sky-50 p-1.5 dark:bg-sky-950/40">
            <p className="font-mono text-sm font-extrabold text-[#0A7EA4] tabular-nums dark:text-sky-300">
              {card.receivedCount}
            </p>
            <p className="text-[10px] font-semibold text-sky-700/80 dark:text-sky-200/80">Received</p>
          </div>
          <div className="rounded-lg bg-orange-50 p-1.5 dark:bg-orange-950/40">
            <p className="font-mono text-sm font-extrabold text-[#DC501F] tabular-nums dark:text-orange-300">
              {card.inTransitCount}
            </p>
            <p className="text-[10px] font-semibold text-orange-700/80 dark:text-orange-200/80">In Transit</p>
          </div>
        </div>

        <div className="divide-y divide-slate-100 border-t border-slate-100 px-3 text-[11px] dark:divide-sky-300/10 dark:border-sky-300/10">
          <div className="flex items-center justify-between py-1.5">
            <span className="text-slate-500 dark:text-slate-400">Ready for Pickup / Delivered</span>
            <span className="font-mono font-bold text-slate-800 tabular-nums dark:text-slate-100">
              {card.readyForPickupCount} / {card.deliveredCount}
            </span>
          </div>
          <div className="flex items-center justify-between py-1.5">
            <span className="text-slate-500 dark:text-slate-400">Unpaid A/R ({card.unpaidInvoiceCount} inv)</span>
            <span className="font-mono font-bold text-rose-700 tabular-nums dark:text-rose-300">
              {formatMoney(card.totalArMmk, 'MMK')}
            </span>
          </div>
          <div className="flex items-center justify-between py-1.5">
            <span className="text-slate-500 dark:text-slate-400">Collected / Expenses</span>
            <span className="font-mono font-bold text-slate-800 tabular-nums dark:text-slate-100">
              {formatMoney(card.totalCollectedMmk, 'MMK')} / {formatMoney(card.totalExpensesMmk, 'MMK')}
            </span>
          </div>
          <div className="flex items-center justify-between py-1.5">
            <span className="text-slate-500 dark:text-slate-400">Net Cash · Open Shifts</span>
            <span className="font-mono font-bold text-emerald-700 tabular-nums dark:text-emerald-300">
              {formatMoney(card.netCashMmk, 'MMK')} · {card.openShiftCount}
            </span>
          </div>
        </div>

        {(card.dispatchReadyTrips.length > 0 || card.arriveReadyTrips.length > 0) && (
          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 bg-slate-50 px-3 py-2 dark:border-sky-300/10 dark:bg-[#091A2A]">
            {card.dispatchReadyTrips.slice(0, 2).map((tr) => (
              <button
                key={tr.tripId}
                type="button"
                onClick={() => onQuickPrompt(`Bulk dispatch ${tr.tripCode}`)}
                className="pressable inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-[#F26430] px-2.5 text-[10px] font-bold text-white hover:bg-[#DC501F]"
              >
                <PlaneTakeoff className="h-3 w-3" aria-hidden="true" />
                Dispatch {tr.tripCode} ({tr.receivedCount})
              </button>
            ))}
            {card.arriveReadyTrips.slice(0, 2).map((tr) => (
              <button
                key={tr.tripId}
                type="button"
                onClick={() => onQuickPrompt(`Mark trip ${tr.tripCode} arrived`)}
                className="pressable inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-teal-600 px-2.5 text-[10px] font-bold text-white hover:bg-teal-700"
              >
                <PlaneLanding className="h-3 w-3" aria-hidden="true" />
                Arrive {tr.tripCode} ({tr.inTransitCount})
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (card.type === 'admin_records') {
    return (
      <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-sky-300/15 dark:bg-[#0D2134]">
        <p className="flex items-center gap-1.5 font-bold text-[#1B365D] dark:text-sky-200">
          <Search className="h-3.5 w-3.5 text-[#0A7EA4]" aria-hidden="true" />
          Matches for &ldquo;{card.query}&rdquo;
        </p>

        {card.bookings.length === 0 && card.invoices.length === 0 ? (
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            No matching bookings or invoices found.
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {card.bookings.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Bookings ({card.bookings.length})
                </p>
                {card.bookings.map((b) => (
                  <button
                    key={b.bookingId}
                    type="button"
                    onClick={() => onAdminNavigate('bookings', b.trackingCode)}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-left hover:bg-sky-50 dark:border-sky-300/10 dark:bg-[#112A42] dark:hover:bg-sky-950/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] font-bold text-[#1B365D] dark:text-sky-200">
                        {b.trackingCode}
                      </p>
                      <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {b.recipientName} · {b.recipientPhone}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-[11px] font-bold text-slate-800 tabular-nums dark:text-slate-100">
                        {formatMoney(b.totalAmount, b.currency)}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {STATUS_LABELS[b.status]}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {card.invoices.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Invoices ({card.invoices.length})
                </p>
                {card.invoices.map((inv) => (
                  <button
                    key={inv.invoiceId}
                    type="button"
                    onClick={() => onAdminNavigate('pos')}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-left hover:bg-sky-50 dark:border-sky-300/10 dark:bg-[#112A42] dark:hover:bg-sky-950/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] font-bold text-[#1B365D] dark:text-sky-200">
                        {inv.invoiceNumber}
                      </p>
                      <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                        {inv.customerName} · {inv.trackingCode}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-[11px] font-bold text-rose-700 tabular-nums dark:text-rose-300">
                        Due {formatMoney(inv.balanceDue, inv.currency)}
                      </p>
                      <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                        {inv.status}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (card.type === 'admin_status_confirm') {
    return (
      <div className="mt-2.5 rounded-xl border-2 border-[#1B365D]/30 bg-slate-50 p-3 text-xs dark:border-amber-400/35 dark:bg-[#112A42]">
        <p className="flex items-center gap-1.5 font-bold text-[#1B365D] dark:text-amber-300">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          Admin Confirmation · Status Update
        </p>
        <p className="mt-1 text-slate-700 dark:text-slate-200">
          <span className="font-mono font-bold">{card.trackingCode}</span>:{' '}
          {STATUS_LABELS[card.currentStatus]} → <strong>{STATUS_LABELS[card.newStatus]}</strong>
        </p>
        {(card.confirmedWeightKg || card.posStage) && (
          <p className="mt-0.5 text-[11px] font-medium text-[#0A7EA4] dark:text-sky-300">
            {card.confirmedWeightKg ? `Confirmed weight: ${card.confirmedWeightKg} kg` : ''}
            {card.confirmedWeightKg && card.posStage ? ' · ' : ''}
            {card.posStage ? `POS stage: ${card.posStage.replace(/_/g, ' ')}` : ''}
          </p>
        )}
        {card.note && <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{card.note}</p>}
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel="Confirm Status Update"
          doneLabel="Status updated & logged."
          onConfirm={() => onConfirmStatus(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_bulk_dispatch_confirm') {
    return (
      <div className="mt-2.5 rounded-xl border-2 border-[#F26430]/40 bg-orange-50/70 p-3 text-xs dark:border-orange-400/40 dark:bg-orange-950/30">
        <p className="flex items-center gap-1.5 font-bold text-[#9A3412] dark:text-orange-200">
          <PlaneTakeoff className="h-4 w-4 shrink-0" aria-hidden="true" />
          Admin Confirmation · Bulk Dispatch
        </p>
        <p className="mt-1 text-slate-800 dark:text-slate-100">
          Trip <span className="font-mono font-bold">{card.tripCode}</span> will be marked{' '}
          <strong>Departed</strong>. <strong>{card.receivedCount}</strong> received package
          {card.receivedCount === 1 ? '' : 's'} will move to <strong>In Transit</strong>.
        </p>
        {card.bookedCount > 0 && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {card.bookedCount} unreceived (Booked) package{card.bookedCount === 1 ? '' : 's'} stay untouched.
          </p>
        )}
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel="Confirm Bulk Dispatch"
          doneLabel="Trip dispatched!"
          accent="orange"
          onConfirm={() => onConfirmBulkDispatch(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_bulk_arrive_confirm') {
    return (
      <div className="mt-2.5 rounded-xl border-2 border-teal-500/40 bg-teal-50/70 p-3 text-xs dark:border-teal-400/35 dark:bg-teal-950/30">
        <p className="flex items-center gap-1.5 font-bold text-teal-900 dark:text-teal-200">
          <PlaneLanding className="h-4 w-4 shrink-0" aria-hidden="true" />
          Admin Confirmation · Mark Trip Arrived
        </p>
        <p className="mt-1 text-slate-800 dark:text-slate-100">
          Trip <span className="font-mono font-bold">{card.tripCode}</span> will be marked{' '}
          <strong>Arrived</strong>. <strong>{card.inTransitCount}</strong> in-transit package
          {card.inTransitCount === 1 ? '' : 's'} will move to <strong>Ready for Pickup</strong>.
        </p>
        {card.otherCount > 0 && (
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            {card.otherCount} booked/received package{card.otherCount === 1 ? '' : 's'} will remain unchanged.
          </p>
        )}
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel="Confirm Trip Arrived"
          doneLabel="Trip marked arrived & packages ready."
          onConfirm={() => onConfirmBulkArrive(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_fx_update_confirm') {
    return (
      <div className="mt-2.5 rounded-xl border-2 border-[#0A7EA4]/35 bg-sky-50/60 p-3 text-xs dark:border-sky-400/35 dark:bg-sky-950/30">
        <p className="flex items-center gap-1.5 font-bold text-[#0B3C5D] dark:text-sky-200">
          <RefreshCw className="h-4 w-4 shrink-0 text-[#0A7EA4]" aria-hidden="true" />
          Admin Confirmation · Exchange Rate Update
        </p>
        <div className="mt-2 space-y-1.5">
          {card.updates.map((u) => {
            const pct =
              u.currentRate > 0 ? ((u.newRate - u.currentRate) / u.currentRate) * 100 : 0;
            const sign = pct > 0 ? '+' : '';
            return (
              <div
                key={u.currency}
                className="flex items-center justify-between gap-2 rounded-lg bg-white px-2.5 py-1.5 font-mono tabular-nums dark:bg-[#0D2134]"
              >
                <span className="font-extrabold text-[#0B3C5D] dark:text-white">
                  1 {u.currency}
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="text-slate-400 line-through">
                    {u.currentRate.toLocaleString('en-US')}
                  </span>
                  <span className="text-slate-400">→</span>
                  <span className="font-extrabold text-[#0B3C5D] dark:text-sky-200">
                    {u.newRate.toLocaleString('en-US')} MMK
                  </span>
                  {Math.abs(pct) >= 0.01 && (
                    <span
                      className={`rounded px-1 text-[10px] font-bold ${
                        pct > 0
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {sign}
                      {pct.toFixed(1)}%
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel={
            card.updates.length > 1 ? `Update ${card.updates.length} Rates` : 'Apply Exchange Rate'
          }
          doneLabel="Exchange rates synced across all hubs."
          onConfirm={() => onConfirmFxUpdate(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_payment_confirm') {
    const balanceAfter = card.isRefund
      ? card.currentBalanceDue + card.amount
      : Math.max(0, card.currentBalanceDue - card.amount);
    return (
      <div className="mt-2.5 rounded-xl border-2 border-emerald-500/35 bg-emerald-50/60 p-3 text-xs dark:border-emerald-400/35 dark:bg-emerald-950/25">
        <p className="flex items-center gap-1.5 font-bold text-emerald-900 dark:text-emerald-200">
          <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
          Admin Confirmation · {card.isRefund ? 'Record Refund' : 'Record Payment'}
        </p>
        <div className="mt-2 space-y-1 rounded-lg bg-white p-2.5 text-[11px] dark:bg-[#0D2134]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Invoice / Tracking</span>
            <span className="font-mono font-bold text-[#0B3C5D] dark:text-sky-200">
              {card.invoiceNumber} · {card.trackingCode}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Customer</span>
            <span className="font-semibold text-slate-800 dark:text-slate-100">{card.customerName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Method</span>
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {PAYMENT_METHOD_LABELS[card.method] ?? card.method}
              {card.referenceNumber ? ` (Ref: ${card.referenceNumber})` : ''}
            </span>
          </div>
          <div className="flex justify-between gap-2 border-t border-slate-100 pt-1 dark:border-sky-300/10">
            <span className="font-bold text-slate-700 dark:text-slate-200">Amount</span>
            <span className="font-mono text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
              {card.isRefund ? '-' : '+'}
              {formatMoney(card.amount, card.currency)}
            </span>
          </div>
          <div className="flex justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
            <span>Balance Due: {formatMoney(card.currentBalanceDue, card.currency)}</span>
            <span>After: {formatMoney(balanceAfter, card.currency)}</span>
          </div>
        </div>
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel={card.isRefund ? 'Confirm Refund' : 'Confirm Payment'}
          doneLabel="Payment recorded & receipt issued."
          onConfirm={() => onConfirmPayment(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_expense_confirm') {
    return (
      <div className="mt-2.5 rounded-xl border-2 border-rose-400/35 bg-rose-50/55 p-3 text-xs dark:border-rose-400/35 dark:bg-rose-950/25">
        <p className="flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-200">
          <Receipt className="h-4 w-4 shrink-0" aria-hidden="true" />
          Admin Confirmation · Log Expense
        </p>
        <div className="mt-2 space-y-1 rounded-lg bg-white p-2.5 text-[11px] dark:bg-[#0D2134]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Category</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">
              {EXPENSE_CATEGORY_LABELS[card.category] ?? card.category}
            </span>
          </div>
          <p className="font-medium text-slate-700 dark:text-slate-200">{card.description}</p>
          <div className="flex justify-between gap-2 border-t border-slate-100 pt-1 dark:border-sky-300/10">
            <span className="text-slate-500 dark:text-slate-400">
              {card.tripCode ? `Trip: ${card.tripCode}` : 'General Overhead'}
              {card.vendor ? ` · ${card.vendor}` : ''}
            </span>
            <span className="font-mono text-sm font-extrabold text-rose-700 tabular-nums dark:text-rose-300">
              {formatMoney(card.amount, card.currency)}
            </span>
          </div>
          {card.shiftId && (
            <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              Deducted from open cash shift (petty cash)
            </p>
          )}
        </div>
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel="Confirm Expense"
          doneLabel="Expense logged."
          onConfirm={() => onConfirmExpense(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_shift_confirm') {
    const variance =
      card.action === 'close' &&
      card.actualClosingCash !== undefined &&
      card.expectedClosingCash !== undefined
        ? card.actualClosingCash - card.expectedClosingCash
        : 0;
    return (
      <div className="mt-2.5 rounded-xl border-2 border-indigo-400/35 bg-indigo-50/55 p-3 text-xs dark:border-indigo-400/35 dark:bg-indigo-950/25">
        <p className="flex items-center gap-1.5 font-bold text-indigo-950 dark:text-indigo-200">
          <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
          Admin Confirmation · {card.action === 'open' ? 'Open Cash Shift' : 'Close Cash Shift'}
        </p>
        <div className="mt-2 space-y-1 rounded-lg bg-white p-2.5 text-[11px] dark:bg-[#0D2134]">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Register</span>
            <span className="font-bold text-slate-800 dark:text-slate-100">
              {card.registerName} ({card.currency})
            </span>
          </div>
          {card.action === 'open' ? (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">Opening Float</span>
              <span className="font-mono font-extrabold text-indigo-700 tabular-nums dark:text-indigo-300">
                {formatMoney(card.openingFloat ?? 0, card.currency)}
              </span>
            </div>
          ) : (
            <>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Expected Closing</span>
                <span className="font-mono font-bold tabular-nums">
                  {formatMoney(card.expectedClosingCash ?? 0, card.currency)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Actual Counted</span>
                <span className="font-mono font-extrabold tabular-nums">
                  {formatMoney(card.actualClosingCash ?? 0, card.currency)}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-t border-slate-100 pt-1 dark:border-sky-300/10">
                <span className="font-semibold">Variance</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    variance === 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {variance > 0 ? '+' : ''}
                  {formatMoney(variance, card.currency)}
                </span>
              </div>
            </>
          )}
        </div>
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel={card.action === 'open' ? 'Open Shift Now' : 'Close Shift Now'}
          doneLabel={card.action === 'open' ? 'Cash shift opened.' : 'Cash shift closed.'}
          onConfirm={() => onConfirmShift(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_trip_confirm') {
    return (
      <div className="mt-2.5 rounded-xl border-2 border-[#1B365D]/30 bg-slate-50 p-3 text-xs dark:border-sky-400/35 dark:bg-[#112A42]">
        <p className="flex items-center gap-1.5 font-bold text-[#1B365D] dark:text-sky-200">
          <CalendarClock className="h-4 w-4 shrink-0 text-[#0A7EA4]" aria-hidden="true" />
          Admin Confirmation · {card.mode === 'create' ? 'Create Trip' : 'Update Trip'}
        </p>
        <div className="mt-2 space-y-1 rounded-lg bg-white p-2.5 text-[11px] dark:bg-[#0D2134]">
          <div className="flex justify-between gap-2">
            <span className="font-mono font-extrabold text-[#0B3C5D] dark:text-white">
              {card.tripCode}
            </span>
            <span className="font-semibold capitalize text-slate-500 dark:text-slate-400">
              {card.tripStatus}
            </span>
          </div>
          <p className="text-slate-700 dark:text-slate-200">
            {card.originCity} → {card.destinationCity} · {card.estimatedDurationDays}
          </p>
          <p className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
            Cutoff: {formatShortDate(card.cutoffDate)} · Dep: {formatShortDate(card.departureDate)}
          </p>
          {card.rateCard.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1 pt-1">
              {card.rateCard.slice(0, 4).map((r) => (
                <span
                  key={r.id}
                  className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-[#112A42] dark:text-slate-200"
                >
                  {r.itemType}: {r.rate}/{r.unit}
                </span>
              ))}
            </div>
          )}
        </div>
        <ConfirmFooter
          status={card.status}
          busy={busy}
          confirmLabel={card.mode === 'create' ? 'Create Trip' : 'Save Trip Changes'}
          doneLabel={card.mode === 'create' ? 'Trip created.' : 'Trip updated.'}
          onConfirm={() => onConfirmTrip(card)}
          onCancel={() => onCancel(card.id)}
        />
      </div>
    );
  }

  if (card.type === 'admin_message_draft') {
    return (
      <div className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-sky-300/15 dark:bg-[#0D2134]">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 font-bold text-[#1B365D] dark:text-sky-200">
            <MessageSquareText className="h-3.5 w-3.5 text-[#0A7EA4]" aria-hidden="true" />
            {card.title}
          </p>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-[#112A42] dark:text-slate-300">
            {card.channel}
          </span>
        </div>
        <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-700 dark:bg-[#112A42] dark:text-slate-200">
          {card.messageText}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[10px] text-slate-400">
            {card.trackingCode || card.recipientName || 'Ready to send'}
          </span>
          <CopyButton text={card.messageText} label="Copy Message" copiedLabel="Copied!" />
        </div>
      </div>
    );
  }

  if (card.type === 'admin_open_proxy') {
    return (
      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-[#F26430]/35 bg-orange-50/60 p-3 text-xs dark:border-orange-400/35 dark:bg-orange-950/25">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-bold text-[#9A3412] dark:text-orange-200">
            <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            New Booking (On Behalf)
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-300">
            {card.tripCode ? `Preselected: ${card.tripCode}` : card.reason || 'Walk-in / phone / Viber booking'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onOpenProxyBooking(card.tripId)}
          className="pressable inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-[#F26430] px-3 text-[11px] font-bold text-white hover:bg-[#DC501F]"
        >
          Open Form
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (card.type === 'admin_navigation') {
    return (
      <div className="mt-2 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] font-bold text-[#1B365D] dark:border-sky-700/40 dark:bg-sky-950/40 dark:text-sky-200">
        <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-[#0A7EA4]" aria-hidden="true" />
        Switched to {SECTION_LABELS[card.section]}
        {card.bookingSearch ? ` · filter "${card.bookingSearch}"` : ''}
      </div>
    );
  }

  return (
    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
      <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
      Action prepared
    </div>
  );
}

function ConfirmFooter({
  status,
  busy,
  confirmLabel,
  doneLabel,
  accent = 'navy',
  onConfirm,
  onCancel,
}: {
  status: 'pending' | 'confirmed' | 'cancelled';
  busy: boolean;
  confirmLabel: string;
  doneLabel: string;
  accent?: 'navy' | 'orange';
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (status !== 'pending') {
    return (
      <p
        className={`mt-2 flex items-center gap-1.5 font-bold ${
          status === 'confirmed'
            ? 'text-emerald-700 dark:text-emerald-300'
            : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        {status === 'confirmed' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        {status === 'confirmed' ? doneLabel : 'Cancelled.'}
      </p>
    );
  }
  return (
    <div className="mt-2.5 flex gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={onConfirm}
        className={`pressable min-h-[36px] flex-1 rounded-lg px-3 font-bold text-white disabled:opacity-60 ${
          accent === 'orange'
            ? 'bg-[#F26430] hover:bg-[#DC501F]'
            : 'bg-[#1B365D] hover:bg-[#0B2239] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]'
        }`}
      >
        {busy ? 'Executing…' : confirmLabel}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onCancel}
        className="pressable min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 font-bold text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
      >
        Cancel
      </button>
    </div>
  );
}
