import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  CreditCard,
  FileSpreadsheet,
  Plus,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Invoice } from '../../types/domain';
import { formatMoney } from '../../utils/currency';
import { PosCounterPanel } from './PosCounterPanel';
import { FinanceDashboardPanel } from './FinanceDashboardPanel';
import { ShiftExpensesPanel } from './ShiftExpensesPanel';
import { DataImportExportAuditPanel } from './DataImportExportAuditPanel';
import { ReceiptPrintModal } from './ReceiptPrintModal';

type PosSubTab = 'counter' | 'dashboard' | 'shifts' | 'reports';

interface AdminPosFinanceViewProps {
  onOpenProxyBooking: () => void;
  onToast: (msg: string) => void;
}

export function AdminPosFinanceView({
  onOpenProxyBooking,
  onToast,
}: AdminPosFinanceViewProps) {
  const { state, invoices, payments, facilitiesById, activeShift } = useApp();
  const [subTab, setSubTab] = useState<PosSubTab>('counter');
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [printingInvoice, setPrintingInvoice] = useState<Invoice | null>(null);

  const printContext = useMemo(() => {
    if (!printingInvoice) return null;
    const booking = state.bookings.find((b) => b.id === printingInvoice.bookingId) ?? null;
    const trip = state.trips.find((t) => t.id === printingInvoice.tripId) ?? null;
    const facility = trip ? facilitiesById[trip.facilityId] ?? null : null;
    const latestInvoice =
      invoices.find((inv) => inv.id === printingInvoice.id) ?? printingInvoice;
    return { invoice: latestInvoice, booking, trip, facility };
  }, [facilitiesById, invoices, printingInvoice, state.bookings, state.trips]);

  const subTabs: {
    id: PosSubTab;
    label: string;
    Icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  }[] = [
    { id: 'counter', label: 'POS Counter & Intake', Icon: CreditCard },
    { id: 'dashboard', label: 'Dashboard & A/R', Icon: BarChart3 },
    { id: 'shifts', label: 'Shifts & Expenses', Icon: Wallet },
    { id: 'reports', label: 'CSV Import / Export & Audit', Icon: FileSpreadsheet },
  ];

  return (
    <div className="space-y-5">
      {/* POS & Finance Operational Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-sky-300/15 dark:bg-[#0D2134]">
        <div className="flex flex-wrap items-center gap-2">
          {subTabs.map(({ id, label, Icon }) => {
            const active = subTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#0B3C5D] text-white shadow-xs dark:bg-[#0A7EA4]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-[#0A1A2A] dark:text-slate-200 dark:hover:bg-[#112A42]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('shifts')}
            className={`pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
              activeShift
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            {activeShift
              ? `Shift Open · ${formatMoney(activeShift.cashCollected, activeShift.currency)}`
              : 'Open Cash Shift'}
          </button>

          <button
            type="button"
            onClick={onOpenProxyBooking}
            className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white shadow-xs hover:bg-[#DC501F]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Booking (On Behalf)
          </button>
        </div>
      </div>

      {/* Sub-Panels */}
      {subTab === 'counter' && (
        <PosCounterPanel
          selectedBookingId={selectedBookingId}
          onSelectBookingId={setSelectedBookingId}
          onOpenProxyBooking={onOpenProxyBooking}
          onOpenReceipt={(inv) => setPrintingInvoice(inv)}
          onToast={onToast}
        />
      )}

      {subTab === 'dashboard' && (
        <FinanceDashboardPanel
          onOpenReceipt={(inv) => setPrintingInvoice(inv)}
          onJumpToPosBooking={(bookingId) => {
            setSelectedBookingId(bookingId);
            setSubTab('counter');
          }}
          onToast={onToast}
        />
      )}

      {subTab === 'shifts' && <ShiftExpensesPanel onToast={onToast} />}

      {subTab === 'reports' && <DataImportExportAuditPanel onToast={onToast} />}

      {printContext && (
        <ReceiptPrintModal
          invoice={printContext.invoice}
          booking={printContext.booking}
          trip={printContext.trip}
          facility={printContext.facility}
          payments={payments}
          onClose={() => setPrintingInvoice(null)}
        />
      )}
    </div>
  );
}
