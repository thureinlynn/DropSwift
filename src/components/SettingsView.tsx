import { Check, Coins, Cookie, Download, Globe, HelpCircle, Moon, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import type { AppLanguage, AppTheme } from '../types/domain';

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

  const setLanguage = (nextLang: AppLanguage) => {
    updateSettings({ language: nextLang });
  };

  const setTheme = (nextTheme: AppTheme) => {
    updateSettings({ theme: nextTheme });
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
      </div>
    </div>
  );
}
