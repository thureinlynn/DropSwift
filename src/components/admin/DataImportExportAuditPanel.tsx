import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Search,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  AuditLogEntry,
  InvoiceStatus,
  PaymentMethod,
} from '../../types/domain';
import { formatDateTime } from '../../utils/cargoLogic';
import {
  type CsvExportPreset,
  EXPENSE_CATEGORY_LABELS,
  EXPENSES_TEMPLATE_CSV,
  generateAccountingExportCsv,
  OFFLINE_BOOKINGS_TEMPLATE_CSV,
  PAYMENT_METHOD_LABELS,
  validateBookingCsvImport,
  validateExpenseCsvImport,
} from '../../utils/posAccounting';

interface DataImportExportAuditPanelProps {
  onToast: (msg: string) => void;
}

const EXPORT_PRESETS: {
  id: CsvExportPreset;
  title: string;
  description: string;
}[] = [
  {
    id: 'sales_invoices',
    title: 'Sales / Invoices Ledger',
    description: 'Itemized totals, discount, tax, paid balance & invoice status',
  },
  {
    id: 'payment_receipts',
    title: 'Payment Receipts Log',
    description: 'All cash, transfer, card, wallet receipts & refunds with Ref #',
  },
  {
    id: 'expenses_report',
    title: 'Expenses Report',
    description: 'Linehaul, customs, packaging, fuel & rent costs by trip',
  },
  {
    id: 'ar_aging',
    title: 'Customer Balances (A/R Aging)',
    description: 'Unpaid & partially paid invoices with outstanding dues',
  },
  {
    id: 'trip_pnl',
    title: 'Trip P&L Summary',
    description: 'Revenue, collections, receivables, expenses & net profit per trip',
  },
  {
    id: 'package_manifest',
    title: 'Package Manifest',
    description: 'All bookings with tracking ID, phone, weight & stage',
  },
];

