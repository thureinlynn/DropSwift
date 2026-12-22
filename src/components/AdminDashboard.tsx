import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Edit3,
  LayoutDashboard,
  Lock,
  LogOut,
  PackageCheck,
  PlaneTakeoff,
  Plus,
  Send,
  ShieldCheck,
  ShieldPlus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DROPSWIFT_LOGO_PATH } from '../data/seed';
import { useI18n } from '../i18n/translations';
import type {
  CurrencyCode,
  Facility,
  PackageBooking,
  PackageItem,
  PackageStatus,
  RateCardItem,
  RegionCode,
  ShipmentTrip,
} from '../types/domain';
import {
  calculatePackageItemLineTotal,
  formatShortDate,
  STATUS_SEQUENCE,
} from '../utils/cargoLogic';
import { formatMoney, SUPPORTED_NATIVE_CURRENCIES } from '../utils/currency';
import { Avatar } from './Avatar';

type AdminTab = 'overview' | 'facilities' | 'trips' | 'bookings' | 'admins';

interface AdminDashboardProps {
  onExit: () => void;
}

const REGION_OPTIONS: RegionCode[] = ['US', 'EU', 'JP', 'KR', 'SG', 'CN', 'TH'];

function AdminConsoleLogin({ onExit }: { onExit: () => void }) {
  const { currentUser, signInWithEmail, signInAsDemoAdmin, signOut } = useApp();
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await signInWithEmail(email, password);
      if (!result.ok) {
        setError(result.error || t('errInvalidCredentials'));
        return;
      }
      if (result.user?.role !== 'admin') {
        await signOut();
        setError(t('errNotAdmin'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoAdmin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await signInAsDemoAdmin();
      if (!res.ok) {
        setError(res.error || t('errDemoAdminUnavailable'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="desktop-air-grid flex min-h-screen flex-col items-center justify-center px-4 py-8">
      <div className="animate-card-in w-full max-w-md overflow-hidden rounded-[28px] border border-[#0B3C5D]/12 bg-white shadow-[0_18px_46px_rgba(11,60,93,0.12)] dark:border-sky-300/15 dark:bg-[#0D2134] dark:shadow-none">
        <div className="bg-gradient-to-r from-[#072942] via-[#0B3C5D] to-[#0A7EA4] px-6 py-5 text-white">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-xs">
                <img
                  src={DROPSWIFT_LOGO_PATH}
                  alt="DropSwift"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7DD3FC]">
                  {t('operationsPortal')}
                </p>
                <h1 className="font-display text-xl font-extrabold text-white">
                  Drop<span className="text-[#FF8C3B]">Swift</span> {t('adminConsoleTitle')}
                </h1>
              </div>
            </div>
            <Lock className="h-5 w-5 text-[#FF8C3B]" aria-hidden="true" />
          </div>
        </div>

        <div className="space-y-4 p-6">
          {currentUser && currentUser.role !== 'admin' && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
              <p className="font-semibold">
                {t('signedInCustomerNotice')} <span className="font-mono">{currentUser.email}</span>.
              </p>
              <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                {t('signInAdminPrompt')}
              </p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="pressable mt-2 inline-flex items-center gap-1 font-bold text-[#0B3C5D] underline underline-offset-2 dark:text-[#7DD3FC]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                {t('signOutCustomerBtn')}
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="admin-login-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('adminEmail')}
              </label>
              <input
                id="admin-login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@dropswift.co"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]"
              />
            </div>

            <div>
              <label htmlFor="admin-login-pw" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('password')}
              </label>
              <input
                id="admin-login-pw"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('enterAdminPassword')}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0A7EA4] focus:outline-none focus:ring-2 focus:ring-[#0A7EA4]/15 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="pressable min-h-[46px] w-full rounded-xl bg-[#0B3C5D] text-sm font-bold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
            >
              {submitting ? t('signingIn') : t('signInAdminBtn')}
            </button>
          </form>

          <div className="border-t border-slate-100 pt-4 dark:border-sky-300/10">
            <button
              type="button"
              disabled={submitting}
              onClick={handleDemoAdmin}
              className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#FFF1EB] px-4 text-xs font-bold text-[#F26430] ring-1 ring-[#F26430]/25 hover:bg-[#F26430] hover:text-white disabled:opacity-60 dark:bg-[#2A1B17] dark:text-[#FF8C3B] dark:ring-[#FF8C3B]/30 dark:hover:bg-[#F26430] dark:hover:text-white"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {t('testDemoAdmin')}
            </button>
          </div>

          <button
            type="button"
            onClick={onExit}
            className="pressable flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 hover:text-[#0B3C5D] dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('backToCustomerApp')}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminDashboard({ onExit }: AdminDashboardProps) {
  const {
    currentUser,
    state,
    sortedTrips,
    facilitiesById,
    saveFacility,
    saveTrip,
    updateBookingDetails,
    updatePackageStatus,
    bulkDispatchTrip,
    createAdminAccount,
  } = useApp();
  const { t, tripStatusLabel, packageStatusLabel } = useI18n();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Editors
  const [editingFacility, setEditingFacility] = useState<Facility | null>(null);
  const [editingTrip, setEditingTrip] = useState<ShipmentTrip | null>(null);
  const [editingBooking, setEditingBooking] = useState<PackageBooking | null>(null);
  const [statusUpdateTarget, setStatusUpdateTarget] = useState<PackageBooking | null>(null);
  const [statusValue, setStatusValue] = useState<PackageStatus>('received');
  const [statusLocation, setStatusLocation] = useState('');
  const [statusNote, setStatusNote] = useState('');

  // Filters
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'all' | PackageStatus>('all');

  // New Admin form
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPhone, setAdminPhone] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminError, setAdminError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((curr) => (curr === msg ? null : curr)), 3200);
  };

  const metrics = useMemo(() => {
    const activeTrips = state.trips.filter((tItem) => tItem.status !== 'departed').length;
    const bookedCount = state.bookings.filter((b) => b.status === 'booked').length;
    const receivedCount = state.bookings.filter((b) => b.status === 'received').length;
    const inTransitCount = state.bookings.filter((b) => b.status === 'in_transit').length;
    return { activeTrips, bookedCount, receivedCount, inTransitCount };
  }, [state.bookings, state.trips]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return state.bookings
      .filter((b) => (bookingStatusFilter === 'all' ? true : b.status === bookingStatusFilter))
      .filter((b) => {
        if (!q) return true;
        return (
          b.trackingCode.toLowerCase().includes(q) ||
          b.recipientName.toLowerCase().includes(q) ||
          b.recipientPhone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [bookingSearch, bookingStatusFilter, state.bookings]);

  if (!currentUser || currentUser.role !== 'admin') {
    return <AdminConsoleLogin onExit={onExit} />;
  }

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: t('adminOverview'), icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> },
    { id: 'facilities', label: t('adminFacilities'), icon: <Building2 className="h-4 w-4" aria-hidden="true" /> },
    { id: 'trips', label: t('adminTrips'), icon: <PlaneTakeoff className="h-4 w-4" aria-hidden="true" /> },
    { id: 'bookings', label: t('adminBookings'), icon: <PackageCheck className="h-4 w-4" aria-hidden="true" /> },
    { id: 'admins', label: t('adminAdmins'), icon: <ShieldPlus className="h-4 w-4" aria-hidden="true" /> },
  ];

  const handleBulkDispatch = (trip: ShipmentTrip) => {
    const result = bulkDispatchTrip(trip.id);
    if (!result) return;
    showToast(
      `Trip ${result.tripCode} marked departed. ${result.dispatchedCount} received ${
        result.dispatchedCount === 1 ? 'package' : 'packages'
      } moved to In Transit.`,
    );
  };

  const openNewFacility = () => {
    setEditingFacility({
      id: `fac-${Date.now()}`,
      code: '',
      region: 'TH',
      name: '',
      city: '',
      country: '',
      currency: 'USD',
      mmkFxRate: 4450,
      facilityAddress: '',
      pickupAddress: '',
      phone: '',
      viber: '',
      whatsapp: '',
      operatingHours: 'Mon–Sat · 09:00–18:00',
    });
  };

  const openNewTrip = () => {
    const firstFacility = state.facilities[0];
    setEditingTrip({
      id: `trip-${Date.now()}`,
      tripCode: '',
      facilityId: firstFacility?.id || '',
      originCity: firstFacility?.city || '',
      destinationCity: 'Yangon',
      departureDate: '2027-01-12T06:00:00Z',
      cutoffDate: '2027-01-11T12:00:00Z',
      estimatedDurationDays: '2–4 days',
      airline: '',
      status: 'scheduled',
      rateCard: [
        { id: `r-${Date.now()}`, itemType: 'General Cargo', unit: 'kg', rate: 10, minCharge: 10 },
      ],
    });
  };

  const handleCreateAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    const res = createAdminAccount({
      name: adminName,
      email: adminEmail,
      phone: adminPhone,
      password: adminPassword,
    });
    if (!res.ok) {
      setAdminError(res.error || 'Could not create admin account.');
      return;
    }
    setAdminName('');
    setAdminEmail('');
    setAdminPhone('');
    setAdminPassword('');
    showToast(`Created admin account for ${res.user?.email}.`);
  };

  const inputBaseClass =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]';

  return (
    <div className="desktop-air-grid min-h-screen lg:flex">
      {/* Desktop Deep Ocean Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:bg-[#0B3C5D] lg:text-white dark:lg:border-r dark:lg:border-sky-300/10 dark:lg:bg-[#091826]">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white p-1 shadow-xs">
            <img
              src={DROPSWIFT_LOGO_PATH}
              alt="DropSwift"
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <p className="font-display text-base font-extrabold leading-tight">
              Drop<span className="text-[#FF8C3B]">Swift</span>
            </p>
            <p className="text-[11px] font-medium text-sky-200/80">{t('operationsConsole')}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-3" aria-label="Admin navigation">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`pressable flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#F26430] text-white shadow-sm'
                    : 'text-sky-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={onExit}
            className="pressable flex min-h-[42px] w-full items-center gap-2 rounded-xl px-3.5 text-sm font-semibold text-sky-100 hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('backToCustomerApp')}
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 dark:border-sky-300/10 dark:bg-[#0B1C2D] lg:h-16 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onExit}
              aria-label="Back to customer app"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10 lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h1 className="truncate text-base font-bold text-slate-900 dark:text-slate-100 lg:text-lg">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <Avatar
              name={currentUser.name}
              seed={currentUser.avatarSeed}
              avatarUrl={currentUser.avatarUrl}
              presetIndex={currentUser.avatarPresetIndex}
              size={34}
            />
            <span className="hidden text-sm font-medium text-slate-700 dark:text-slate-200 sm:inline">
              {currentUser.name}
            </span>
          </div>
        </header>

        {/* Mobile horizontal nav */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2 dark:border-sky-300/10 dark:bg-[#0B1C2D] lg:hidden">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`pressable flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-bold ${
                  active
                    ? 'bg-[#F26430] text-white'
                    : 'bg-[#E9F5FA] text-[#0B3C5D] dark:bg-[#132E47] dark:text-[#BAE6FD]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Toast */}
        {toastMessage && (
          <div
            role="status"
            className="mx-4 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200 lg:mx-6"
          >
            {toastMessage}
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 lg:p-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
                {[
                  { label: t('activeTrips'), value: metrics.activeTrips, accent: 'border-t-[#0B3C5D] dark:border-t-[#38BDF8]', num: 'text-[#0B3C5D] dark:text-[#7DD3FC]' },
                  { label: t('awaitingDropoff'), value: metrics.bookedCount, accent: 'border-t-[#0A7EA4]', num: 'text-[#0A7EA4] dark:text-[#38BDF8]' },
                  { label: t('receivedReady'), value: metrics.receivedCount, accent: 'border-t-[#F26430]', num: 'text-[#F26430] dark:text-[#FF8C3B]' },
                  { label: t('inTransit'), value: metrics.inTransitCount, accent: 'border-t-emerald-600', num: 'text-emerald-700 dark:text-emerald-400' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className={`rounded-2xl border border-[#0B3C5D]/10 border-t-4 ${stat.accent} bg-white p-4 shadow-[0_4px_14px_rgba(11,60,93,0.04)] dark:border-sky-300/15 dark:bg-[#0D2134] dark:shadow-none`}
                  >
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">{stat.label}</p>
                    <p className={`mt-1.5 font-mono text-3xl font-bold tabular-nums ${stat.num}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <section className="rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 dark:border-sky-300/10 lg:px-5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t('readyForBulkDispatch')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('trips')}
                    className="text-xs font-semibold text-[#0B3C5D] hover:underline dark:text-[#7DD3FC]"
                  >
                    {t('manageAllTrips')}
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-sky-300/10">
                  {sortedTrips
                    .filter((tripItem) => tripItem.status !== 'departed')
                    .slice(0, 5)
                    .map((trip) => {
                      const receivedCount = state.bookings.filter(
                        (b) => b.tripId === trip.id && b.status === 'received',
                      ).length;
                      return (
                        <div
                          key={trip.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 lg:px-5"
                        >
                          <div>
                            <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                              {trip.tripCode} · {trip.originCity} → {trip.destinationCity}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {t('departsPrefix')} {formatShortDate(trip.departureDate)} ·{' '}
                              {t('receivedPackagesCount', { count: receivedCount })}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleBulkDispatch(trip)}
                            className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white shadow-xs hover:bg-[#DC501F]"
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('bulkDispatch')}
                          </button>
                        </div>
                      );
                    })}
                </div>
              </section>
            </div>
          )}

          {/* FACILITIES */}
          {activeTab === 'facilities' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {t('globalHubsConfigured', { count: state.facilities.length })}
                </p>
                <button
                  type="button"
                  onClick={openNewFacility}
                  className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white hover:bg-[#DC501F]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('addFacility')}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {state.facilities.map((fac) => (
                  <article
                    key={fac.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-medium text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                          {fac.code} · {fac.currency} · 1 = {fac.mmkFxRate} MMK
                        </p>
                        <h3 className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">{fac.name}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {fac.city}, {fac.country}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingFacility({ ...fac })}
                        aria-label={`Edit ${fac.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-300 dark:hover:bg-white/10"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="mt-3 space-y-1 border-t border-slate-100 pt-2.5 text-xs text-slate-600 dark:border-sky-300/10 dark:text-slate-300">
                      <p><strong>{t('hubLabel')}</strong> {fac.facilityAddress}</p>
                      <p><strong>{t('pickupLabel')}</strong> {fac.pickupAddress}</p>
                      <p className="font-mono tabular-nums">{fac.phone}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* TRIPS & BULK DISPATCH */}
          {activeTab === 'trips' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {t('shipmentTripsNearest', { count: sortedTrips.length })}
                </p>
                <button
                  type="button"
                  onClick={openNewTrip}
                  className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white hover:bg-[#DC501F]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('addTrip')}
                </button>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
                    <tr>
                      <th className="px-4 py-3">{t('colTripRoute')}</th>
                      <th className="px-4 py-3">{t('colDeparture')}</th>
                      <th className="px-4 py-3">{t('colStatus')}</th>
                      <th className="px-4 py-3 text-right">{t('colReceived')}</th>
                      <th className="px-4 py-3 text-right">{t('colActions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-sky-300/10">
                    {sortedTrips.map((trip) => {
                      const fac = facilitiesById[trip.facilityId];
                      const receivedCount = state.bookings.filter(
                        (b) => b.tripId === trip.id && b.status === 'received',
                      ).length;
                      return (
                        <tr key={trip.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                          <td className="px-4 py-3">
                            <p className="font-mono text-xs font-semibold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                              {trip.tripCode}
                            </p>
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                              {trip.originCity} → {trip.destinationCity}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {fac?.currency} · {t('rateItemsCount', { count: trip.rateCard.length })}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums dark:text-slate-300">
                            {formatShortDate(trip.departureDate)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {tripStatusLabel(trip.status)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {receivedCount}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingTrip({
                                    ...trip,
                                    rateCard: trip.rateCard.map((r) => ({ ...r })),
                                  })
                                }
                                className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
                              >
                                {t('edit')}
                              </button>
                              <button
                                type="button"
                                disabled={trip.status === 'departed' && receivedCount === 0}
                                onClick={() => handleBulkDispatch(trip)}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#F26430] px-2.5 text-xs font-bold text-white hover:bg-[#DC501F] disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-700 dark:disabled:text-slate-400"
                              >
                                <Send className="h-3 w-3" aria-hidden="true" />
                                {t('bulkDispatch')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BOOKINGS */}
          {activeTab === 'bookings' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="search"
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  placeholder={t('searchBookingsPlaceholder')}
                  className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8] sm:max-w-xs"
                />
                <select
                  aria-label="Filter bookings by status"
                  value={bookingStatusFilter}
                  onChange={(e) => setBookingStatusFilter(e.target.value as 'all' | PackageStatus)}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100 dark:focus:border-[#38BDF8]"
                >
                  <option value="all">{t('allStatuses')}</option>
                  {STATUS_SEQUENCE.map((st) => (
                    <option key={st} value={st}>
                      {packageStatusLabel(st)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
                <table className="w-full min-w-[740px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#112A42] dark:text-slate-300">
                    <tr>
                      <th className="px-4 py-3">{t('colTrackingTrip')}</th>
                      <th className="px-4 py-3">{t('colRecipient')}</th>
                      <th className="px-4 py-3 text-right">{t('colTotal')}</th>
                      <th className="px-4 py-3">{t('colStatus')}</th>
                      <th className="px-4 py-3 text-right">{t('colActions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-sky-300/10">
                    {filteredBookings.map((booking) => {
                      const trip = state.trips.find((tr) => tr.id === booking.tripId);
                      return (
                        <tr key={booking.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                          <td className="px-4 py-3">
                            <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                              {booking.trackingCode}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {trip?.tripCode || '—'} · {booking.items.length}{' '}
                              {booking.items.length === 1 ? t('itemSingle') : t('itemPlural')}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900 dark:text-slate-100">{booking.recipientName}</p>
                            <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                              {booking.recipientPhone}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-sm font-semibold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                            {formatMoney(booking.totalAmount, booking.currency)}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {packageStatusLabel(booking.status)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingBooking({
                                    ...booking,
                                    items: booking.items.map((i) => ({ ...i })),
                                  })
                                }
                                className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
                              >
                                {t('editItems')}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setStatusUpdateTarget(booking);
                                  setStatusValue(booking.status === 'booked' ? 'received' : booking.status);
                                  setStatusLocation(facilitiesById[booking.facilityId]?.name || '');
                                  setStatusNote('');
                                }}
                                className="min-h-[34px] rounded-lg bg-[#0B3C5D] px-2.5 text-xs font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                              >
                                {t('updateStatus')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ADMINS */}
          {activeTab === 'admins' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:p-5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('createAdminAccount')}
                </h2>
                <form onSubmit={handleCreateAdmin} className="mt-4 space-y-3">
                  <div>
                    <label htmlFor="adm-name" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t('fullName')}
                    </label>
                    <input
                      id="adm-name"
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className={inputBaseClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-email" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t('emailAddress')}
                    </label>
                    <input
                      id="adm-email"
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      className={inputBaseClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-phone" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t('phoneLabel')}
                    </label>
                    <input
                      id="adm-phone"
                      type="tel"
                      value={adminPhone}
                      onChange={(e) => setAdminPhone(e.target.value)}
                      className={inputBaseClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="adm-pass" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {t('temporaryPassword')}
                    </label>
                    <input
                      id="adm-pass"
                      type="password"
                      required
                      minLength={6}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      className={inputBaseClass}
                    />
                  </div>
                  {adminError && (
                    <p
                      role="alert"
                      className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300"
                    >
                      {adminError}
                    </p>
                  )}
                  <button
                    type="submit"
                    className="pressable min-h-[44px] w-full rounded-xl bg-[#0B3C5D] text-sm font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                  >
                    {t('createAdminBtn')}
                  </button>
                </form>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:p-5">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t('allAccounts')} ({state.users.length})
                </h2>
                <div className="mt-3 divide-y divide-slate-100 dark:divide-sky-300/10">
                  {state.users.map((u) => (
                    <div key={u.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar
                          name={u.name}
                          seed={u.avatarSeed}
                          avatarUrl={u.avatarUrl}
                          presetIndex={u.avatarPresetIndex}
                          size={38}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{u.name}</p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-semibold ${
                          u.role === 'admin'
                            ? 'text-[#0B3C5D] dark:text-[#7DD3FC]'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {u.role === 'admin' ? t('adminRoleBadge') : t('userRoleBadge')}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Facility Editor Modal */}
      {editingFacility && (
        <FacilityEditorModal
          facility={editingFacility}
          onClose={() => setEditingFacility(null)}
          onSave={(fac) => {
            saveFacility(fac);
            setEditingFacility(null);
            showToast(`Saved facility ${fac.name}.`);
          }}
        />
      )}

      {/* Trip Editor Modal */}
      {editingTrip && (
        <TripEditorModal
          trip={editingTrip}
          facilities={state.facilities}
          onClose={() => setEditingTrip(null)}
          onSave={(trip) => {
            saveTrip(trip);
            setEditingTrip(null);
            showToast(`Saved trip ${trip.tripCode}.`);
          }}
        />
      )}

      {/* Booking Items Editor Modal */}
      {editingBooking && (
        <BookingItemsEditorModal
          booking={editingBooking}
          onClose={() => setEditingBooking(null)}
          onSave={(patch) => {
            updateBookingDetails(editingBooking.id, patch);
            setEditingBooking(null);
            showToast(`Updated booking ${editingBooking.trackingCode}.`);
          }}
        />
      )}

      {/* Update Package Status Modal */}
      {statusUpdateTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
          role="dialog"
          aria-modal="true"
          onClick={() => setStatusUpdateTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  {statusUpdateTarget.trackingCode}
                </p>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {t('updateTrackingStatus')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setStatusUpdateTarget(null)}
                aria-label="Close status update dialog"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="upd-status" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('newStatus')}
                </label>
                <select
                  id="upd-status"
                  value={statusValue}
                  onChange={(e) => setStatusValue(e.target.value as PackageStatus)}
                  className={inputBaseClass}
                >
                  {STATUS_SEQUENCE.map((st) => (
                    <option key={st} value={st}>
                      {packageStatusLabel(st)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="upd-loc" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('locationLabel')}
                </label>
                <input
                  id="upd-loc"
                  type="text"
                  value={statusLocation}
                  onChange={(e) => setStatusLocation(e.target.value)}
                  className={inputBaseClass}
                />
              </div>
              <div>
                <label htmlFor="upd-note" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('statusNoteOptional')}
                </label>
                <input
                  id="upd-note"
                  type="text"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder={t('statusNotePlaceholder')}
                  className={inputBaseClass}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  updatePackageStatus(statusUpdateTarget.id, statusValue, statusLocation, statusNote);
                  showToast(`${statusUpdateTarget.trackingCode} updated to ${packageStatusLabel(statusValue)}.`);
                  setStatusUpdateTarget(null);
                }}
                className="pressable min-h-[44px] w-full rounded-xl bg-[#0B3C5D] text-sm font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
              >
                {t('saveStatus')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FacilityEditorModal({
  facility,
  onClose,
  onSave,
}: {
  facility: Facility;
  onClose: () => void;
  onSave: (fac: Facility) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Facility>(facility);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim() || !draft.code.trim()) return;
    onSave(draft);
  };

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {facility.name ? `${t('editFacilityPrefix')} ${facility.code}` : t('newFacility')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close facility editor"
            className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('facilityCode')}</label>
            <input
              required
              value={draft.code}
              onChange={(e) => setDraft({ ...draft, code: e.target.value })}
              className={fieldCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('facilityRegion')}</label>
            <select
              value={draft.region}
              onChange={(e) => setDraft({ ...draft, region: e.target.value as RegionCode })}
              className={fieldCls}
            >
              {REGION_OPTIONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('facilityName')}</label>
          <input
            required
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className={fieldCls}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('cityLabel')}</label>
            <input
              required
              value={draft.city}
              onChange={(e) => setDraft({ ...draft, city: e.target.value })}
              className={fieldCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('countryLabel')}</label>
            <input
              required
              value={draft.country}
              onChange={(e) => setDraft({ ...draft, country: e.target.value })}
              className={fieldCls}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('nativeCurrency')}</label>
            <select
              value={draft.currency}
              onChange={(e) => setDraft({ ...draft, currency: e.target.value as Exclude<CurrencyCode, 'MMK'> })}
              className={`${fieldCls} font-mono`}
            >
              {SUPPORTED_NATIVE_CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('mmkFxRateLabel')}</label>
            <input
              type="number"
              step="0.01"
              required
              value={draft.mmkFxRate}
              onChange={(e) => setDraft({ ...draft, mmkFxRate: parseFloat(e.target.value) || 0 })}
              className={`${fieldCls} font-mono tabular-nums`}
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('facilityAddressLabel')}</label>
          <input
            value={draft.facilityAddress}
            onChange={(e) => setDraft({ ...draft, facilityAddress: e.target.value })}
            className={fieldCls}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('pickupAddressLabel')}</label>
          <input
            value={draft.pickupAddress}
            onChange={(e) => setDraft({ ...draft, pickupAddress: e.target.value })}
            className={fieldCls}
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('phoneLabel')}</label>
            <input
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('viberLabel')}</label>
            <input
              value={draft.viber}
              onChange={(e) => setDraft({ ...draft, viber: e.target.value })}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('whatsappLabel')}</label>
            <input
              value={draft.whatsapp}
              onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            />
          </div>
        </div>
        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            className="min-h-[42px] flex-1 rounded-xl bg-[#0B3C5D] text-sm font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            {t('saveFacility')}
          </button>
        </div>
      </form>
    </div>
  );
}

function TripEditorModal({
  trip,
  facilities,
  onClose,
  onSave,
}: {
  trip: ShipmentTrip;
  facilities: Facility[];
  onClose: () => void;
  onSave: (trip: ShipmentTrip) => void;
}) {
  const { t, tripStatusLabel } = useI18n();
  const [draft, setDraft] = useState<ShipmentTrip>(trip);

  const updateRate = (index: number, patch: Partial<RateCardItem>) => {
    setDraft((prev) => ({
      ...prev,
      rateCard: prev.rateCard.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    }));
  };

  const addRate = () => {
    setDraft((prev) => ({
      ...prev,
      rateCard: [
        ...prev.rateCard,
        { id: `r-${Date.now()}`, itemType: 'New Category', unit: 'kg', rate: 10 },
      ],
    }));
  };

  const removeRate = (index: number) => {
    setDraft((prev) => ({
      ...prev,
      rateCard: prev.rateCard.length > 1 ? prev.rateCard.filter((_, i) => i !== index) : prev.rateCard,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.tripCode.trim() || !draft.facilityId) return;
    const fac = facilities.find((f) => f.id === draft.facilityId);
    onSave({
      ...draft,
      originCity: draft.originCity.trim() || fac?.city || 'Origin',
    });
  };

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="max-h-[90vh] w-full max-w-xl space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {trip.tripCode ? `${t('editTripPrefix')} ${trip.tripCode}` : t('newShipmentTrip')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trip editor"
            className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('tripCodeLabel')}</label>
            <input
              required
              value={draft.tripCode}
              onChange={(e) => setDraft({ ...draft, tripCode: e.target.value })}
              placeholder="e.g. SIN-2701B"
              className={`${fieldCls} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('facilityLabel')}</label>
            <select
              value={draft.facilityId}
              onChange={(e) => {
                const fac = facilities.find((f) => f.id === e.target.value);
                setDraft({
                  ...draft,
                  facilityId: e.target.value,
                  originCity: fac?.city || draft.originCity,
                });
              }}
              className={fieldCls}
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.currency})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('departureDateLabel')}</label>
            <input
              type="date"
              required
              value={draft.departureDate.slice(0, 10)}
              onChange={(e) =>
                setDraft({ ...draft, departureDate: `${e.target.value}T06:00:00Z` })
              }
              className={`${fieldCls} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('estDurationLabel')}</label>
            <input
              value={draft.estimatedDurationDays}
              onChange={(e) => setDraft({ ...draft, estimatedDurationDays: e.target.value })}
              placeholder="e.g. 2–3 days"
              className={fieldCls}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('airlineLabel')}</label>
            <input
              value={draft.airline}
              onChange={(e) => setDraft({ ...draft, airline: e.target.value })}
              className={fieldCls}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('colStatus')}</label>
            <select
              value={draft.status}
              onChange={(e) => setDraft({ ...draft, status: e.target.value as ShipmentTrip['status'] })}
              className={fieldCls}
            >
              <option value="scheduled">{tripStatusLabel('scheduled')}</option>
              <option value="boarding">{tripStatusLabel('boarding')}</option>
              <option value="departed">{tripStatusLabel('departed')}</option>
              <option value="arrived">{tripStatusLabel('arrived')}</option>
            </select>
          </div>
        </div>

        {/* Rate card items */}
        <div className="border-t border-slate-100 pt-3 dark:border-sky-300/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">{t('rateCardItemsLabel')}</span>
            <button
              type="button"
              onClick={addRate}
              className="text-xs font-semibold text-[#0B3C5D] hover:underline dark:text-[#7DD3FC]"
            >
              {t('addRateRow')}
            </button>
          </div>
          <div className="mt-2 space-y-2">
            {draft.rateCard.map((rate, i) => (
              <div key={rate.id} className="grid grid-cols-12 items-center gap-2">
                <input
                  className="col-span-6 min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  value={rate.itemType}
                  onChange={(e) => updateRate(i, { itemType: e.target.value })}
                  placeholder="Item type"
                />
                <select
                  className="col-span-2 min-h-[38px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  value={rate.unit}
                  onChange={(e) => updateRate(i, { unit: e.target.value as RateCardItem['unit'] })}
                >
                  <option value="kg">kg</option>
                  <option value="piece">pc</option>
                  <option value="box">box</option>
                </select>
                <input
                  type="number"
                  step="0.5"
                  className="col-span-3 min-h-[38px] rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  value={rate.rate}
                  onChange={(e) => updateRate(i, { rate: parseFloat(e.target.value) || 0 })}
                />
                <button
                  type="button"
                  onClick={() => removeRate(i)}
                  aria-label="Remove rate row"
                  className="col-span-1 flex h-8 w-8 items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            className="min-h-[42px] flex-1 rounded-xl bg-[#0B3C5D] text-sm font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            {t('saveTrip')}
          </button>
        </div>
      </form>
    </div>
  );
}

function BookingItemsEditorModal({
  booking,
  onClose,
  onSave,
}: {
  booking: PackageBooking;
  onClose: () => void;
  onSave: (patch: {
    recipientName: string;
    recipientPhone: string;
    deliveryNotes?: string;
    items: PackageItem[];
  }) => void;
}) {
  const { t } = useI18n();
  const [recipientName, setRecipientName] = useState(booking.recipientName);
  const [recipientPhone, setRecipientPhone] = useState(booking.recipientPhone);
  const [deliveryNotes, setDeliveryNotes] = useState(booking.deliveryNotes || '');
  const [items, setItems] = useState<PackageItem[]>(booking.items);

  const updateItem = (idx: number, patch: Partial<PackageItem>) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        merged.lineTotal = calculatePackageItemLineTotal(
          {
            id: merged.rateCardItemId,
            itemType: merged.itemType,
            unit: merged.unit,
            rate: merged.unitRate,
          },
          merged.quantity,
        );
        return merged;
      }),
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 dark:bg-black/70"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{booking.trackingCode}</p>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('editBookingItems')}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking editor"
            className="p-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('colRecipient')}</label>
            <input
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('phoneLabel')}</label>
            <input
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-sky-300/10">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {t('lineItemsLabel')} ({booking.currency})
          </p>
          {items.map((item, idx) => (
            <div key={item.id} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-sky-300/15 dark:bg-[#112A42]">
              <input
                value={item.itemType}
                onChange={(e) => updateItem(idx, { itemType: e.target.value })}
                className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
              />
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                    {t('qtyLabel', { unit: item.unit })}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    value={item.quantity}
                    onChange={(e) => updateItem(idx, { quantity: parseFloat(e.target.value) || 0 })}
                    className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">{t('unitRateLabel')}</label>
                  <input
                    type="number"
                    step="0.5"
                    value={item.unitRate}
                    onChange={(e) => updateItem(idx, { unitRate: parseFloat(e.target.value) || 0 })}
                    className="min-h-[36px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 dark:text-slate-400">{t('colTotal')}</label>
                  <p className="flex min-h-[36px] items-center font-mono text-xs font-bold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                    {formatMoney(item.lineTotal, booking.currency)}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('notesLabel')}</label>
          <textarea
            rows={2}
            value={deliveryNotes}
            onChange={(e) => setDeliveryNotes(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
          />
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => onSave({ recipientName, recipientPhone, deliveryNotes, items })}
            className="min-h-[42px] flex-1 rounded-xl bg-[#0B3C5D] text-sm font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            {t('saveChanges')}
          </button>
        </div>
      </div>
    </div>
  );
}
