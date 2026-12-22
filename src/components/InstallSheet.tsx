import { Download, MoreVertical, Share, X } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { BrandLogo } from './BrandLogo';
import { ModalPortal } from './ModalPortal';

interface InstallBannerProps {
  onInstall: () => void;
  onDismiss: () => void;
}

export function InstallAutoBanner({ onInstall, onDismiss }: InstallBannerProps) {
  const { t } = useI18n();

  return (
    <div
      role="region"
      aria-label="Install app prompt"
      className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[#0A7EA4]/20 bg-white px-3.5 py-3 shadow-xs dark:border-sky-300/15 dark:bg-[#0D2134]"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EEF3F8] p-1 dark:bg-[#112A42] dark:ring-1 dark:ring-sky-300/15">
          <BrandLogo alt="DropSwift logo" lightImgClassName="mix-blend-multiply" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold text-[#0B3C5D] dark:text-[#7DD3FC]">
            {t('installBannerTitle')}
          </p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
            {t('installBannerSub')}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onInstall}
          className="pressable min-h-[38px] whitespace-nowrap rounded-xl bg-[#F26430] px-3 text-xs font-semibold text-white hover:bg-[#DC501F]"
        >
          {t('install')}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss install banner"
          className="pressable flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface InstallGuideSheetProps {
  isOpen: boolean;
  isIOS: boolean;
  canPromptNatively: boolean;
  onClose: () => void;
  onNativeInstall: () => void;
}

export function InstallGuideSheet({
  isOpen,
  isIOS,
  canPromptNatively,
  onClose,
  onNativeInstall,
}: InstallGuideSheetProps) {
  const { t } = useI18n();

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-[#072942]/55 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-guide-title"
        onClick={onClose}
      >
        <div
          className="animate-sheet-up max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-safe dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-3xl sm:p-6"
          onClick={(e) => e.stopPropagation()}
        >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-600 sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#E9F5FA] p-1.5 dark:bg-[#112A42] dark:ring-1 dark:ring-sky-300/15">
              <BrandLogo alt="DropSwift logo" lightImgClassName="mix-blend-multiply" />
            </div>
            <div>
              <h2 id="install-guide-title" className="font-display text-base font-bold text-[#0B3C5D] dark:text-[#7DD3FC]">
                {t('addToHomeScreen')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('standaloneSub')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {canPromptNatively ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {t('directInstallDesc')}
            </p>
            <button
              type="button"
              onClick={onNativeInstall}
              className="pressable flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#F26430] text-sm font-semibold text-white transition-colors hover:bg-[#DC501F]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('installNowBtn')}
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isIOS ? t('iosInstallIntro') : t('browserInstallIntro')}
            </p>

            <ol className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-[#F7FAFC] dark:divide-sky-300/10 dark:border-sky-300/15 dark:bg-[#112A42]">
              <li className="flex items-start gap-3 p-3.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3C5D] text-xs font-semibold text-white tabular-nums dark:bg-[#38BDF8] dark:text-[#071521]">
                  1
                </span>
                <div className="text-sm text-slate-700 dark:text-slate-200">
                  {isIOS ? (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {t('iosStep1Pre')} <Share className="inline h-4 w-4 text-[#0A7EA4] dark:text-[#38BDF8]" aria-hidden="true" />{' '}
                      <strong>{t('iosStep1Bold')}</strong> {t('iosStep1Post')}
                    </span>
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {t('browserStep1Pre')} <MoreVertical className="inline h-4 w-4 text-[#0A7EA4] dark:text-[#38BDF8]" aria-hidden="true" />{' '}
                      {t('browserStep1Post')}
                    </span>
                  )}
                </div>
              </li>
              <li className="flex items-start gap-3 p-3.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0A7EA4] text-xs font-semibold text-white tabular-nums">
                  2
                </span>
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  {t('installStep2')}
                </p>
              </li>
              <li className="flex items-start gap-3 p-3.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#F26430] text-xs font-semibold text-white tabular-nums">
                  3
                </span>
                <p className="text-sm text-slate-700 dark:text-slate-200">
                  {t('installStep3')}
                </p>
              </li>
            </ol>

            <button
              type="button"
              onClick={onClose}
              className="pressable min-h-[44px] w-full rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/15 dark:bg-[#112A42] dark:text-slate-200 dark:hover:bg-[#173552]"
            >
              {t('gotIt')}
            </button>
          </div>
        )}
        </div>
      </div>
    </ModalPortal>
  );
}
