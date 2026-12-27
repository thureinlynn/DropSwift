import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileJson,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useI18n } from '../../i18n/translations';
import { ModalPortal } from '../ModalPortal';
import {
  buildBackupPayload,
  formatBackupFilename,
  getDemoDataBreakdown,
  parseAndValidateBackupJson,
  type BackupImportValidationResult,
} from '../../utils/backupData';

interface AdminDataBackupModalProps {
  onClose: () => void;
  onToast?: (msg: string) => void;
}

export function AdminDataBackupModal({ onClose, onToast }: AdminDataBackupModalProps) {
  const {
    currentUser,
    state,
    invoices,
    payments,
    expenses,
    shifts,
    importJsonBackup,
    clearDemoData,
  } = useApp();
  const { t } = useI18n();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [validation, setValidation] = useState<BackupImportValidationResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [clearingDemo, setClearingDemo] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const demoBreakdown = useMemo(
    () =>
      getDemoDataBreakdown({
        facilities: state.facilities,
        trips: state.trips,
        bookings: state.bookings,
        expenses,
      }),
    [expenses, state.bookings, state.facilities, state.trips],
  );

  const handleExportJson = () => {
    setFeedback(null);
    const payload = buildBackupPayload({
      exportedBy: currentUser?.email || currentUser?.name || 'admin',
      facilities: state.facilities,
      trips: state.trips,
      bookings: state.bookings,
      expenses,
      settings: state.settings,
      invoices,
      payments,
      shifts,
    });
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const filename = formatBackupFilename();
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    const msg = `Exported JSON backup (${payload.counts.facilities} hubs, ${payload.counts.trips} trips, ${payload.counts.bookings} bookings).`;
    setFeedback({ tone: 'ok', text: msg });
    onToast?.(msg);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFeedback(null);
    if (!file) {
      setSelectedFileName('');
      setValidation(null);
      return;
    }
    setSelectedFileName(file.name);
    try {
      const text = await file.text();
      setValidation(parseAndValidateBackupJson(text));
    } catch {
      setValidation({ ok: false, error: 'Could not read selected file.' });
    }
  };

  const handleImportJson = async () => {
    if (!validation?.ok || !validation.payload || importing) return;
    setImporting(true);
    setFeedback(null);
    const res = await importJsonBackup(validation.payload);
    setImporting(false);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error || 'Import failed.' });
      return;
    }
    const msg = `Restored ${res.facilitiesCount || 0} hubs, ${res.tripsCount || 0} trips, ${res.bookingsCount || 0} bookings, ${res.expensesCount || 0} expenses.`;
    setFeedback({ tone: 'ok', text: msg });
    setValidation(null);
    setSelectedFileName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    onToast?.(msg);
  };

  const handleConfirmClearDemo = async () => {
    if (clearingDemo) return;
    setClearingDemo(true);
    setFeedback(null);
    const res = await clearDemoData();
    setClearingDemo(false);
    setConfirmClearOpen(false);
    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.error || 'Failed to clear demo data.' });
      return;
    }
    const msg = `Cleared ${res.deletedBookings || 0} demo bookings, ${res.deletedTrips || 0} trips, ${res.deletedFacilities || 0} hubs, ${res.deletedExpenses || 0} expenses.`;
    setFeedback({ tone: 'ok', text: msg });
    onToast?.(msg);
  };

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#072942]/55 p-4 backdrop-blur-[2px] dark:bg-black/70"
        role="dialog"
        aria-modal="true"
        aria-labelledby="data-backup-modal-title"
        onClick={onClose}
      >
        <div
          data-testid="admin-data-backup-modal"
          className="animate-card-in max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-sky-300/15 dark:bg-[#0D2134] sm:p-6"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-sky-300/10">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E9F5FA] text-[#0A7EA4] dark:bg-sky-950/60 dark:text-sky-300">
                <DatabaseBackup className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="data-backup-modal-title"
                  className="font-display text-base font-extrabold text-[#0B3C5D] dark:text-slate-100"
                >
                  {t('dataBackupTitle')}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('dataBackupSub')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close data backup modal"
              className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {feedback && (
            <div
              role="status"
              className={`mt-4 flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-semibold ${
                feedback.tone === 'ok'
                  ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200'
              }`}
            >
              {feedback.tone === 'ok' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="divide-y divide-slate-100 dark:divide-sky-300/10">
            {/* 1. Export JSON */}
            <section className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                    <FileJson className="h-4 w-4 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
                    {t('exportJsonTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t('exportJsonDesc')}
                  </p>
                  <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {state.facilities.length} hubs · {state.trips.length} trips ·{' '}
                    {state.bookings.length} bookings · {expenses.length} expenses
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportJson}
                  data-testid="backup-export-json-btn"
                  className="pressable inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0B3C5D] px-3.5 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                >
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t('exportJsonBtn')}</span>
                </button>
              </div>
            </section>

            {/* 2. Import JSON */}
            <section className="py-4">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                <Upload className="h-4 w-4 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                {t('importJsonTitle')}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('importJsonDesc')}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <label className="pressable inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-[#0B3C5D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#091A2A] dark:text-slate-100 dark:hover:bg-[#122C44]">
                  <FileJson className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
                  <span>{t('selectJsonFileBtn')}</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                {selectedFileName && (
                  <span className="truncate font-mono text-xs text-slate-600 dark:text-slate-300">
                    {selectedFileName}
                  </span>
                )}
              </div>

              {validation && !validation.ok && (
                <p className="mt-2.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:bg-red-950/40 dark:text-red-200">
                  {validation.error}
                </p>
              )}

              {validation?.ok && validation.preview && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F8FBFD] p-3 dark:bg-[#091A2A]">
                  <div className="text-xs text-slate-700 dark:text-slate-200">
                    <p className="font-bold text-[#0B3C5D] dark:text-white">
                      Ready to restore
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {validation.preview.facilitiesCount} hubs ·{' '}
                      {validation.preview.tripsCount} trips ·{' '}
                      {validation.preview.bookingsCount} bookings ·{' '}
                      {validation.preview.expensesCount} expenses
                      {validation.preview.hasFxSettings ? ' · FX rates' : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleImportJson}
                    data-testid="backup-import-json-btn"
                    className="pressable inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white hover:bg-[#DC501F] disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{importing ? t('importingJsonBtn') : t('importJsonBtn')}</span>
                  </button>
                </div>
              )}
            </section>

            {/* 3. Clear Demo Data (with confirmation) */}
            <section className="pt-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold text-red-700 dark:text-red-300">
                    <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('clearDemoTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t('clearDemoDesc')}
                  </p>
                  <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {demoBreakdown.totalClearableCount > 0
                      ? `${demoBreakdown.demoBookingIds.length} demo bookings · ${demoBreakdown.demoTripIds.length} demo trips · ${demoBreakdown.demoFacilityIds.length} demo hubs`
                      : t('noDemoDataFound')}
                  </p>
                  {(demoBreakdown.protectedTripIds.length > 0 ||
                    demoBreakdown.protectedFacilityIds.length > 0) && (
                    <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                      {demoBreakdown.protectedTripIds.length} seeded trips and{' '}
                      {demoBreakdown.protectedFacilityIds.length} hubs are kept safe because real customer orders reference them.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={demoBreakdown.totalClearableCount === 0 || clearingDemo || confirmClearOpen}
                  onClick={() => setConfirmClearOpen(true)}
                  data-testid="backup-clear-demo-trigger"
                  className="pressable inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-red-200 bg-red-50 px-3.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300 dark:hover:bg-red-950/50"
                >
                  <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{clearingDemo ? t('clearingDemoBtn') : t('clearDemoBtn')}</span>
                </button>
              </div>

              {confirmClearOpen && demoBreakdown.totalClearableCount > 0 && (
                <div
                  role="alertdialog"
                  aria-labelledby="confirm-clear-demo-title"
                  data-testid="backup-clear-demo-confirm-panel"
                  className="mt-3 rounded-2xl border border-red-200 bg-red-50/90 p-3.5 dark:border-red-900/50 dark:bg-red-950/35"
                >
                  <p
                    id="confirm-clear-demo-title"
                    className="flex items-center gap-1.5 text-xs font-bold text-red-900 dark:text-red-200"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('confirmClearDemoTitle')}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-red-800 dark:text-red-300">
                    {t('confirmClearDemoBody', {
                      bookings: demoBreakdown.demoBookingIds.length,
                      trips: demoBreakdown.demoTripIds.length,
                      facilities: demoBreakdown.demoFacilityIds.length,
                    })}
                  </p>
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      disabled={clearingDemo}
                      onClick={() => setConfirmClearOpen(false)}
                      className="pressable inline-flex min-h-[36px] items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-200"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={clearingDemo}
                      onClick={handleConfirmClearDemo}
                      data-testid="backup-clear-demo-confirm-btn"
                      className="pressable inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-red-600 px-3.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{clearingDemo ? t('clearingDemoBtn') : t('confirmClearDemoBtn')}</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
