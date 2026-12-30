import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import firestoreRulesText from '../../../firestore.rules?raw';
import { useApp } from '../../context/AppContext';
import { firebaseProjectId } from '../../lib/firebase';

export function FirestoreRulesSyncBanner() {
  const {
    financeError,
    financePermissionDenied,
    financeDeniedCollections,
    retryFinanceSubscription,
    emailVerified,
    currentUser,
  } = useApp();

  const [copiedRules, setCopiedRules] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);
  const [showRules, setShowRules] = useState(false);

  if (!financeError) return null;

  const cliCommand = 'firebase deploy --only firestore:rules';

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(firestoreRulesText);
      setCopiedRules(true);
      window.setTimeout(() => setCopiedRules(false), 2400);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      window.setTimeout(() => setCopiedCli(false), 2400);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!financePermissionDenied) {
    return (
      <div
        role="alert"
        className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200 lg:mx-6"
      >
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>{financeError}</span>
        </div>
        <button
          type="button"
          onClick={retryFinanceSubscription}
          className="pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-amber-900 px-3 text-xs font-bold text-white hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Retry
        </button>
      </div>
    );
  }

  return (
    <section
      role="alert"
      aria-label="Firestore rules update required"
      className="mx-4 mt-4 rounded-2xl border border-amber-300/80 bg-amber-50/95 p-4 text-slate-900 shadow-xs dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-slate-100 lg:mx-6"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-extrabold text-amber-950 dark:text-amber-200">
              Publish Updated Firestore Rules to <span className="font-mono">{firebaseProjectId}</span>
            </h2>
            <p className="text-xs leading-relaxed text-amber-900/90 dark:text-amber-100/85">
              Firestore blocked access to{' '}
              <span className="font-mono font-semibold">
                {financeDeniedCollections.length > 0
                  ? financeDeniedCollections.join(', ')
                  : 'bookings, pointTransactions, promoCodes, invoices, payments, expenses, shifts, auditLogs'}
              </span>{' '}
              because your Firebase project is still running earlier security rules.
              Paste the updated <span className="font-mono font-semibold">firestore.rules</span> into{' '}
              <strong>Firebase Console → Firestore Database → Rules → Publish</strong>, or run the CLI command below.
            </p>
            {!emailVerified && currentUser?.role === 'admin' && (
              <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">
                Also ensure this account ({currentUser.email}) has email verification completed or a document at{' '}
                <span className="font-mono">admins/{currentUser.id}</span>.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyRules}
            className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3.5 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            {copiedRules ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                Copied firestore.rules
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy firestore.rules
              </>
            )}
          </button>

          <button
            type="button"
            onClick={retryFinanceSubscription}
            className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-amber-400/70 bg-white px-3 text-xs font-bold text-amber-950 hover:bg-amber-100/60 dark:border-amber-400/35 dark:bg-[#0D2134] dark:text-amber-200 dark:hover:bg-amber-950/60"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Connection
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-amber-300/60 pt-2.5 text-xs dark:border-amber-500/25">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-amber-900 dark:text-amber-200">CLI:</span>
          <code className="rounded-lg bg-amber-950/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-950 dark:bg-black/35 dark:text-amber-100">
            {cliCommand}
          </code>
          <button
            type="button"
            onClick={handleCopyCli}
            className="pressable inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-white/10"
          >
            {copiedCli ? <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
            {copiedCli ? 'Copied' : 'Copy CLI'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowRules((prev) => !prev)}
          className="pressable inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-[#0B3C5D] hover:bg-amber-200/60 dark:text-sky-300 dark:hover:bg-white/10"
        >
          {showRules ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              Hide rules
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              View firestore.rules
            </>
          )}
        </button>
      </div>

      {showRules && (
        <pre className="mt-2.5 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-100 dark:border-sky-300/20">
          {firestoreRulesText}
        </pre>
      )}
    </section>
  );
}