function triggerCsvDownload(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function DataImportExportAuditPanel({
  onToast,
}: DataImportExportAuditPanelProps) {
  const {
    state,
    invoices,
    payments,
    expenses,
    auditLogs,
    bulkImportBookings,
    bulkImportExpenses,
  } = useApp();

  // Export Filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [tripFilter, setTripFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');

  // Bulk CSV Import
  const [importMode, setImportMode] = useState<'bookings' | 'expenses'>('bookings');
  const [csvInput, setCsvInput] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResultMsg, setImportResultMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Audit Log filters
  const [auditEntityFilter, setAuditEntityFilter] = useState<
    'all' | AuditLogEntry['entityType']
  >('all');
  const [auditSearch, setAuditSearch] = useState('');

  const handleExportPreset = (preset: CsvExportPreset) => {
    const csv = generateAccountingExportCsv({
      preset,
      invoices,
      payments,
      expenses,
      bookings: state.bookings,
      trips: state.trips,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      tripId: tripFilter,
      paymentStatus: statusFilter,
      paymentMethod: methodFilter,
    });
    const dateStamp = new Date().toISOString().slice(0, 10);
    triggerCsvDownload(`dropswift-${preset}-${dateStamp}.csv`, csv);
    onToast(`Exported ${preset.replace(/_/g, ' ')} CSV.`);
  };

  const handleDownloadTemplate = () => {
    const template =
      importMode === 'bookings' ? OFFLINE_BOOKINGS_TEMPLATE_CSV : EXPENSES_TEMPLATE_CSV;
    triggerCsvDownload(`dropswift-${importMode}-template.csv`, template);
    onToast(`Downloaded ${importMode} CSV template.`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportResultMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvInput(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
  };

  const bookingPreviewRows = useMemo(() => {
    if (importMode !== 'bookings' || !csvInput.trim()) return [];
    return validateBookingCsvImport(
      csvInput,
      state.trips,
      state.bookings.map((b) => b.trackingCode),
    );
  }, [csvInput, importMode, state.bookings, state.trips]);

  const expensePreviewRows = useMemo(() => {
    if (importMode !== 'expenses' || !csvInput.trim()) return [];
    return validateExpenseCsvImport(csvInput, state.trips);
  }, [csvInput, importMode, state.trips]);

  const validCount =
    importMode === 'bookings'
      ? bookingPreviewRows.filter((r) => r.valid).length
      : expensePreviewRows.filter((r) => r.valid).length;
  const invalidCount =
    importMode === 'bookings'
      ? bookingPreviewRows.filter((r) => !r.valid).length
      : expensePreviewRows.filter((r) => !r.valid).length;

  const handleConfirmImport = async () => {
    if (importing || validCount === 0) return;
    setImportError(null);
    setImportResultMsg(null);
    setImporting(true);
    try {
      const res =
        importMode === 'bookings'
          ? await bulkImportBookings(bookingPreviewRows)
          : await bulkImportExpenses(expensePreviewRows);
      if (!res.ok) {
        setImportError(res.error || 'CSV import failed.');
        return;
      }
      const msg = `Imported ${res.importedCount ?? validCount} valid ${importMode} into Firestore.`;
      setImportResultMsg(msg);
      setCsvInput('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      onToast(msg);
    } finally {
      setImporting(false);
    }
  };

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs
      .filter((log) => (auditEntityFilter === 'all' ? true : log.entityType === auditEntityFilter))
      .filter((log) => {
        if (!q) return true;
        return (
          log.entityLabel.toLowerCase().includes(q) ||
          log.actorAdminName.toLowerCase().includes(q) ||
          log.summary.toLowerCase().includes(q) ||
          log.action.toLowerCase().includes(q)
        );
      });
  }, [auditEntityFilter, auditLogs, auditSearch]);

  return (
    <div className="space-y-6">
      {/* 1. Accounting-Ready CSV Export */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B3C5D] dark:text-white">
              <FileSpreadsheet className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
              Accounting-Ready CSV Exports
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Filter by date range, trip, payment status, or method, then download Excel-compatible UTF-8 CSV files.
            </p>
          </div>
          {(dateFrom || dateTo || tripFilter !== 'ALL' || statusFilter !== 'all' || methodFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
                setTripFilter('ALL');
                setStatusFilter('all');
                setMethodFilter('all');
              }}
              className="text-xs font-bold text-[#0A7EA4] hover:underline dark:text-sky-300"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 rounded-xl bg-slate-50 p-3 dark:bg-[#091A2A] sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Date From
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Date To
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Trip
            </label>
            <select
              value={tripFilter}
              onChange={(e) => setTripFilter(e.target.value)}
              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
            >
              <option value="ALL">All Trips</option>
              {state.trips.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.tripCode}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Invoice Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | InvoiceStatus)}
              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
            >
              <option value="all">All Statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial / Deposit</option>
              <option value="paid">Paid</option>
              <option value="refunded">Refunded</option>
              <option value="void">Void</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Payment Method
            </label>
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
              className="mt-1 min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
            >
              <option value="all">All Methods</option>
              {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {EXPORT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleExportPreset(preset.id)}
              className="pressable flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-[#0A7EA4] hover:bg-[#E9F5FA]/40 dark:border-sky-300/15 dark:bg-[#091A2A] dark:hover:border-[#38BDF8] dark:hover:bg-[#10263D]"
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0B3C5D] dark:text-white">
                  {preset.title}
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {preset.description}
                </p>
              </div>
              <Download className="h-4 w-4 shrink-0 text-[#F26430]" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      {/* 2. Bulk Import via CSV */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B3C5D] dark:text-white">
              <Upload className="h-4 w-4 text-[#F26430]" aria-hidden="true" />
              Bulk CSV Import with Validation Preview
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Upload or paste offline bookings or operational expenses. Invalid rows are highlighted before Firestore import.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-sky-300/15 dark:bg-[#091A2A]">
              <button
                type="button"
                onClick={() => {
                  setImportMode('bookings');
                  setCsvInput('');
                  setImportError(null);
                  setImportResultMsg(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  importMode === 'bookings'
                    ? 'bg-[#0B3C5D] text-white dark:bg-[#0A7EA4]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Offline Bookings
              </button>
              <button
                type="button"
                onClick={() => {
                  setImportMode('expenses');
                  setCsvInput('');
                  setImportError(null);
                  setImportResultMsg(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  importMode === 'expenses'
                    ? 'bg-[#0B3C5D] text-white dark:bg-[#0A7EA4]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                Expenses
              </button>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-sky-200"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download CSV Template
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Select CSV File (.csv)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileUpload}
              className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-[#0B3C5D] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white dark:border-sky-300/20 dark:bg-[#091A2A] dark:text-slate-200 dark:file:bg-[#0A7EA4]"
            />
            <label className="block pt-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Or Paste CSV Rows
            </label>
            <textarea
              rows={5}
              value={csvInput}
              onChange={(e) => {
                setCsvInput(e.target.value);
                setImportError(null);
                setImportResultMsg(null);
              }}
              placeholder={
                importMode === 'bookings'
                  ? 'trackingCode,tripCode,customerName,customerPhone,customerEmail,customerAddress,itemType,weightKg,unitRate,source,notes'
                  : 'date,category,description,amount,currency,tripCode,vendor,refNumber'
              }
              className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-[11px] text-slate-800 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            />
          </div>

          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-emerald-800 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300">
                  {validCount} Valid
                </span>
                {invalidCount > 0 && (
                  <span className="rounded-lg bg-rose-100 px-2.5 py-1 text-rose-700 tabular-nums dark:bg-rose-950/60 dark:text-rose-300">
                    {invalidCount} With Errors
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={importing || validCount === 0}
                onClick={handleConfirmImport}
                className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F26430] px-4 text-xs font-bold text-white hover:bg-[#DC501F] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {importing
                  ? 'Importing...'
                  : `Import ${validCount} Valid Row${validCount === 1 ? '' : 's'}`}
              </button>
            </div>

            {importError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
              >
                {importError}
              </p>
            )}
            {importResultMsg && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300"
              >
                {importResultMsg}
              </p>
            )}

            <div className="max-h-64 overflow-auto rounded-xl border border-slate-200 dark:border-sky-300/15">
              {importMode === 'bookings' ? (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
                    <tr>
                      <th className="px-2.5 py-2">Row</th>
                      <th className="px-2.5 py-2">Tracking / Trip</th>
                      <th className="px-2.5 py-2">Customer</th>
                      <th className="px-2.5 py-2 text-right">Kg / Rate</th>
                      <th className="px-2.5 py-2">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-sky-300/10">
                    {bookingPreviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                          Upload or paste a bookings CSV to inspect row-level validation.
                        </td>
                      </tr>
                    ) : (
                      bookingPreviewRows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={row.valid ? '' : 'bg-rose-50/70 dark:bg-rose-950/20'}
                        >
                          <td className="px-2.5 py-2 font-mono">{row.rowNumber}</td>
                          <td className="px-2.5 py-2">
                            <p className="font-mono font-bold text-slate-900 dark:text-white">
                              {row.trackingCode || '-'}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500">{row.tripCode}</p>
                          </td>
                          <td className="px-2.5 py-2">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">
                              {row.customerName || '-'}
                            </p>
                            <p className="font-mono text-[10px] text-slate-500">
                              {row.customerPhone || '-'}
                            </p>
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono">
                            {row.weightKg} kg × {row.unitRate}
                          </td>
                          <td className="px-2.5 py-2">
                            {row.valid ? (
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Ready
                              </span>
                            ) : (
                              <span className="inline-flex items-start gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                {row.errors.join(' · ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
                    <tr>
                      <th className="px-2.5 py-2">Row</th>
                      <th className="px-2.5 py-2">Date / Category</th>
                      <th className="px-2.5 py-2">Description</th>
                      <th className="px-2.5 py-2 text-right">Amount</th>
                      <th className="px-2.5 py-2">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-sky-300/10">
                    {expensePreviewRows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                          Upload or paste an expenses CSV to inspect row-level validation.
                        </td>
                      </tr>
                    ) : (
                      expensePreviewRows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={row.valid ? '' : 'bg-rose-50/70 dark:bg-rose-950/20'}
                        >
                          <td className="px-2.5 py-2 font-mono">{row.rowNumber}</td>
                          <td className="px-2.5 py-2">
                            <p className="font-mono font-bold text-slate-900 dark:text-white">
                              {row.incurredAt || '-'}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {EXPENSE_CATEGORY_LABELS[row.category]}
                            </p>
                          </td>
                          <td className="px-2.5 py-2">
                            <p className="font-medium text-slate-800 dark:text-slate-200">
                              {row.description || '-'}
                            </p>
                            {row.tripCode && (
                              <p className="font-mono text-[10px] text-slate-500">{row.tripCode}</p>
                            )}
                          </td>
                          <td className="px-2.5 py-2 text-right font-mono font-bold">
                            {row.amount} {row.currency}
                          </td>
                          <td className="px-2.5 py-2">
                            {row.valid ? (
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Ready
                              </span>
                            ) : (
                              <span className="inline-flex items-start gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                {row.errors.join(' · ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Immutable Financial & Ops Audit Trail */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#0B3C5D] dark:text-white">
              <History className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
              Immutable Audit Log ({filteredAuditLogs.length})
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Append-only ledger of proxy bookings, invoice edits, discounts, payments, refunds, voids, shifts, and imports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search admin, tracking, summary..."
                className="min-h-[34px] rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
              />
            </div>
            <select
              aria-label="Filter audit logs by entity type"
              value={auditEntityFilter}
              onChange={(e) =>
                setAuditEntityFilter(e.target.value as 'all' | AuditLogEntry['entityType'])
              }
              className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            >
              <option value="all">All Events</option>
              <option value="booking">Bookings</option>
              <option value="invoice">Invoices</option>
              <option value="payment">Payments / Refunds</option>
              <option value="expense">Expenses</option>
              <option value="shift">Cash Shifts</option>
              <option value="import">CSV Imports</option>
            </select>
          </div>
        </div>

        <div className="max-h-80 overflow-auto rounded-xl border border-slate-200 dark:border-sky-300/15">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
              <tr>
                <th className="px-3 py-2">Timestamp</th>
                <th className="px-3 py-2">Admin Actor</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Reference</th>
                <th className="px-3 py-2">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-sky-300/10">
              {filteredAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No matching audit records yet.
                  </td>
                </tr>
              ) : (
                filteredAuditLogs.slice(0, 120).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">
                      {log.actorAdminName}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0B3C5D] dark:bg-sky-950/60 dark:text-sky-200">
                        {log.action.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] font-bold text-[#0A7EA4] dark:text-sky-300">
                      {log.entityLabel}
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                      {log.summary}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
