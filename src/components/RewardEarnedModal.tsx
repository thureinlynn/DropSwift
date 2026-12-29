import { useEffect } from 'react';
import { Award, CheckCircle2, FileText, MapPin, Sparkles, X } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import type { LoyaltyConfig, RewardNotification } from '../types/domain';
import { formatShortDate } from '../utils/cargoLogic';
import { computeUserTierStatus } from '../utils/loyalty';
import { ModalPortal } from './ModalPortal';

interface RewardEarnedModalProps {
  notification: RewardNotification;
  currentUserPoints: number;
  loyaltyConfig: LoyaltyConfig;
  queueTotalCount: number;
  onViewReceipt: (notification: RewardNotification) => void;
  onClose: (notificationId: string) => void;
}

export function RewardEarnedModal({
  notification,
  currentUserPoints,
  loyaltyConfig,
  queueTotalCount,
  onViewReceipt,
  onClose,
}: RewardEarnedModalProps) {
  const { t } = useI18n();

  const effectiveTotalPoints = Math.max(
    0,
    Math.round(Math.max(currentUserPoints || 0, notification.totalPoints || 0)),
  );
  const tierStatus = computeUserTierStatus(effectiveTotalPoints, loyaltyConfig);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(notification.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [notification.id, onClose]);

  const tierBadgeClass =
    tierStatus.tier === 'VIP'
      ? 'bg-[#F26430] text-white'
      : tierStatus.tier === 'Gold'
        ? 'bg-amber-500 text-white'
        : tierStatus.tier === 'Silver'
          ? 'bg-[#1B365D] text-white dark:bg-[#0A7EA4]'
          : 'border border-[#1B365D]/20 bg-white text-[#1B365D] dark:border-sky-300/25 dark:bg-[#091A2A] dark:text-sky-200';

  return (
    <ModalPortal>
      <div
        data-testid="reward-earned-backdrop"
        className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#072942]/55 p-4 backdrop-blur-[2px] dark:bg-black/70"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reward-earned-title"
        onClick={() => onClose(notification.id)}
      >
        <div
          data-testid="reward-earned-modal"
          className="animate-card-in relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#1B365D]/15 bg-white shadow-2xl dark:border-sky-300/20 dark:bg-[#0D2134]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Clean Flat Header */}
          <div className="border-b border-slate-100 bg-[#1B365D] px-5 pt-5 pb-4 text-white dark:border-sky-300/15 dark:bg-[#0B2239]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/12 text-[#FF8C3B]">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-bold tracking-wide text-[#7DD3FC]">
                    {t('rewardModalEyebrow')}
                  </p>
                  <h2
                    id="reward-earned-title"
                    className="mt-0.5 font-display text-lg leading-snug font-extrabold text-white"
                  >
                    {t('rewardModalTitle')}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onClose(notification.id)}
                aria-label={t('rewardAwesomeCloseBtn')}
                className="pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white/75 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-sky-100/90">
              {t('rewardModalSub')}
            </p>

            {queueTotalCount > 1 && (
              <div className="mt-2.5 inline-flex items-center rounded-lg bg-white/12 px-2.5 py-0.5 font-mono text-[11px] font-bold text-sky-100 tabular-nums">
                {t('rewardQueueCounter', { current: 1, total: queueTotalCount })}
              </div>
            )}
          </div>

          <div className="space-y-4 p-5">
            {/* Newly Earned Points Highlight Badge */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 dark:border-emerald-700/40 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white dark:bg-emerald-500">
                  <Award className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">
                    {t('pointsEarnedLabel')}
                  </p>
                  <p
                    data-testid="reward-points-badge"
                    className="font-mono text-base font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300"
                  >
                    {t('rewardEarnedBadge', { points: notification.pointsEarned })}
                  </p>
                </div>
              </div>
              <span className="rounded-lg border border-emerald-300/70 bg-white px-2.5 py-1 font-mono text-xs font-extrabold text-emerald-700 tabular-nums dark:border-emerald-600/40 dark:bg-[#091A2A] dark:text-emerald-300">
                +{notification.pointsEarned} {t('loyaltyPointsUnit')}
              </span>
            </div>

            {/* Completed Tracking Code & Route Summary */}
            <div className="rounded-2xl border border-slate-200/80 bg-[#F8FBFD] p-3.5 dark:border-sky-300/15 dark:bg-[#091A2A]">
              <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>{t('rewardRouteLabel')}</span>
                <span className="font-mono tabular-nums">
                  {formatShortDate(notification.completedAt)}
                </span>
              </div>
              <p
                data-testid="reward-tracking-code"
                className="mt-1 font-mono text-sm font-extrabold text-[#1B365D] tabular-nums dark:text-white"
              >
                {notification.trackingCode}
              </p>
              {notification.routeSummary && (
                <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#0A7EA4] dark:text-sky-300">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                  <span>{notification.routeSummary}</span>
                </p>
              )}
            </div>

            {/* Total Points Balance, Tier Badge & Progress Bar */}
            <div className="rounded-2xl border border-[#1B365D]/12 bg-white p-4 dark:border-sky-300/15 dark:bg-[#091A2A]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('loyaltyTitle')}
                  </p>
                  <p
                    data-testid="reward-total-points"
                    className="mt-0.5 font-mono text-base font-extrabold text-[#1B365D] tabular-nums dark:text-white"
                  >
                    {t('rewardTotalPointsLabel', {
                      points: tierStatus.points.toLocaleString('en-US'),
                      unit: t('loyaltyPointsUnit'),
                    })}
                  </p>
                </div>

                <span
                  data-testid="reward-tier-badge"
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold ${tierBadgeClass}`}
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {t('rewardTierSummary', {
                    tier: tierStatus.tier,
                    percent: tierStatus.discountPercent,
                  })}
                </span>
              </div>

              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <span>{tierStatus.tier}</span>
                  <span className="font-mono tabular-nums text-[#1B365D] dark:text-sky-200">
                    {tierStatus.nextTier
                      ? t('loyaltyToNextTier', {
                          points: tierStatus.pointsToNextTier,
                          tier: tierStatus.nextTier,
                        })
                      : t('loyaltyMaxTierReached')}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[#1B365D] transition-all duration-300 dark:bg-[#0A7EA4]"
                    style={{ width: `${tierStatus.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => onViewReceipt(notification)}
                className="pressable inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B365D] px-4 text-xs font-bold text-white hover:bg-[#132948] dark:bg-[#0A7EA4] dark:hover:bg-[#086A8B]"
              >
                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('viewReceipt')}
              </button>
              <button
                type="button"
                onClick={() => onClose(notification.id)}
                className="pressable inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-[#1B365D] hover:bg-slate-50 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100 dark:hover:bg-[#112A42]"
              >
                {t('rewardAwesomeCloseBtn')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
