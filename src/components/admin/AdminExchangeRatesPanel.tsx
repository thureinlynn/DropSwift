import { useEffect, useMemo, useState } from 'react';
import { Check, RefreshCw, RotateCcw, Save } from 'lucide-react';
import { CountryFlag } from '../CountryFlag';
import type { CurrencyCode, RegionCode } from '../../types/domain';
import {
  CURRENCY_META,
  DEFAULT_FX_TO_MMK,
  SUPPORTED_NATIVE_CURRENCIES,
} from '../../utils/currency';

const CURRENCY_TO_REGION: Record<Exclude<CurrencyCode, 'MMK'>, RegionCode> = {
  USD: 'US',
  EUR: 'EU',
  JPY: 'JP',
  KRW: 'KR',
  SGD: 'SG',
  CNY: 'CN',
  THB: 'TH',
};

interface AdminExchangeRatesPanelProps {
  fxRates: Record<Exclude<CurrencyCode, 'MMK'>, number>;
  onSaveRate: (currency: Exclude<CurrencyCode, 'MMK'>, rate: number) => Promise<void>;
  onSaveAllRates: (
    rates: Record<Exclude<CurrencyCode, 'MMK'>, number>,
  ) => Promise<{ ok: boolean; error?: string }>;
  highlighted?: boolean;
  onRatesConfirmed?: () => void;
  onToast?: (msg: string) => void;
}

