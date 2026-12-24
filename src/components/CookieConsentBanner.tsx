import React from 'react';
import { Cookie } from 'lucide-react';
import { useI18n } from '../i18n/translations';

export const COOKIE_CONSENT_KEY = 'dropswift_cookie_consent_v1';
export type CookieConsentChoice = 'accepted' | 'essential';

export function getStoredCookieConsent(): CookieConsentChoice | null {
  try {
    const val = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    return val === 'accepted' || val === 'essential' ? val : null;
  } catch {
    return null;
  }
}

export function saveCookieConsent(choice: CookieConsentChoice): void {
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, choice);
  } catch {
    // ignore storage errors in restricted environments
  }
}

interface CookieConsentBannerProps {
  visible: boolean;
  onChoice: (choice: CookieConsentChoice) => void;
}

export function CookieConsentBanner({ visible, onChoice }: CookieConsentBannerProps) {
  const { t } = useI18n();

  if (!visible) return null;

  return (
    <aside
      role="region"
      aria-label={t('cookieTitle')}
      className="animate-card-in fixed inset-x-3 bottom-[calc(154px+env(safe-area-inset-bottom))] z-40 rounded-2xl border border-[#0B3C5D]/15 bg-white/95 p-4 shadow-[0_12px_32px_rgba(11,60,93,0.18)] backdrop-blur-md dark:border-sky-300/20 dark:bg-[#0D2134]/95 dark:shadow-[0_14px_34px_rgba(0,0,0,0.5)] md:inset-x-auto md:bottom-6 md:left-6 md:max-w-[400px]"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EB] text-[#F26430] dark:bg-orange-950/50 dark:text-[#FF8C3B]">
          <Cookie className="h-4.5 w-4.5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-[#0B3C5D] dark:text-white">
            {t('cookieTitle')}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {t('cookieBody')}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onChoice('accepted')}
              className="pressable min-h-[40px] flex-1 rounded-xl bg-[#0B3C5D] px-4 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086A8B]"
            >
              {t('cookieAccept')}
            </button>
            <button
              type="button"
              onClick={() => onChoice('essential')}
              className="pressable min-h-[40px] rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-200 dark:hover:bg-[#122C44]"
            >
              {t('cookieEssentialOnly')}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
