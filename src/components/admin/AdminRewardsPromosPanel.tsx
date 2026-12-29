import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  Edit3,
  Gift,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useI18n } from '../../i18n/translations';
import type {
  LoyaltyConfig,
  LoyaltyTierConfig,
  LoyaltyTierName,
  PromoCode,
  PromoDiscountType,
} from '../../types/domain';
import { formatShortDate } from '../../utils/cargoLogic';
import { normalizeLoyaltyConfig } from '../../utils/loyalty';
import { ModalPortal } from '../ModalPortal';

interface AdminRewardsPromosPanelProps {
  onToast: (message: string) => void;
}

export function AdminRewardsPromosPanel({ onToast }: AdminRewardsPromosPanelProps) {
  const {
    state,
    facilitiesById,
    promoCodes,
    loyaltyConfig,
    savePromoCode,
    togglePromoCodeActive,
    deletePromoCode,
    seedDemoPromoCodes,
    updateLoyaltyConfig,
  } = useApp();
  const { t } = useI18n();

  const [configDraft, setConfigDraft] = useState<LoyaltyConfig>(() =>
    normalizeLoyaltyConfig(loyaltyConfig),
  );
  const [savingConfig, setSavingConfig] = useState(false);

  const [editingPromo, setEditingPromo] = useState<{
    promo: PromoCode;
    isNew: boolean;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seedingPromos, setSeedingPromos] = useState(false);

  useEffect(() => {
    setConfigDraft(normalizeLoyaltyConfig(loyaltyConfig));
  }, [loyaltyConfig]);

  const stats = useMemo(() => {
    const activePromos = promoCodes.filter((p) => p.isActive).length;
    const totalRedemptions = promoCodes.reduce((sum, p) => sum + (p.usedCount || 0), 0);
    const vipTier = configDraft.tiers.find((tr) => tr.tier === 'VIP');
    return {
      activePromos,
      totalRedemptions,
      pointsPerDelivery: configDraft.pointsPerDelivery,
      vipThreshold: vipTier?.minPoints ?? 300,
    };
  }, [configDraft.pointsPerDelivery, configDraft.tiers, promoCodes]);

  const updateTierDraft = (tierName: LoyaltyTierName, patch: Partial<LoyaltyTierConfig>) => {
    setConfigDraft((prev) => ({
      ...prev,
      tiers: prev.tiers.map((item) =>
        item.tier === tierName ? { ...item, ...patch } : item,
      ),
    }));
  };

  const handleSaveLoyaltyConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingConfig) return;
    setSavingConfig(true);
    try {
      const res = await updateLoyaltyConfig(normalizeLoyaltyConfig(configDraft));
      if (!res.ok) {
        onToast(res.error || 'Could not update loyalty settings.');
        return;
      }
      onToast(t('loyaltyConfigSavedToast'));
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSeedPromos = async () => {
    if (seedingPromos) return;
    setSeedingPromos(true);
    try {
      const res = await seedDemoPromoCodes();
      if (!res.ok) {
        onToast(res.error || 'Could not load starter promo codes.');
        return;
      }
      onToast(`Loaded ${res.count ?? 0} starter promo codes.`);
    } finally {
      setSeedingPromos(false);
    }
  };

  const openNewPromo = () => {
    const nextYear = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    setEditingPromo({
      isNew: true,
      promo: {
        id: `promo-${Date.now()}`,
        code: '',
        description: '',
        discountType: 'percentage',
        value: 10,
        facilityId: 'ALL',
        minOrderMmk: 0,
        maxUses: 100,
        usedCount: 0,
        expiresAt: `${nextYear.toISOString().slice(0, 10)}T23:59:59Z`,
        isActive: true,
      },
    });
  };

  const handleTogglePromo = async (promo: PromoCode) => {
    const res = await togglePromoCodeActive(promo.id, !promo.isActive);
    if (!res.ok) {
      onToast(res.error || 'Could not update promo status.');
      return;
    }
    onToast(`${promo.code} ${!promo.isActive ? 'activated' : 'paused'}.`);
  };

  const handleDeletePromo = async (promo: PromoCode) => {
    const res = await deletePromoCode(promo.id);
    setConfirmDeleteId(null);
    if (!res.ok) {
      onToast(res.error || 'Could not delete promo code.');
      return;
    }
    onToast(`Deleted promo ${promo.code}.`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-[#1B365D] dark:text-white">
            {t('rewardsPromosTitle')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('rewardsPromosSub')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seedingPromos}
            onClick={handleSeedPromos}
            className="pressable inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#1B365D] hover:bg-slate-50 disabled:opacity-60 dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-sky-200 dark:hover:bg-white/10"
          >
            <Sparkles className="h-3.5 w-3.5 text-[#F26430]" aria-hidden="true" />
            {seedingPromos ? t('pleaseWait') : t('seedDemoPromosBtn')}
          </button>
          <button
            type="button"
            onClick={openNewPromo}
            className="pressable inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white hover:bg-[#DC501F]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('addPromoCodeBtn')}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-sky-300/15 dark:bg-[#0D2134]">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {t('activePromosKpi')}
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#1B365D] tabular-nums dark:text-white">
            {stats.activePromos}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-sky-300/15 dark:bg-[#0D2134]">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {t('totalRedemptionsKpi')}
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#0A7EA4] tabular-nums dark:text-sky-300">
            {stats.totalRedemptions.toLocaleString('en-US')}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-sky-300/15 dark:bg-[#0D2134]">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {t('pointsPerDeliveryKpi')}
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#F26430] tabular-nums dark:text-[#FF8C3B]">
            +{stats.pointsPerDelivery}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-sky-300/15 dark:bg-[#0D2134]">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {t('vipThresholdKpi')}
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
            {stats.vipThreshold}
          </p>
        </div>
      </div>

      {/* Main Content Split: Promo Codes CRUD + Loyalty Tier Settings */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-start">
        {/* Promo Codes List / Table */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134] xl:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 dark:border-sky-300/10">
            <div className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold text-[#1B365D] dark:text-slate-100">
                {t('promoCodesTitle')}
              </h3>
            </div>
            <span className="font-mono text-xs font-bold text-[#0A7EA4] tabular-nums dark:text-sky-300">
              {promoCodes.length}
            </span>
          </div>

          {promoCodes.length === 0 ? (
            <div className="p-8 text-center">
              <Gift className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" aria-hidden="true" />
              <p className="mt-2.5 text-sm font-bold text-[#1B365D] dark:text-slate-100">
                {t('noPromoCodesTitle')}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('noPromoCodesDesc')}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-sky-300/10">
              {promoCodes.map((promo) => {
                const hub =
                  promo.facilityId && promo.facilityId !== 'ALL'
                    ? facilitiesById[promo.facilityId]
                    : null;
                const usagePct =
                  promo.maxUses > 0
                    ? Math.min(100, Math.round((promo.usedCount / promo.maxUses) * 100))
                    : 0;
                const isExpired =
                  Number.isFinite(Date.parse(promo.expiresAt)) &&
                  Date.parse(promo.expiresAt) < Date.now();
                return (
                  <div key={promo.id} className="space-y-2.5 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-lg border border-[#1B365D]/20 bg-[#E9F5FA]/70 px-2 py-0.5 font-mono text-xs font-extrabold tracking-wide text-[#1B365D] dark:border-sky-300/25 dark:bg-[#112A42] dark:text-[#7DD3FC]">
                            {promo.code}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#F26430] tabular-nums dark:text-[#FF8C3B]">
                            {promo.discountType === 'percentage'
                              ? `${promo.value}% OFF`
                              : `${promo.value.toLocaleString('en-US')} MMK OFF`}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            · {hub ? `${hub.city} (${hub.code})` : t('promoAllHubsOption')}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                          {promo.description}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePromo(promo)}
                          className={`pressable min-h-[30px] whitespace-nowrap rounded-lg border px-2.5 text-[11px] font-bold ${
                            promo.isActive
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-600/40 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {promo.isActive ? 'Active' : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPromo({ isNew: false, promo: { ...promo } })}
                          aria-label={`Edit ${promo.code}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-300 dark:hover:bg-white/10"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {confirmDeleteId === promo.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeletePromo(promo)}
                              className="min-h-[30px] rounded-lg bg-red-600 px-2 text-[11px] font-bold text-white hover:bg-red-700"
                            >
                              {t('confirmDelete')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[30px] rounded-lg border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300"
                            >
                              {t('cancel')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(promo.id)}
                            aria-label={`Delete ${promo.code}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Metadata & Usage Progress Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono tabular-nums">
                          {t('promoUsedStats', {
                            used: promo.usedCount,
                            max: promo.maxUses > 0 ? promo.maxUses : '∞',
                          })}
                        </span>
                        {promo.minOrderMmk && promo.minOrderMmk > 0 ? (
                          <span className="font-mono tabular-nums">
                            Min {promo.minOrderMmk.toLocaleString('en-US')} MMK
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={`font-mono tabular-nums ${
                          isExpired ? 'font-bold text-red-600 dark:text-red-400' : ''
                        }`}
                      >
                        Exp {formatShortDate(promo.expiresAt)}
                        {isExpired ? ' (Expired)' : ''}
                      </span>
                    </div>

                    {promo.maxUses > 0 && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-[#0A7EA4] transition-all"
                          style={{ width: `${usagePct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Loyalty Points & Tiers Configuration */}
        <form
          onSubmit={handleSaveLoyaltyConfig}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] xl:col-span-5"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3 dark:border-sky-300/10">
            <Award className="h-4 w-4 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-[#1B365D] dark:text-slate-100">
              {t('loyaltySettingsTitle')}
            </h3>
          </div>

          <div>
            <label
              htmlFor="cfg-pts-per-delivery"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              {t('pointsPerDeliveryLabel')}
            </label>
            <input
              id="cfg-pts-per-delivery"
              type="number"
              min="0"
              step="1"
              value={configDraft.pointsPerDelivery}
              onChange={(e) =>
                setConfigDraft((prev) => ({
                  ...prev,
                  pointsPerDelivery: Math.max(0, Math.round(Number(e.target.value) || 0)),
                }))
              }
              className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm font-bold text-[#1B365D] tabular-nums focus:border-[#0A7EA4] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-white"
            />
          </div>

          <div className="space-y-2.5">
            {configDraft.tiers.map((tier) => (
              <div
                key={tier.tier}
                className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5 dark:border-sky-300/15 dark:bg-[#091A2A]"
              >
                <div className="col-span-4">
                  <span className="text-xs font-extrabold text-[#1B365D] dark:text-slate-100">
                    {tier.tier}
                  </span>
                </div>
                <div className="col-span-4">
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                    {t('tierMinPointsLabel')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={tier.tier === 'Standard'}
                    value={tier.minPoints}
                    onChange={(e) =>
                      updateTierDraft(tier.tier, {
                        minPoints: Math.max(0, Math.round(Number(e.target.value) || 0)),
                      })
                    }
                    className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums disabled:opacity-55 dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                  />
                </div>
                <div className="col-span-4">
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                    {t('tierDiscountPercentLabel')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    step="0.5"
                    value={tier.discountPercent}
                    onChange={(e) =>
                      updateTierDraft(tier.tier, {
                        discountPercent: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                      })
                    }
                    className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100"
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="pressable inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B365D] text-xs font-bold text-white hover:bg-[#0B3C5D] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            <Check className="h-4 w-4" aria-hidden="true" />
            {savingConfig ? t('pleaseWait') : t('saveLoyaltyConfigBtn')}
          </button>
        </form>
      </div>

      {/* Promo Code Editor Modal */}
      {editingPromo && (
        <PromoCodeEditorModal
          promo={editingPromo.promo}
          isNew={editingPromo.isNew}
          facilities={state.facilities}
          onClose={() => setEditingPromo(null)}
          onSave={async (promo) => {
            const res = await savePromoCode(promo);
            if (!res.ok) {
              return { ok: false, error: res.error || 'Could not save promo code.' };
            }
            setEditingPromo(null);
            onToast(`Saved promo code ${promo.code}.`);
            return { ok: true };
          }}
        />
      )}
    </div>
  );
}

function PromoCodeEditorModal({
  promo,
  isNew,
  facilities,
  onClose,
  onSave,
}: {
  promo: PromoCode;
  isNew: boolean;
  facilities: { id: string; code: string; city: string }[];
  onClose: () => void;
  onSave: (promo: PromoCode) => Promise<{ ok: boolean; error?: string }>;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<PromoCode>({ ...promo });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1B365D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);

    const code = draft.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3) {
      setError('Promo code must be at least 3 alphanumeric characters.');
      return;
    }
    if (!Number.isFinite(draft.value) || draft.value <= 0) {
      setError('Discount value must be greater than 0.');
      return;
    }
    if (draft.discountType === 'percentage' && draft.value > 100) {
      setError('Percentage discount cannot exceed 100%.');
      return;
    }

    setSaving(true);
    try {
      const res = await onSave({
        ...draft,
        code,
        description: draft.description.trim() || `${code} promotional discount`,
        facilityId: draft.facilityId || 'ALL',
        minOrderMmk: Math.max(0, Number(draft.minOrderMmk) || 0),
        maxUses: Math.max(0, Math.round(Number(draft.maxUses) || 0)),
      });
      if (!res.ok) {
        setError(res.error || 'Could not save promo code.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
      >
        <form
          onSubmit={handleSubmit}
          className="animate-sheet-up pb-safe max-h-[90dvh] w-full max-w-lg space-y-3.5 overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#1B365D] dark:text-slate-100">
              {isNew ? t('newPromoCodeTitle') : `${t('editPromoCodeTitle')} (${draft.code})`}
            </h2>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close promo editor"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="promo-code" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('promoCodeInputLabel')}
              </label>
              <input
                id="promo-code"
                required
                value={draft.code}
                onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
                placeholder="WELCOME10"
                className={`${fieldCls} font-mono uppercase`}
              />
            </div>

            <div>
              <label htmlFor="promo-hub" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('promoHubScopeLabel')}
              </label>
              <select
                id="promo-hub"
                value={draft.facilityId || 'ALL'}
                onChange={(e) => setDraft({ ...draft, facilityId: e.target.value })}
                className={fieldCls}
              >
                <option value="ALL">{t('promoAllHubsOption')}</option>
                {facilities.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.city} ({f.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="promo-desc" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('promoDescriptionLabel')}
            </label>
            <input
              id="promo-desc"
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              placeholder="10% off air cargo booking"
              className={fieldCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="promo-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('discountTypeLabel')}
              </label>
              <select
                id="promo-type"
                value={draft.discountType}
                onChange={(e) =>
                  setDraft({ ...draft, discountType: e.target.value as PromoDiscountType })
                }
                className={fieldCls}
              >
                <option value="percentage">{t('discountTypePercentage')}</option>
                <option value="fixed_mmk">{t('discountTypeFixedMmk')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="promo-value" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('discountValueLabel')}
              </label>
              <input
                id="promo-value"
                type="number"
                required
                min="1"
                step={draft.discountType === 'percentage' ? '0.5' : '100'}
                value={draft.value}
                onChange={(e) => setDraft({ ...draft, value: Number(e.target.value) || 0 })}
                className={`${fieldCls} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="promo-min" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('minOrderMmkLabel')}
              </label>
              <input
                id="promo-min"
                type="number"
                min="0"
                step="500"
                value={draft.minOrderMmk || 0}
                onChange={(e) => setDraft({ ...draft, minOrderMmk: Number(e.target.value) || 0 })}
                className={`${fieldCls} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="promo-max" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('maxUsesLabel')}
              </label>
              <input
                id="promo-max"
                type="number"
                min="0"
                step="1"
                value={draft.maxUses}
                onChange={(e) => setDraft({ ...draft, maxUses: Number(e.target.value) || 0 })}
                className={`${fieldCls} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="promo-exp" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('expiresAtLabel')}
              </label>
              <input
                id="promo-exp"
                type="date"
                required
                value={draft.expiresAt.slice(0, 10)}
                onChange={(e) =>
                  setDraft({ ...draft, expiresAt: `${e.target.value}T23:59:59Z` })
                }
                className={`${fieldCls} font-mono`}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={draft.isActive}
              onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-[#0A7EA4] focus:ring-[#0A7EA4]"
            />
            {t('promoActiveLabel')}
          </label>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] flex-1 rounded-xl bg-[#1B365D] text-sm font-semibold text-white hover:bg-[#0B3C5D] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
            >
              {saving ? t('pleaseWait') : t('savePromoCodeBtn')}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}
