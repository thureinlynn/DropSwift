import { useState } from 'react';
import { Check, Coins, Cookie, Download, Globe, HelpCircle, Moon, RefreshCw, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import type { AppLanguage, AppTheme } from '../types/domain';
import { APP_VERSION, checkAppUpdates, clearAppCaches } from '../utils/appVersion';

interface SettingsViewProps {
  onTriggerInstall: () => void;
  isAppInstalled: boolean;
  onOpenIntro?: () => void;
  onManageCookies?: () => void;
}

export function SettingsView({
  onTriggerInstall,
  isAppInstalled,
  onOpenIntro,
  onManageCookies,
}: SettingsViewProps) {
  const { state, updateSettings } = useApp();
  const { t, language } = useI18n();
  const theme: AppTheme = state.settings.theme || 'light';

  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [clearingCaches, setClearingCaches] = useState(false);
  const [versionNotice, setVersionNotice] = useState<{
    tone: 'ok' | 'update' | 'error';
    text: string;
  } | null>(null);

  const setLanguage = (nextLang: AppLanguage) => {
    updateSettings({ language: nextLang });
  };

  const setTheme = (nextTheme: AppTheme) => {
    updateSettings({ theme: nextTheme });
  };

  const handleCheckUpdates = async () => {
    if (checkingUpdates || clearingCaches) return;
    setCheckingUpdates(true);
    setVersionNotice(null);
    try {
      const result = await checkAppUpdates(APP_VERSION);
      if (result.status === 'update-available') {
        const displayVersion = result.remoteVersion || APP_VERSION;
        setVersionNotice({
          tone: 'update',
          text: t('appUpdateAvailableMsg', { version: displayVersion }),
        });
      } else if (result.status === 'up-to-date') {
        setVersionNotice({
          tone: 'ok',
          text: t('appUpToDateMsg', { version: result.remoteVersion || result.currentVersion }),
        });
      } else {
        setVersionNotice({
          tone: 'error',
          text: t('appVersionCheckError'),
        });
      }
    } catch {
      setVersionNotice({
        tone: 'error',
        text: t('appVersionCheckError'),
      });
    } finally {
      setCheckingUpdates(false);
    }
  };

  const handleRefreshAndClearCache = async () => {
    if (clearingCaches) return;
    setClearingCaches(true);
    setVersionNotice(null);
    try {
      const res = await clearAppCaches();
      const totalCleared = res.deletedCacheCount + res.unregisteredSwCount;
      setVersionNotice({
        tone: 'ok',
        text:
          totalCleared > 0
            ? t('cacheClearedMsg', { count: totalCleared })
            : t('cacheClearedFallbackMsg'),
      });
      window.setTimeout(() => {
        window.location.reload();
      }, 450);
    } catch {
      window.location.reload();
    }
  };

  return (
    <div className="animate-view-enter px-4 py-4 md:px-6 md:py-6">
      <div className="mx-auto max-w-3xl space-y-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-[#0B3C5D] dark:text-slate-100">
            {t('settingsTitle')}
          </h1>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('settingsSubtitle')}
          </p>
        </div>

        {/* Language Section */}
        <section className="rounded-[24px] border border-[#0B3C5D]/10 bg-white p-5 shadow-[0_6px_20px_rgba(11,60,93,0.05)] dark:border-sky-300/12 dark:bg-[#0D2134]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E9F5FA] text-[#0A7EA4] dark:bg-sky-950/60 dark:text-sky-300">
              <Globe className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('languageSection')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('languageDesc')}
              </p>

              <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {(
                  [
                    { code: 'en', label: t('languageEn'), sub: 'Default international' },
                    { code: 'my', label: t('languageMy'), sub: 'မြန်မာဘာသာ' },
                  ] as const
                ).map((opt) => {
                  const active = language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => setLanguage(opt.code)}
                      aria-pressed={active}
                      className={`pressable flex min-h-[54px] items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-left ${
                        active
                          ? 'border-[#F26430] bg-[#FFF1EB] text-[#0B3C5D] dark:border-[#FF8C3B] dark:bg-[#F26430]/15 dark:text-white'
                          : 'border-slate-200 bg-[#F8FBFD] text-slate-700 hover:border-[#0A7EA4]/40 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold">{opt.label}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.sub}</p>
                      </div>
                      {active && (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F26430] text-white">
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Appearance / Dark Mode Toggle */}
        <section className="rounded-[24px] border border-[#0B3C5D]/10 bg-white p-5 shadow-[0_6px_20px_rgba(11,60,93,0.05)] dark:border-sky-300/12 dark:bg-[#0D2134]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1EB] text-[#F26430] dark:bg-orange-950/40 dark:text-[#FF8C3B]">
              {theme === 'dark' ? (
                <Moon className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Sun className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('appearanceSection')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('appearanceDesc')}
              </p>

              <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  aria-pressed={theme === 'light'}
                  className={`pressable flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold ${
                    theme === 'light'
                      ? 'border-[#0B3C5D] bg-[#0B3C5D] text-white shadow-xs'
                      : 'border-slate-200 bg-[#F8FBFD] text-slate-700 hover:border-[#0A7EA4]/40 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-300'
                  }`}
                >
                  <Sun className="h-4 w-4" aria-hidden="true" />
                  {t('lightMode')}
                </button>
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  aria-pressed={theme === 'dark'}
                  className={`pressable flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border px-3 text-sm font-bold ${
                    theme === 'dark'
                      ? 'border-[#FF8C3B] bg-[#F26430] text-white shadow-xs'
                      : 'border-slate-200 bg-[#F8FBFD] text-slate-700 hover:border-[#0A7EA4]/40 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-300'
                  }`}
                >
                  <Moon className="h-4 w-4" aria-hidden="true" />
                  {t('darkMode')}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Currency & Rate Display */}
        <section className="rounded-[24px] border border-[#0B3C5D]/10 bg-white p-5 shadow-[0_6px_20px_rgba(11,60,93,0.05)] dark:border-sky-300/12 dark:bg-[#0D2134]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E9F5FA] text-[#0A7EA4] dark:bg-sky-950/60 dark:text-sky-300">
              <Coins className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('currencyDisplaySection')}
              </h2>
              <label className="mt-3 flex min-h-[44px] cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-[#F8FBFD] px-4 py-2.5 dark:border-slate-700 dark:bg-[#091A2A]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {t('showMmkToggle')}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('showMmkDesc')}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={state.settings.showMmkEquivalent}
                  onChange={(e) => updateSettings({ showMmkEquivalent: e.target.checked })}
                  className="h-5 w-5 shrink-0 accent-[#F26430]"
                />
              </label>
            </div>
          </div>
        </section>

        {/* App Installation */}
        <section className="rounded-[24px] border border-[#0B3C5D]/10 bg-white p-5 shadow-[0_6px_20px_rgba(11,60,93,0.05)] dark:border-sky-300/12 dark:bg-[#0D2134]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E9F5FA] text-[#0A7EA4] dark:bg-sky-950/60 dark:text-sky-300">
              <Download className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('appInstallSection')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isAppInstalled ? t('appInstalledLabel') : t('installDesc')}
              </p>
              {!isAppInstalled && (
                <button
                  type="button"
                  onClick={onTriggerInstall}
                  className="pressable mt-3.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#0A7EA4]/25 bg-[#E9F5FA] text-sm font-bold text-[#0B3C5D] hover:bg-[#D5ECF5] dark:border-sky-400/20 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60"
                >
                  <Download className="h-4 w-4 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
                  {t('installAppBtn')}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Intro Guide & Cookie Preferences */}
        {(onOpenIntro || onManageCookies) && (
          <section className="rounded-[24px] border border-[#0B3C5D]/10 bg-white p-5 shadow-[0_6px_20px_rgba(11,60,93,0.05)] dark:border-sky-300/12 dark:bg-[#0D2134]">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#FFF1EB] text-[#F26430] dark:bg-orange-950/40 dark:text-[#FF8C3B]">
                <HelpCircle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-base font-bold text-[#0B3C5D] dark:text-slate-100">
                  {t('introReplaySection')}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('introReplayDesc')}
                </p>
                <div className="mt-3.5 flex flex-wrap gap-2.5">
                  {onOpenIntro && (
                    <button
                      type="button"
                      onClick={onOpenIntro}
                      className="pressable inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#0B3C5D]/15 bg-[#F8FBFD] px-4 text-xs font-bold text-[#0B3C5D] hover:bg-[#E9F5FA] dark:border-slate-700 dark:bg-[#091A2A] dark:text-sky-200 dark:hover:bg-[#122C44]"
                    >
                      <HelpCircle className="h-4 w-4 text-[#0A7EA4]" aria-hidden="true" />
                      {t('introReplayBtn')}
                    </button>
                  )}
                  {onManageCookies && (
                    <button
                      type="button"
                      onClick={onManageCookies}
                      className="pressable inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-200 dark:hover:bg-[#122C44]"
                    >
                      <Cookie className="h-4 w-4 text-[#F26430]" aria-hidden="true" />
                      {t('cookieResetBtn')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* App Version & Clear Caches */}
        <section
          aria-labelledby="app-version-heading"
          className="rounded-[24px] border border-[#0B3C5D]/10 bg-white p-5 shadow-[0_6px_20px_rgba(11,60,93,0.05)] dark:border-sky-300/12 dark:bg-[#0D2134]"
        >
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FEF3C7] text-[#0B3C5D] dark:bg-amber-400/20 dark:text-amber-300">
              <RefreshCw
                className={`h-5 w-5 ${checkingUpdates || clearingCaches ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h2
                  id="app-version-heading"
                  className="font-display text-base font-bold text-[#0B3C5D] dark:text-slate-100"
                >
                  {t('appVersionTitle')}
                </h2>
                <span
                  data-testid="settings-app-version"
                  className="font-mono text-sm font-semibold tabular-nums text-slate-500 dark:text-slate-400"
                >
                  {APP_VERSION}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t('appVersionDesc')}
              </p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={checkingUpdates || clearingCaches}
              onClick={handleCheckUpdates}
              className="pressable inline-flex min-h-[42px] items-center justify-center whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-[#0B3C5D] hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100 dark:hover:bg-[#122C44]"
            >
              {checkingUpdates ? t('checkingUpdatesBtn') : t('checkUpdatesBtn')}
            </button>
            <button
              type="button"
              disabled={clearingCaches}
              onClick={handleRefreshAndClearCache}
              className="pressable inline-flex min-h-[42px] items-center justify-center whitespace-nowrap rounded-xl bg-[#F4F7FA] px-4 text-sm font-semibold text-[#0B3C5D] hover:bg-[#E9F5FA] disabled:opacity-60 dark:bg-[#112A42] dark:text-sky-200 dark:hover:bg-[#173654]"
            >
              {clearingCaches ? t('clearingCacheBtn') : t('refreshCacheBtn')}
            </button>
          </div>

          {versionNotice && (
            <p
              role="status"
              data-testid="settings-version-notice"
              className={`mt-3 rounded-xl px-3.5 py-2 text-xs font-medium ${
                versionNotice.tone === 'update'
                  ? 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                  : versionNotice.tone === 'error'
                    ? 'bg-slate-100 text-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                    : 'bg-[#E9F5FA] text-[#0B3C5D] dark:bg-sky-950/60 dark:text-sky-200'
              }`}
            >
              {versionNotice.text}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
