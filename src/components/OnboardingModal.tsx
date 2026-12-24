import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Bot, MapPin, PackageCheck, Plane, X } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { BrandLogo } from './BrandLogo';
import { ModalPortal } from './ModalPortal';

export const ONBOARDING_STORAGE_KEY = 'dropswift_intro_seen_v1';

interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
}

export function hasSeenOnboarding(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return true;
  }
}

export function markOnboardingSeen(): void {
  try {
    window.localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
  } catch {
    // ignore storage quota errors
  }
}

export function OnboardingModal({ isOpen, onComplete }: OnboardingModalProps) {
  const { t } = useI18n();
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    setStep(0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        markOnboardingSeen();
        onComplete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onComplete]);

  if (!isOpen) return null;

  const steps = [
    {
      Icon: Plane,
      iconBg: 'bg-[#E9F5FA] text-[#0A7EA4] dark:bg-sky-950/70 dark:text-sky-300',
      title: t('introStep1Title'),
      body: t('introStep1Body'),
      highlights: [t('introStep1Point1'), t('introStep1Point2'), t('introStep1Point3')],
    },
    {
      Icon: MapPin,
      iconBg: 'bg-[#FFF1EB] text-[#F26430] dark:bg-orange-950/50 dark:text-[#FF8C3B]',
      title: t('introStep2Title'),
      body: t('introStep2Body'),
      highlights: [t('introStep2Point1'), t('introStep2Point2'), t('introStep2Point3')],
    },
    {
      Icon: PackageCheck,
      iconBg: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
      title: t('introStep3Title'),
      body: t('introStep3Body'),
      highlights: [t('introStep3Point1'), t('introStep3Point2'), t('introStep3Point3')],
    },
    {
      Icon: Bot,
      iconBg: 'bg-[#1B365D]/10 text-[#1B365D] dark:bg-sky-900/50 dark:text-sky-200',
      title: t('introStep4Title'),
      body: t('introStep4Body'),
      highlights: [t('introStep4Point1'), t('introStep4Point2'), t('introStep4Point3')],
    },
  ];

  const current = steps[step];
  const isLast = step === steps.length - 1;
  const Icon = current.Icon;

  const finish = () => {
    markOnboardingSeen();
    onComplete();
  };

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-[#072942]/60 backdrop-blur-[2px] dark:bg-black/75 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
      >
        <div className="animate-sheet-up pb-safe max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-3xl sm:p-6">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-200 dark:bg-slate-700 sm:hidden" aria-hidden="true" />

          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-xs dark:bg-[#112A42] dark:ring-1 dark:ring-sky-300/15">
                <BrandLogo alt="DropSwift" />
              </div>
              <div>
                <p className="font-display text-sm font-extrabold tracking-tight text-[#0B3C5D] dark:text-white">
                  Drop<span className="text-[#F26430]">Swift</span>
                </p>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t('introStepCounter', { current: step + 1, total: steps.length })}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={finish}
              aria-label={t('introSkip')}
              className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Progress bars */}
          <div className="mt-4 grid grid-cols-4 gap-1.5" aria-hidden="true">
            {steps.map((_, idx) => (
              <div
                key={idx}
                className={`h-1 rounded-full transition-colors duration-200 ${
                  idx <= step
                    ? 'bg-[#F26430] dark:bg-[#FF8C3B]'
                    : 'bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          {/* Step body */}
          <div className="mt-5">
            <div className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl ${current.iconBg}`}>
              <Icon className="h-6 w-6" aria-hidden="true" />
            </div>

            <h2
              id="onboarding-title"
              className="font-display mt-3.5 text-xl font-extrabold leading-tight text-[#0B3C5D] dark:text-white"
            >
              {current.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {current.body}
            </p>

            <ol className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 dark:border-sky-300/10">
              {current.highlights.map((line, i) => (
                <li key={i} className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0B3C5D]/8 font-mono text-[11px] font-bold text-[#0B3C5D] dark:bg-sky-400/15 dark:text-sky-200">
                    {i + 1}
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Navigation actions */}
          <div className="mt-6 flex items-center justify-between gap-2.5">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="pressable inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-200 dark:hover:bg-[#122C44]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                {t('introBack')}
              </button>
            ) : (
              <button
                type="button"
                onClick={finish}
                className="pressable min-h-[44px] px-3 text-sm font-semibold text-slate-500 hover:text-[#0B3C5D] dark:text-slate-400 dark:hover:text-white"
              >
                {t('introSkip')}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isLast) {
                  finish();
                } else {
                  setStep((s) => Math.min(steps.length - 1, s + 1));
                }
              }}
              className="pressable inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B3C5D] px-5 text-sm font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086A8B]"
            >
              {isLast ? t('introGetStarted') : t('introNext')}
              {!isLast && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