export function AdminExchangeRatesPanel({
  fxRates,
  onSaveRate,
  onSaveAllRates,
  highlighted = false,
  onRatesConfirmed,
  onToast,
}: AdminExchangeRatesPanelProps) {
  const [drafts, setDrafts] = useState<Record<Exclude<CurrencyCode, 'MMK'>, string>>(() => ({
    USD: String(fxRates.USD ?? DEFAULT_FX_TO_MMK.USD),
    EUR: String(fxRates.EUR ?? DEFAULT_FX_TO_MMK.EUR),
    JPY: String(fxRates.JPY ?? DEFAULT_FX_TO_MMK.JPY),
    KRW: String(fxRates.KRW ?? DEFAULT_FX_TO_MMK.KRW),
    SGD: String(fxRates.SGD ?? DEFAULT_FX_TO_MMK.SGD),
    CNY: String(fxRates.CNY ?? DEFAULT_FX_TO_MMK.CNY),
    THB: String(fxRates.THB ?? DEFAULT_FX_TO_MMK.THB),
  }));
  const [savingCode, setSavingCode] = useState<Exclude<CurrencyCode, 'MMK'> | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [savedCode, setSavedCode] = useState<Exclude<CurrencyCode, 'MMK'> | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sync external updates (e.g. from Firestore live snapshot)
  useEffect(() => {
    setDrafts({
      USD: String(fxRates.USD ?? DEFAULT_FX_TO_MMK.USD),
      EUR: String(fxRates.EUR ?? DEFAULT_FX_TO_MMK.EUR),
      JPY: String(fxRates.JPY ?? DEFAULT_FX_TO_MMK.JPY),
      KRW: String(fxRates.KRW ?? DEFAULT_FX_TO_MMK.KRW),
      SGD: String(fxRates.SGD ?? DEFAULT_FX_TO_MMK.SGD),
      CNY: String(fxRates.CNY ?? DEFAULT_FX_TO_MMK.CNY),
      THB: String(fxRates.THB ?? DEFAULT_FX_TO_MMK.THB),
    });
  }, [fxRates]);

  const dirtyCodes = useMemo(() => {
    return SUPPORTED_NATIVE_CURRENCIES.filter((code) => {
      const parsed = Number(drafts[code]);
      return Number.isFinite(parsed) && parsed > 0 && parsed !== fxRates[code];
    });
  }, [drafts, fxRates]);

  const handleSaveOne = async (code: Exclude<CurrencyCode, 'MMK'>) => {
    setError(null);
    const val = Number(drafts[code]);
    if (!Number.isFinite(val) || val <= 0 || val > 1000000) {
      setError(`Enter a valid positive MMK rate for ${code}.`);
      return;
    }
    setSavingCode(code);
    try {
      await onSaveRate(code, val);
      setSavedCode(code);
      window.setTimeout(() => setSavedCode((c) => (c === code ? null : c)), 2000);
      onToast?.(`Updated ${code} rate to 1 ${code} = ${val.toLocaleString('en-US')} MMK.`);
      onRatesConfirmed?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not save ${code} rate.`);
    } finally {
      setSavingCode(null);
    }
  };

  const handleSaveAll = async () => {
    setError(null);
    const parsedMap = {} as Record<Exclude<CurrencyCode, 'MMK'>, number>;
    for (const code of SUPPORTED_NATIVE_CURRENCIES) {
      const val = Number(drafts[code]);
      if (!Number.isFinite(val) || val <= 0 || val > 1000000) {
        setError(`Enter a valid positive MMK rate for ${code}.`);
        return;
      }
      parsedMap[code] = val;
    }
    setSavingAll(true);
    try {
      const res = await onSaveAllRates(parsedMap);
      if (!res.ok) {
        setError(res.error || 'Could not save exchange rates.');
        return;
      }
      onToast?.('All currency exchange rates updated and synced across hubs.');
      onRatesConfirmed?.();
    } finally {
      setSavingAll(false);
    }
  };

  const handleResetDefaults = () => {
    setError(null);
    setDrafts({
      USD: String(DEFAULT_FX_TO_MMK.USD),
      EUR: String(DEFAULT_FX_TO_MMK.EUR),
      JPY: String(DEFAULT_FX_TO_MMK.JPY),
      KRW: String(DEFAULT_FX_TO_MMK.KRW),
      SGD: String(DEFAULT_FX_TO_MMK.SGD),
      CNY: String(DEFAULT_FX_TO_MMK.CNY),
      THB: String(DEFAULT_FX_TO_MMK.THB),
    });
  };

  return (
    <section
      id="admin-exchange-rates"
      aria-label="Currency Exchange Rates"
      className={`rounded-2xl border bg-white transition-all dark:bg-[#0D2134] ${
        highlighted
          ? 'border-[#F26430] ring-2 ring-[#F26430]/35 dark:border-[#FF8C3B]'
          : 'border-slate-200 dark:border-sky-300/15'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-sky-300/10 lg:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 shrink-0 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
            <h2 className="text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
              Exchange Currency Rates (to MMK)
            </h2>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Update live rates for each hub currency. Changes sync immediately to trip quotes and new bookings.
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="pressable inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-300 dark:hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Defaults
          </button>
          <button
            type="button"
            disabled={savingAll || savingCode !== null}
            onClick={handleSaveAll}
            className="pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3.5 text-xs font-bold text-white shadow-xs hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {savingAll
              ? 'Saving…'
              : dirtyCodes.length > 0
                ? `Save All (${dirtyCodes.length})`
                : 'Save All Rates'}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mx-4 mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200 lg:mx-5"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:p-5">
        {SUPPORTED_NATIVE_CURRENCIES.map((code) => {
          const meta = CURRENCY_META[code];
          const region = CURRENCY_TO_REGION[code];
          const currentLive = fxRates[code] ?? DEFAULT_FX_TO_MMK[code];
          const draftNum = Number(drafts[code]);
          const isDirty = Number.isFinite(draftNum) && draftNum > 0 && draftNum !== currentLive;
          const isSaved = savedCode === code;
          const isSaving = savingCode === code;

          return (
            <div
              key={code}
              className={`rounded-xl border p-3 transition-colors ${
                isDirty
                  ? 'border-[#F26430]/50 bg-orange-50/40 dark:border-[#FF8C3B]/45 dark:bg-orange-950/15'
                  : 'border-slate-200/80 bg-slate-50/60 dark:border-sky-300/12 dark:bg-[#091A2A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <CountryFlag region={region} className="h-3.5 w-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-extrabold text-[#0B3C5D] dark:text-white">
                      {code} <span className="font-sans font-medium text-slate-500 dark:text-slate-400">({meta.symbol})</span>
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {meta.label}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                  Live: {currentLive.toLocaleString('en-US')}
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-1.5">
                <div className="relative min-w-0 flex-1">
                  <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono text-[10px] font-bold text-slate-400">
                    1 =
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.01"
                    aria-label={`${code} to MMK exchange rate`}
                    value={drafts[code]}
                    onChange={(e) => {
                      setError(null);
                      setDrafts((prev) => ({ ...prev, [code]: e.target.value }));
                    }}
                    className="min-h-[38px] w-full rounded-lg border border-slate-300 bg-white pr-11 pl-9 font-mono text-xs font-bold text-slate-900 tabular-nums focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100 dark:focus:border-[#38BDF8]"
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-mono text-[10px] font-bold text-slate-400">
                    MMK
                  </span>
                </div>

                <button
                  type="button"
                  disabled={!isDirty || isSaving || savingAll}
                  onClick={() => void handleSaveOne(code)}
                  aria-label={`Save ${code} exchange rate`}
                  className={`pressable inline-flex h-[38px] shrink-0 items-center justify-center rounded-lg px-2.5 text-xs font-bold transition-colors ${
                    isSaved
                      ? 'bg-emerald-600 text-white'
                      : isDirty
                        ? 'bg-[#F26430] text-white hover:bg-[#DC501F]'
                        : 'border border-slate-200 bg-slate-100 text-slate-400 dark:border-sky-300/10 dark:bg-slate-800/50 dark:text-slate-500'
                  } disabled:cursor-not-allowed`}
                >
                  {isSaved ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : isSaving ? (
                    '…'
                  ) : (
                    'Set'
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
