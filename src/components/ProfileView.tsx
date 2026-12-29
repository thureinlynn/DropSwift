import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Check,
  FileText,
  KeyRound,
  LogOut,
  MapPin,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getCitiesForCountry, LOCATION_COUNTRIES } from '../data/locations';
import { useI18n } from '../i18n/translations';
import type { PackageBooking, UserGender } from '../types/domain';
import { formatDateTime, formatShortDate, isPricingConfirmed } from '../utils/cargoLogic';
import { formatMoney } from '../utils/currency';
import { computeUserTierStatus } from '../utils/loyalty';
import { Avatar } from './Avatar';
import { ModalPortal } from './ModalPortal';

interface ProfileViewProps {
  onOpenAdmin: () => void;
  onSignedOut: () => void;
  initialReceiptTrackingCode?: string | null;
  onConsumeInitialReceipt?: () => void;
}

export function ProfileView({
  onOpenAdmin,
  onSignedOut,
  initialReceiptTrackingCode,
  onConsumeInitialReceipt,
}: ProfileViewProps) {
  const {
    currentUser,
    state,
    facilitiesById,
    pointTransactions,
    loyaltyConfig,
    updateCurrentProfile,
    changePassword,
    signOut,
  } = useApp();
  const { t, packageStatusLabel } = useI18n();

  const [name, setName] = useState(currentUser?.name || '');
  const [phone, setPhone] = useState(currentUser?.phone || '');
  const [gender, setGender] = useState<UserGender>(currentUser?.gender || 'other');
  const [country, setCountry] = useState(currentUser?.country || 'Myanmar');
  const [city, setCity] = useState(currentUser?.city || 'Yangon');
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [receiptBooking, setReceiptBooking] = useState<PackageBooking | null>(null);

  // Change password state (strictly for email sign-up users)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    if (!currentUser) return;
    setName(currentUser.name || '');
    setPhone(currentUser.phone || '');
    setGender(currentUser.gender || 'other');
    const nextCountry = currentUser.country || 'Myanmar';
    setCountry(nextCountry);
    const countryCities = getCitiesForCountry(nextCountry);
    setCity(currentUser.city || countryCities[0] || '');
  }, [currentUser]);

  useEffect(() => {
    if (!initialReceiptTrackingCode || !currentUser) return;
    const normalized = initialReceiptTrackingCode.trim().toUpperCase();
    const matched = state.bookings.find(
      (b) =>
        b.userId === currentUser.id &&
        b.trackingCode.trim().toUpperCase() === normalized,
    );
    if (matched) {
      setReceiptBooking(matched);
      onConsumeInitialReceipt?.();
    }
  }, [currentUser, initialReceiptTrackingCode, onConsumeInitialReceipt, state.bookings]);

  useEffect(() => {
    if (!receiptBooking) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReceiptBooking(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [receiptBooking]);

  const pastOrders = useMemo(() => {
    if (!currentUser) return [];
    return state.bookings
      .filter((b) => b.userId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [currentUser, state.bookings]);

  const userPointHistory = useMemo(() => {
    if (!currentUser) return [];
    return pointTransactions
      .filter((tx) => tx.userId === currentUser.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [currentUser, pointTransactions]);

  const tierStatus = useMemo(
    () => computeUserTierStatus(currentUser?.points ?? 0, loyaltyConfig),
    [currentUser?.points, loyaltyConfig],
  );

  if (!currentUser) return null;

  const genderOptions: { value: UserGender; label: string }[] = [
    { value: 'male', label: t('genderMale') },
    { value: 'female', label: t('genderFemale') },
    { value: 'other', label: t('genderOther') },
  ];

  const availableCities = getCitiesForCountry(country);

  const handleCountryChange = (nextCountry: string) => {
    setCountry(nextCountry);
    const nextCities = getCitiesForCountry(nextCountry);
    setCity(nextCities.length > 0 ? nextCities[0] : '');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const res = await updateCurrentProfile({
      name,
      phone,
      gender,
      country,
      city,
    });
    if (!res.ok) {
      setProfileError(res.error || 'Could not update profile.');
      return;
    }
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2200);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSaved(false);
    if (newPassword !== confirmPassword) {
      setPasswordError(t('passwordMismatch'));
      return;
    }
    setChangingPassword(true);
    try {
      const res = await changePassword(currentPassword, newPassword);
      if (!res.ok) {
        setPasswordError(res.error || 'Could not update password.');
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSaved(true);
      setTimeout(() => setPasswordSaved(false), 2600);
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    onSignedOut();
  };

  const locationSummary = [currentUser.city, currentUser.country].filter(Boolean).join(', ');
  const genderLabel =
    genderOptions.find((opt) => opt.value === (currentUser.gender || 'other'))?.label || t('genderOther');

  return (
    <div className="animate-view-enter px-4 py-4 md:px-6 md:py-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="space-y-4 lg:col-span-5">
          {/* Ocean → Cerulean Identity Card (Avatar assigned randomly, non-editable) */}
          <section className="overflow-hidden rounded-[24px] border border-[#0B3C5D]/10 bg-white shadow-[0_6px_20px_rgba(11,60,93,0.06)] dark:border-sky-300/12 dark:bg-[#0D2134]">
            <div className="bg-gradient-to-r from-[#072942] via-[#0B3C5D] to-[#0A7EA4] p-5 text-white">
              <div className="flex items-center gap-4">
                <Avatar
                  name={currentUser.name}
                  seed={currentUser.avatarSeed}
                  avatarUrl={currentUser.avatarUrl}
                  presetIndex={currentUser.avatarPresetIndex}
                  size={68}
                  className="border-2 border-white/85 bg-white shadow-xs"
                />
                <div className="min-w-0 flex-1">
                  <h1 className="truncate font-display text-lg font-extrabold text-white">
                    {currentUser.name}
                  </h1>
                  <p className="truncate text-xs text-sky-100">{currentUser.email}</p>
                  <p className="mt-1 text-xs font-semibold text-[#FF8C3B]">
                    {currentUser.role === 'admin' ? t('roleAdmin') : t('roleMember')} ·{' '}
                    {currentUser.authProvider === 'google' ? t('providerGoogle') : t('providerEmail')}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3 text-xs text-sky-100">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#FF8C3B]" aria-hidden="true" />
                  {locationSummary || t('locationNotSet')}
                </span>
                <span className="font-semibold text-white/90">{genderLabel}</span>
              </div>
            </div>
          </section>

          {/* DropSwift Loyalty Card & Points History */}
          <section
            data-testid="profile-loyalty-card"
            className="overflow-hidden rounded-[24px] border border-[#1B365D]/15 bg-white shadow-[0_6px_20px_rgba(27,54,93,0.06)] dark:border-sky-300/15 dark:bg-[#0D2134]"
          >
            <div className="border-b border-slate-100 bg-gradient-to-br from-[#1B365D]/5 via-white to-[#0A7EA4]/10 p-5 dark:border-sky-300/10 dark:from-[#102942] dark:via-[#0D2134] dark:to-[#0A2F4B]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0A7EA4] dark:text-[#7DD3FC]">
                    <Award className="h-4 w-4 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                    {t('loyaltyTitle')}
                  </p>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-extrabold text-[#1B365D] tabular-nums dark:text-white">
                      {tierStatus.points.toLocaleString('en-US')}
                    </span>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {t('loyaltyPointsUnit')}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-extrabold ${
                      tierStatus.tier === 'VIP'
                        ? 'bg-[#F26430] text-white'
                        : tierStatus.tier === 'Gold'
                          ? 'bg-amber-500 text-white'
                          : tierStatus.tier === 'Silver'
                            ? 'bg-slate-600 text-white dark:bg-slate-500'
                            : 'border border-[#1B365D]/20 bg-white text-[#1B365D] dark:border-sky-300/25 dark:bg-[#091A2A] dark:text-sky-200'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {tierStatus.tier}
                  </span>
                  <p className="mt-1 font-mono text-[11px] font-bold text-[#0A7EA4] tabular-nums dark:text-sky-300">
                    {t('loyaltyDiscountLabel', { percent: tierStatus.discountPercent })}
                  </p>
                </div>
              </div>

              {/* Tier Progress Bar */}
              <div className="mt-4">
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
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#1B365D] via-[#0A7EA4] to-[#F26430] transition-all duration-300"
                    style={{ width: `${tierStatus.progressPercent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Point History Log */}
            <div className="p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  {t('loyaltyPointsHistory')}
                </h2>
                <span className="font-mono text-[11px] font-semibold text-[#0A7EA4] tabular-nums dark:text-sky-300">
                  {userPointHistory.length}
                </span>
              </div>

              {userPointHistory.length === 0 ? (
                <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
                  {t('loyaltyNoPointsYet')}
                </p>
              ) : (
                <ul className="mt-2.5 max-h-52 divide-y divide-slate-100 overflow-y-auto pr-1 dark:divide-slate-800">
                  {userPointHistory.map((tx) => (
                    <li key={tx.id} className="flex items-start justify-between gap-2.5 py-2 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {tx.reason}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                          {tx.trackingCode ? `${tx.trackingCode} · ` : ''}
                          {formatShortDate(tx.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-xs font-extrabold tabular-nums ${
                          tx.points >= 0
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {tx.points >= 0 ? `+${tx.points}` : tx.points} {t('loyaltyPointsUnit')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Admin Console Launcher (strictly shown only if logged-in user has admin role) */}
          {currentUser.role === 'admin' && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="pressable flex min-h-[58px] w-full items-center justify-between rounded-[22px] bg-[#F26430] px-4 text-left text-white shadow-[0_8px_20px_rgba(242,100,48,0.28)] hover:bg-[#DC501F]"
            >
              <div className="flex items-center gap-3">
                <ShieldCheck className="h-5 w-5 text-white" aria-hidden="true" />
                <div>
                  <p className="font-display text-sm font-extrabold">{t('openAdminConsole')}</p>
                  <p className="text-xs text-orange-50">{t('openAdminSub')}</p>
                </div>
              </div>
              <span className="text-xs font-bold text-white">{t('manageArrow')}</span>
            </button>
          )}
        </div>

        <div className="space-y-4 lg:col-span-7">
          {/* Account Details Form */}
          <form
            onSubmit={handleSaveProfile}
            className="space-y-3.5 rounded-[22px] border border-[#0B3C5D]/10 bg-white p-4 shadow-[0_4px_14px_rgba(11,60,93,0.04)] dark:border-sky-300/12 dark:bg-[#0D2134]"
          >
            <h2 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
              {t('accountDetails')}
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('fullName')}
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('phoneNumber')}
                </label>
                <input
                  id="prof-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100"
                />
              </div>
            </div>

            {/* Gender Selector */}
            <div>
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                {t('gender')}
              </span>
              <div role="radiogroup" aria-label={t('gender')} className="mt-1.5 grid grid-cols-3 gap-2">
                {genderOptions.map((opt) => {
                  const isSelected = gender === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setGender(opt.value)}
                      className={`pressable min-h-[40px] rounded-xl border text-xs font-bold ${
                        isSelected
                          ? 'border-[#0B3C5D] bg-[#0B3C5D] text-white shadow-xs dark:border-[#0A7EA4] dark:bg-[#0A7EA4]'
                          : 'border-slate-200 bg-[#F8FBFD] text-slate-700 hover:border-[#0A7EA4]/40 hover:bg-[#E9F5FA] dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-300 dark:hover:bg-[#122C44]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Current Country & City */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="prof-country" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('currentCountry')}
                </label>
                <select
                  id="prof-country"
                  value={country}
                  onChange={(e) => handleCountryChange(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100"
                >
                  {LOCATION_COUNTRIES.map((item) => (
                    <option key={item.country} value={item.country}>
                      {item.country}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="prof-city" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('currentCity')}
                </label>
                {availableCities.length > 0 ? (
                  <select
                    id="prof-city"
                    value={availableCities.includes(city) ? city : availableCities[0]}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100"
                  >
                    {availableCities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="prof-city"
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={t('enterCityPlaceholder')}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100"
                  />
                )}
              </div>
            </div>

            {profileError && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-800/40 dark:bg-red-950/50 dark:text-red-300">
                {profileError}
              </p>
            )}

            <button
              type="submit"
              className="pressable inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#0B3C5D] text-sm font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086A8B]"
            >
              {savedFeedback ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t('profileSaved')}
                </>
              ) : (
                t('saveChanges')
              )}
            </button>
          </form>

          {/* Password Change Setting (strictly for email sign-up users) */}
          {currentUser.authProvider === 'email' && (
            <form
              onSubmit={handleChangePassword}
              className="space-y-3 rounded-[22px] border border-[#0B3C5D]/10 bg-white p-4 shadow-[0_4px_14px_rgba(11,60,93,0.04)] dark:border-sky-300/12 dark:bg-[#0D2134]"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
                <h2 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                  {t('changePassword')}
                </h2>
              </div>

              <div>
                <label htmlFor="prof-curr-pw" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {t('currentPassword')}
                </label>
                <input
                  id="prof-curr-pw"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder={t('enterCurrentPassword')}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="prof-new-pw" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('newPassword')}
                  </label>
                  <input
                    id="prof-new-pw"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('min6Chars')}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label htmlFor="prof-confirm-pw" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    {t('confirmNewPassword')}
                  </label>
                  <input
                    id="prof-confirm-pw"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('reenterNewPassword')}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-slate-700 dark:bg-[#091A2A] dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>

              {passwordError && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-800/40 dark:bg-red-950/50 dark:text-red-300">
                  {passwordError}
                </p>
              )}

              {passwordSaved && (
                <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-700/40 dark:bg-emerald-950/50 dark:text-emerald-300">
                  {t('passwordUpdated')}
                </p>
              )}

              <button
                type="submit"
                disabled={changingPassword}
                className="pressable inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#0B3C5D]/20 bg-[#E9F5FA] text-sm font-bold text-[#0B3C5D] hover:bg-[#0B3C5D] hover:text-white disabled:opacity-60 dark:border-sky-400/20 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-[#0A7EA4] dark:hover:text-white"
              >
                {changingPassword ? t('updating') : t('updatePassword')}
              </button>
            </form>
          )}

          {/* Receipts & Order Audit Log */}
          <section className="rounded-[22px] border border-[#0B3C5D]/10 bg-white p-4 shadow-[0_4px_14px_rgba(11,60,93,0.04)] dark:border-sky-300/12 dark:bg-[#0D2134]">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100">
                {t('orderReceiptsAudit')}
              </h2>
              <span className="font-mono text-xs font-semibold text-[#0A7EA4] tabular-nums dark:text-sky-300">
                {pastOrders.length}
              </span>
            </div>

            {pastOrders.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                {t('noReceiptsYet')}
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {pastOrders.map((order) => {
                  const facility = facilitiesById[order.facilityId];
                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => setReceiptBooking(order)}
                      aria-label={`${t('viewReceipt')} ${order.trackingCode}`}
                      className="pressable flex min-h-[56px] w-full items-center justify-between gap-3 rounded-xl px-1.5 py-2.5 text-left hover:bg-[#F4F8FB] dark:hover:bg-[#122C44]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileText className="h-4 w-4 shrink-0 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="truncate font-mono text-xs font-bold text-[#0B3C5D] tabular-nums dark:text-slate-100">
                            {order.trackingCode}
                          </p>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {formatShortDate(order.createdAt)} · {facility?.city || 'Hub'} · {packageStatusLabel(order.status)}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        {isPricingConfirmed(order) ? (
                          <p className="font-mono text-xs font-bold text-[#0B3C5D] tabular-nums dark:text-sky-200">
                            {formatMoney(order.totalAmount, order.currency)}
                          </p>
                        ) : (
                          <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            {t('pendingScaleShort')}
                          </p>
                        )}
                        <p className="text-[10px] font-semibold text-[#F26430] dark:text-[#FF8C3B]">
                          {t('viewReceipt')}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Sign Out */}
          <button
            type="button"
            onClick={handleSignOut}
            className="pressable flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-bold text-red-700 hover:bg-red-50 dark:border-red-900/40 dark:bg-[#0D2134] dark:text-red-400 dark:hover:bg-red-950/30"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t('signOut')}
          </button>
        </div>
      </div>

      {/* Receipt Detail Modal */}
      {receiptBooking && (
        <ModalPortal>
          <div
            className="animate-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#072942]/55 p-4 backdrop-blur-[2px] dark:bg-black/70"
            role="dialog"
            aria-modal="true"
            aria-labelledby="receipt-title"
            onClick={() => setReceiptBooking(null)}
          >
            <div
              data-testid="profile-receipt-modal-card"
              className="animate-card-in max-h-[82dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-sky-300/15 dark:bg-[#0D2134]"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <p className="text-xs font-semibold text-[#0A7EA4] dark:text-sky-300">
                  {t('receiptTitle')}
                </p>
                <h3 id="receipt-title" className="font-mono text-base font-bold text-[#0B3C5D] tabular-nums dark:text-white">
                  {receiptBooking.trackingCode}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReceiptBooking(null)}
                aria-label="Close receipt"
                className="pressable flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('issued')}</span>
                  <p className="font-mono text-slate-800 tabular-nums dark:text-slate-200">
                    {formatDateTime(receiptBooking.createdAt)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('currentStatus')}</span>
                  <p className="font-bold text-[#F26430] dark:text-[#FF8C3B]">
                    {packageStatusLabel(receiptBooking.status)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400">{t('recipient')}</span>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    {receiptBooking.recipientName}
                  </p>
                </div>
                {receiptBooking.currency !== 'MMK' && (
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">{t('fxSnapshot')}</span>
                    <p className="font-mono text-slate-800 tabular-nums dark:text-slate-200">
                      1 {receiptBooking.currency} = {receiptBooking.mmkFxRateSnapshot} MMK
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                {receiptBooking.items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-2">
                    <span className="text-slate-700 dark:text-slate-300">
                      {item.itemType} ({item.quantity} {item.unit})
                    </span>
                    {isPricingConfirmed(receiptBooking) ? (
                      <span className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                        {formatMoney(item.lineTotal, receiptBooking.currency)}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        {t('pendingScaleShort')}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {isPricingConfirmed(receiptBooking) ? (
                <div className="space-y-1 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  {receiptBooking.confirmedWeightKg !== undefined && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                      <span>{t('confirmedWeightLabel')}</span>
                      <span className="font-mono font-bold tabular-nums">
                        {receiptBooking.confirmedWeightKg} kg
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <span>{t('subtotalLabel')}</span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(receiptBooking.subtotalAmount ?? receiptBooking.subtotal, receiptBooking.currency)}
                    </span>
                  </div>
                  {(receiptBooking.tierDiscountAmount ?? 0) > 0 && (
                    <div className="flex justify-between text-[#0A7EA4] dark:text-sky-300">
                      <span>
                        {t('tierDiscountLine', {
                          tier: 'Member',
                          percent: receiptBooking.tierDiscountPercent ?? 0,
                        })}
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        -{formatMoney(receiptBooking.tierDiscountAmount ?? 0, receiptBooking.currency)}
                      </span>
                    </div>
                  )}
                  {receiptBooking.promoCodeUsed && (receiptBooking.promoDiscountAmount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                      <span>{t('promoDiscountLine', { code: receiptBooking.promoCodeUsed })}</span>
                      <span className="font-mono font-bold tabular-nums">
                        -{formatMoney(receiptBooking.promoDiscountAmount ?? 0, receiptBooking.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1 text-sm font-extrabold text-[#0B3C5D] dark:text-white">
                    <span>{t('confirmedDueLabel')}</span>
                    <span className="font-mono text-[#F26430] tabular-nums dark:text-[#FF8C3B]">
                      {formatMoney(receiptBooking.finalTotalAmount ?? receiptBooking.totalAmount, receiptBooking.currency)}
                    </span>
                  </div>
                  {receiptBooking.currency !== 'MMK' && (
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{t('mmkEquivSnapshot')}</span>
                      <span className="font-mono tabular-nums">
                        {formatMoney(receiptBooking.totalMmkSnapshot, 'MMK')}
                      </span>
                    </div>
                  )}
                  {receiptBooking.pointsAwarded && (receiptBooking.pointsEarned ?? 0) > 0 && (
                    <div className="flex justify-between pt-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      <span>{t('pointsEarnedLabel')}</span>
                      <span className="font-mono tabular-nums">
                        +{receiptBooking.pointsEarned} {t('loyaltyPointsUnit')}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {((receiptBooking.tierDiscountAmount ?? 0) > 0 || receiptBooking.promoCodeUsed) && (
                    <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-[11px] dark:border-slate-700 dark:bg-[#091A2A]">
                      {(receiptBooking.tierDiscountAmount ?? 0) > 0 && (
                        <div className="flex justify-between text-[#0A7EA4] dark:text-sky-300">
                          <span>
                            {t('tierDiscountLine', {
                              tier: 'Member',
                              percent: receiptBooking.tierDiscountPercent ?? 0,
                            })}
                          </span>
                          <span className="font-mono font-bold tabular-nums">
                            -{formatMoney(receiptBooking.tierDiscountAmount ?? 0, receiptBooking.currency)}
                          </span>
                        </div>
                      )}
                      {receiptBooking.promoCodeUsed && (
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                          <span>{t('promoDiscountLine', { code: receiptBooking.promoCodeUsed })}</span>
                          <span className="font-mono font-bold tabular-nums">
                            -{formatMoney(receiptBooking.promoDiscountAmount ?? 0, receiptBooking.currency)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/75 p-2.5 text-[11px] text-amber-900 dark:border-amber-500/25 dark:bg-amber-950/30 dark:text-amber-200">
                    <p className="font-bold">{t('awaitingWeightPriceTitle')}</p>
                    <p className="mt-0.5">{t('awaitingWeightPriceBody')}</p>
                  </div>
                </div>
              )}

              <div className="border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <p className="font-bold text-[#0B3C5D] dark:text-slate-100">{t('auditEvents')}</p>
                <ul className="mt-1.5 space-y-1.5">
                  {receiptBooking.timeline.map((ev, i) => (
                    <li key={i} className="flex justify-between gap-2 text-[11px]">
                      <span className="text-slate-700 dark:text-slate-300">
                        {packageStatusLabel(ev.status)} — {ev.location}
                      </span>
                      <span className="shrink-0 font-mono text-slate-400 tabular-nums dark:text-slate-500">
                        {formatShortDate(ev.timestamp)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
