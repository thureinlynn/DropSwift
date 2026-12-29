import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Edit3,
  Gift,
  Info,
  LayoutDashboard,
  Lock,
  LogOut,
  PackageCheck,
  PlaneTakeoff,
  Plus,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import { BrandLogo } from './BrandLogo';
import { CopyButton } from './CopyButton';
import { CountryFlag } from './CountryFlag';
import { ModalPortal } from './ModalPortal';
import { BookingItemsEditorModal } from './BookingItemsEditorModal';
import { AdminOverviewPanel } from './AdminOverviewPanel';
import { AiAssistantDrawer } from './AiAssistantDrawer';
import { AdminPosFinanceView } from './admin/AdminPosFinanceView';
import { AdminProxyBookingModal } from './admin/AdminProxyBookingModal';
import { AdminDataBackupModal } from './admin/AdminDataBackupModal';
import { AdminNotificationBell } from './admin/AdminNotificationBell';
import { AdminRewardsPromosPanel } from './admin/AdminRewardsPromosPanel';
import { FirestoreRulesSyncBanner } from './admin/FirestoreRulesSyncBanner';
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
  buildDuplicatedTripDraft,
  buildStandardAddressFormat,
  calculateBookingTotals,
  calculatePackageItemLineTotal,
  calculateTotalWeightKg,
  computeDefaultCutoffDate,
  formatShortDate,
  generateUniqueTripCode,
  getIsoForDateKey,
  getTripLifecycleAction,
  groupBookingsByTrip,
  isPricingConfirmed,
  isTripClosed,
  joinAddressLines,
  paginateItems,
  resolveEffectiveTripStatus,
  splitAccountsByRole,
  splitAddressLines,
  STATUS_SEQUENCE,
  type StatusPricingConfirmation,
} from '../utils/cargoLogic';
import { FormattedAddress, FormattedAddressGuide } from './FormattedAddress';
import {
  CURRENCY_META,
  DEFAULT_FX_TO_MMK,
  formatMoney,
  getCurrencyForRegion,
} from '../utils/currency';
import { calculateBookingDiscounts } from '../utils/loyalty';
import { Avatar } from './Avatar';

type AdminTab = 'overview' | 'pos' | 'facilities' | 'trips' | 'bookings' | 'rewards' | 'admins';
const ADMIN_PAGE_SIZE = 20;

interface AdminDashboardProps {
  onExit: () => void;
}

const REGION_OPTIONS: RegionCode[] = ['US', 'EU', 'JP', 'KR', 'SG', 'CN', 'TH', 'MM'];
const DESTINATION_PRESETS = [
  'Myanmar',
  'Yangon',
  'Mandalay',
  'Thailand',
  'Bangkok',
  'Singapore',
  'Japan',
  'South Korea',
  'China',
  'United States',
  'Europe',
];

function AdminConsoleLogin({ onExit }: { onExit: () => void }) {
  const { currentUser, signInWithEmail, signInWithGoogle, signOut } = useApp();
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

  const handleGoogleAdmin = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await signInWithGoogle();
      if (!res.ok) {
        setError(res.error || 'Google sign-in failed.');
        return;
      }
      if (res.user?.role !== 'admin') {
        await signOut();
        setError(t('errNotAdmin'));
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
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-xs dark:bg-[#0D2134] dark:ring-1 dark:ring-sky-300/15">
                <BrandLogo alt="DropSwift" />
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
              onClick={handleGoogleAdmin}
              className="pressable flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:hover:bg-[#122C44]"
            >
              <svg className="h-4.5 w-4.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              {t('continueGoogle')}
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
    promoCodes,
    saveFacility,
    saveTrip,
    updateBookingDetails,
    deleteBooking,
    updatePackageStatus,
    bulkDispatchTrip,
    bulkArriveTrip,
    updateUserRole,
    seedInitialCatalog,
    updateFxRate,
    updateAllFxRates,
  } = useApp();
  const { t, tripStatusLabel, packageStatusLabel } = useI18n();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Editors
  const [editingFacility, setEditingFacility] = useState<Facility | null>(null);
  const [editingTrip, setEditingTrip] = useState<{ trip: ShipmentTrip; isNew: boolean } | null>(null);
  const [editingBooking, setEditingBooking] = useState<PackageBooking | null>(null);
  const [confirmDeleteBookingId, setConfirmDeleteBookingId] = useState<string | null>(null);
  const [statusUpdateTarget, setStatusUpdateTarget] = useState<PackageBooking | null>(null);
  const [proxyBookingModal, setProxyBookingModal] = useState<{ preselectedTripId?: string } | null>(null);
  const [dataBackupOpen, setDataBackupOpen] = useState(false);

  // Filters & Pagination
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState<'all' | PackageStatus>('all');
  const [accountSearch, setAccountSearch] = useState('');
  const [tripPage, setTripPage] = useState(1);
  const [userPage, setUserPage] = useState(1);

  // Admin actions state
  const [accountError, setAccountError] = useState<string | null>(null);
  const [seedingCatalog, setSeedingCatalog] = useState(false);

  // Per-login FX check alert & highlight
  const [fxAlertDismissed, setFxAlertDismissed] = useState<boolean>(() => {
    try {
      return Boolean(
        currentUser?.id &&
          window.sessionStorage.getItem(`dropswift_fx_check_${currentUser.id}`) === '1',
      );
    } catch {
      return false;
    }
  });
  const [fxHighlighted, setFxHighlighted] = useState(false);

  useEffect(() => {
    if (!currentUser?.id) return;
    try {
      setFxAlertDismissed(
        window.sessionStorage.getItem(`dropswift_fx_check_${currentUser.id}`) === '1',
      );
    } catch {
      setFxAlertDismissed(false);
    }
  }, [currentUser?.id]);

  // Live quick booking notification popup
  const [liveBookingNotice, setLiveBookingNotice] = useState<PackageBooking | null>(null);
  const seenBookingIdsRef = useRef<Set<string> | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!currentUser || currentUser.role !== 'admin') {
      seenBookingIdsRef.current = null;
      return;
    }
    if (seenBookingIdsRef.current === null) {
      if (state.bookings.length > 0) {
        seenBookingIdsRef.current = new Set(state.bookings.map((b) => b.id));
      }
      return;
    }
    const seen = seenBookingIdsRef.current;
    const newcomers = state.bookings.filter((b) => !seen.has(b.id));
    if (newcomers.length > 0) {
      for (const b of newcomers) seen.add(b.id);
      const newest = newcomers.sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )[0];
      setLiveBookingNotice(newest);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => {
        setLiveBookingNotice(null);
      }, 10000);
    }
  }, [currentUser, state.bookings]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const dismissFxAlert = () => {
    setFxAlertDismissed(true);
    if (!currentUser?.id) return;
    try {
      window.sessionStorage.setItem(`dropswift_fx_check_${currentUser.id}`, '1');
    } catch {
      // ignore storage errors
    }
  };

  const handleJumpToFxRates = () => {
    setActiveTab('overview');
    setFxHighlighted(true);
    window.setTimeout(() => {
      const el = document.getElementById('admin-exchange-rates');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    window.setTimeout(() => setFxHighlighted(false), 2600);
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((curr) => (curr === msg ? null : curr)), 3200);
  };

  const metrics = useMemo(() => {
    const activeTrips = state.trips.filter((tItem) => tItem.status !== 'arrived').length;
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

  const { admins: adminAccounts, customers: userAccounts } = useMemo(
    () => splitAccountsByRole(state.users, accountSearch),
    [accountSearch, state.users],
  );

  const bookingGroupsByTrip = useMemo(
    () => groupBookingsByTrip(filteredBookings, sortedTrips),
    [filteredBookings, sortedTrips],
  );

  const paginatedTrips = useMemo(
    () => paginateItems(sortedTrips, tripPage, ADMIN_PAGE_SIZE),
    [sortedTrips, tripPage],
  );

  const paginatedUsers = useMemo(
    () => paginateItems(userAccounts, userPage, ADMIN_PAGE_SIZE),
    [userAccounts, userPage],
  );

  const bookingsCountByUser = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of state.bookings) {
      counts[b.userId] = (counts[b.userId] || 0) + 1;
    }
    return counts;
  }, [state.bookings]);

  const totalAdminCount = useMemo(
    () => state.users.filter((u) => u.role === 'admin').length,
    [state.users],
  );

  if (!currentUser || currentUser.role !== 'admin') {
    return <AdminConsoleLogin onExit={onExit} />;
  }

  const navItems: {
    id: AdminTab;
    label: string;
    shortLabel: string;
    Icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;
  }[] = [
    { id: 'overview', label: t('adminOverview'), shortLabel: t('adminTabShortOverview'), Icon: LayoutDashboard },
    { id: 'pos', label: t('adminPosFinance'), shortLabel: t('adminTabShortPos'), Icon: CreditCard },
    { id: 'facilities', label: t('adminFacilities'), shortLabel: t('adminTabShortFacilities'), Icon: Building2 },
    { id: 'trips', label: t('adminTrips'), shortLabel: t('adminTabShortTrips'), Icon: PlaneTakeoff },
    { id: 'bookings', label: t('adminBookings'), shortLabel: t('adminTabShortBookings'), Icon: PackageCheck },
    { id: 'rewards', label: t('adminRewardsPromos'), shortLabel: t('adminTabShortRewards'), Icon: Gift },
    { id: 'admins', label: t('adminAdmins'), shortLabel: t('adminTabShortAccounts'), Icon: Users },
  ];

  const handleBulkDispatch = async (trip: ShipmentTrip) => {
    try {
      const result = await bulkDispatchTrip(trip.id);
      if (!result) return;
      const baseMsg = `Trip ${result.tripCode} marked departed. ${result.dispatchedCount} received ${
        result.dispatchedCount === 1 ? 'package' : 'packages'
      } moved to In Transit.`;
      const warnMsg =
        result.remainingBookedCount > 0
          ? ` (${result.remainingBookedCount} booked still awaiting weigh-in)`
          : '';
      showToast(`${baseMsg}${warnMsg}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bulk dispatch failed.');
    }
  };

  const handleBulkArrive = async (trip: ShipmentTrip) => {
    try {
      const result = await bulkArriveTrip(trip.id);
      if (!result) return;
      const baseMsg = `Trip ${result.tripCode} marked arrived. ${result.arrivedCount} in-transit ${
        result.arrivedCount === 1 ? 'package' : 'packages'
      } moved to Ready for Pickup.`;
      const warnMsg =
        result.unmovedCount > 0
          ? ` (${result.unmovedCount} still booked/received and not moved)`
          : '';
      showToast(`${baseMsg}${warnMsg}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not mark trip arrived.');
    }
  };

  const handleCheckOutBooking = async (booking: PackageBooking) => {
    const trip = state.trips.find((tItem) => tItem.id === booking.tripId);
    const location = trip?.destinationCity || 'Yangon Pickup Desk';
    const res = await updatePackageStatus(
      booking.id,
      'delivered',
      location,
      'Checked out by customer at pickup desk.',
    );
    if (res.ok) {
      showToast(t('bookingCheckedOutToast', { trackingCode: booking.trackingCode }));
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const handleSeedInitialCatalog = async () => {
    setSeedingCatalog(true);
    try {
      const res = await seedInitialCatalog();
      if (!res.ok) {
        showToast(res.error || 'Could not load default hubs & trips.');
        return;
      }
      showToast(
        `Loaded ${res.facilitiesCount ?? 0} hubs and ${res.tripsCount ?? 0} sample trips to Firestore.`,
      );
    } finally {
      setSeedingCatalog(false);
    }
  };

  const openNewFacility = () => {
    const defaultRegion: RegionCode = 'TH';
    const defaultCurrency = getCurrencyForRegion(defaultRegion);
    setEditingFacility({
      id: `fac-${Date.now()}`,
      code: '',
      region: defaultRegion,
      name: '',
      city: '',
      country: '',
      currency: defaultCurrency,
      mmkFxRate:
        defaultCurrency === 'MMK'
          ? 1
          : state.settings.customFxToMmk[defaultCurrency] || DEFAULT_FX_TO_MMK[defaultCurrency],
      facilityAddress: '',
      pickupAddress: '',
      phone: '',
      viber: '',
      whatsapp: '',
      operatingHours: 'Mon–Sat · 09:00–18:00',
      addressFormatTips: '',
    });
  };

  const openNewTrip = (presetDateKey?: string) => {
    const firstFacility = state.facilities[0];
    let departureIso: string;
    if (presetDateKey) {
      departureIso = getIsoForDateKey(presetDateKey);
    } else {
      // Default to +10 days so new trips start as Open for Booking (>7 days out).
      const defaultDeparture = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
      defaultDeparture.setUTCHours(6, 0, 0, 0);
      departureIso = defaultDeparture.toISOString();
    }
    const autoCode = generateUniqueTripCode(firstFacility, departureIso, state.trips);
    setEditingTrip({
      isNew: true,
      trip: {
        id: `trip-${Date.now()}`,
        tripCode: autoCode,
        facilityId: firstFacility?.id || '',
        originCity: firstFacility?.city || '',
        destinationCity: firstFacility?.region === 'MM' ? 'Thailand' : 'Myanmar',
        departureDate: departureIso,
        cutoffDate: computeDefaultCutoffDate(departureIso),
        estimatedDurationDays: '2–4 days',
        status: resolveEffectiveTripStatus({ status: 'scheduled', departureDate: departureIso }),
        rateCard: [
          { id: `r-${Date.now()}`, itemType: 'General Cargo', unit: 'kg', rate: 10, minCharge: 10 },
        ],
      },
    });
  };

  const openDuplicateTrip = (sourceTrip: ShipmentTrip) => {
    const fac = facilitiesById[sourceTrip.facilityId];
    const draft = buildDuplicatedTripDraft(sourceTrip, state.trips, fac, 7);
    setEditingTrip({ isNew: true, trip: draft });
  };

  const handleOpenBookingsFilter = (opts: { status?: 'all' | PackageStatus; search?: string }) => {
    if (opts.status !== undefined) setBookingStatusFilter(opts.status);
    if (opts.search !== undefined) setBookingSearch(opts.search);
    setActiveTab('bookings');
  };

  const inputBaseClass =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]';

  return (
    <div className="desktop-air-grid min-h-screen lg:flex">
      {/* Desktop Deep Ocean Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:bg-[#0B3C5D] lg:text-white dark:lg:border-r dark:lg:border-sky-300/10 dark:lg:bg-[#091826]">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white p-1 shadow-xs dark:bg-[#0E2439] dark:ring-1 dark:ring-sky-300/15">
            <BrandLogo alt="DropSwift" />
          </div>
          <div>
            <p className="font-display text-base font-extrabold leading-tight">
              Drop<span className="text-[#FF8C3B]">Swift</span>
            </p>
            <p className="text-[11px] font-medium text-sky-200/80">{t('operationsConsole')}</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-3" aria-label="Admin navigation">
          {navItems.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`pressable flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-[#F26430] text-white shadow-sm'
                    : 'text-sky-100/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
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
            <AdminNotificationBell
              adminId={currentUser.id}
              bookings={state.bookings}
              facilitiesById={facilitiesById}
              onSelectBooking={(trackingCode) => {
                setBookingStatusFilter('all');
                setBookingSearch(trackingCode);
                setActiveTab('bookings');
              }}
            />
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

        {/* Per-Login Exchange Rate Reminder Alert */}
        {!fxAlertDismissed && (
          <div
            role="alert"
            data-testid="admin-fx-login-alert"
            className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50/95 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-100 lg:mx-6"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-bold">
                  Daily Exchange Rate Check
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-amber-900/90 dark:text-amber-100/85">
                  Please confirm today&apos;s currency rates before quoting or confirming bookings
                  {' '}
                  <span className="font-mono font-semibold">
                    (1 USD = {state.settings.customFxToMmk.USD.toLocaleString('en-US')} MMK · 1 THB = {state.settings.customFxToMmk.THB.toLocaleString('en-US')} MMK · 1 JPY = {state.settings.customFxToMmk.JPY.toLocaleString('en-US')} MMK)
                  </span>
                </p>
              </div>
            </div>
            <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
              <button
                type="button"
                onClick={handleJumpToFxRates}
                className="pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Review &amp; Update Rates
              </button>
              <button
                type="button"
                onClick={dismissFxAlert}
                className="pressable inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-amber-400/70 bg-white px-3 text-xs font-bold text-amber-950 hover:bg-amber-100/70 dark:border-amber-400/35 dark:bg-[#0D2134] dark:text-amber-200 dark:hover:bg-amber-950/60"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Rates OK
              </button>
            </div>
          </div>
        )}

        {/* Toast */}
        {toastMessage && (
          <div
            role="status"
            className="mx-4 mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200 lg:mx-6"
          >
            {toastMessage}
          </div>
        )}

        {/* Quick Live Booking Notification Box */}
        {liveBookingNotice && (
          <div
            role="status"
            aria-live="polite"
            data-testid="admin-live-booking-toast"
            className="animate-card-in fixed top-16 right-3 z-40 w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-[#0A7EA4]/35 bg-white p-3.5 shadow-[0_14px_34px_rgba(11,60,93,0.22)] dark:border-sky-300/25 dark:bg-[#0D2134] lg:top-20 lg:right-6"
          >
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex min-w-0 items-start gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F26430]/12 text-[#F26430] dark:bg-orange-400/15 dark:text-[#FF8C3B]">
                  <Bell className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#F26430] dark:text-[#FF8C3B]">
                    New Booking Received
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs font-extrabold text-[#0B3C5D] dark:text-white">
                    {liveBookingNotice.trackingCode}
                  </p>
                  <p className="truncate text-xs text-slate-600 dark:text-slate-300">
                    {liveBookingNotice.recipientName} · {liveBookingNotice.items.length}{' '}
                    {liveBookingNotice.items.length === 1 ? 'item' : 'items'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Dismiss new booking notification"
                onClick={() => setLiveBookingNotice(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-2.5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const code = liveBookingNotice.trackingCode;
                  setLiveBookingNotice(null);
                  setBookingStatusFilter('all');
                  setBookingSearch(code);
                  setActiveTab('bookings');
                }}
                className="pressable inline-flex min-h-[32px] items-center rounded-lg bg-[#0B3C5D] px-3 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4]"
              >
                View Booking
              </button>
            </div>
          </div>
        )}

        <FirestoreRulesSyncBanner />

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 pb-28 lg:p-6 lg:pb-6">
          {/* OVERVIEW */}
          {activeTab === 'overview' && (
            <AdminOverviewPanel
              facilities={state.facilities}
              facilitiesById={facilitiesById}
              sortedTrips={sortedTrips}
              bookings={state.bookings}
              metrics={metrics}
              seedingCatalog={seedingCatalog}
              onSeedInitialCatalog={handleSeedInitialCatalog}
              onOpenProxyBooking={() => setProxyBookingModal({})}
              onOpenDataBackup={() => setDataBackupOpen(true)}
              onOpenNewFacility={openNewFacility}
              onEditFacility={(fac) => setEditingFacility({ ...fac })}
              onOpenNewTrip={openNewTrip}
              onEditTrip={(trip) =>
                setEditingTrip({
                  isNew: false,
                  trip: { ...trip, rateCard: trip.rateCard.map((r) => ({ ...r })) },
                })
              }
              onDuplicateTrip={openDuplicateTrip}
              onBulkDispatch={handleBulkDispatch}
              onBulkArrive={handleBulkArrive}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onOpenBookingsFilter={handleOpenBookingsFilter}
              fxRates={state.settings.customFxToMmk}
              onSaveFxRate={updateFxRate}
              onSaveAllFxRates={updateAllFxRates}
              fxHighlighted={fxHighlighted}
              onRatesConfirmed={dismissFxAlert}
              onToast={showToast}
            />
          )}

          {/* POS & FINANCE OPERATIONS */}
          {activeTab === 'pos' && (
            <AdminPosFinanceView
              onOpenProxyBooking={() => setProxyBookingModal({})}
              onToast={showToast}
            />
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
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 font-mono text-xs font-medium text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                          <CountryFlag region={fac.region} className="h-3.5 w-5" />
                          {fac.code} · {fac.currency}
                          {fac.currency !== 'MMK' ? ` · 1 = ${fac.mmkFxRate} MMK` : ''}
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
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-300 dark:hover:bg-white/10"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-2.5 text-xs dark:border-sky-300/10">
                      <div className="rounded-xl bg-slate-50/90 p-2.5 dark:bg-[#0A1A2A]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {t('hubLabel')}
                          </span>
                          <CopyButton
                            text={fac.facilityAddress}
                            ariaLabel={`${t('copyBtn')} ${fac.name}`}
                            className="min-h-[26px] px-2 text-[11px]"
                          />
                        </div>
                        <div className="mt-1">
                          <FormattedAddress
                            address={fac.facilityAddress}
                            city={fac.city}
                            country={fac.country}
                            className="text-xs font-bold leading-snug text-[#0B3C5D] dark:text-slate-100"
                            secondaryClassName="text-[11px] font-medium leading-snug text-[#0B3C5D]/80 dark:text-slate-300"
                          />
                        </div>
                      </div>
                      {fac.pickupAddress && fac.pickupAddress.trim() && (
                        <div className="text-slate-600 dark:text-slate-300">
                          <span className="font-bold">{t('pickupLabel')} </span>
                          <span className="whitespace-pre-line">{fac.pickupAddress}</span>
                        </div>
                      )}
                      {fac.addressFormatTips && fac.addressFormatTips.trim() && (
                        <div className="rounded-lg bg-amber-50/80 p-2 text-[11px] text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                          <strong className="mr-1">{t('addressFormatTipsShort')}:</strong>
                          <span className="whitespace-pre-line">
                            {fac.addressFormatTips.split('\n').slice(0, 3).join('\n')}
                          </span>
                        </div>
                      )}
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {fac.phone} · {fac.operatingHours}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* TRIPS & BULK DISPATCH */}
          {activeTab === 'trips' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {t('shipmentTripsNearest', { count: sortedTrips.length })}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setProxyBookingModal({})}
                    className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3.5 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                  >
                    {t('newBookingOnBehalf')}
                  </button>
                  <button
                    type="button"
                    onClick={() => openNewTrip()}
                    className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F26430] px-3.5 text-xs font-bold text-white hover:bg-[#DC501F]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    {t('addTrip')}
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]">
                {/* Mobile stacked card view — zero horizontal scroll */}
                <div className="divide-y divide-slate-100 dark:divide-sky-300/10 md:hidden">
                  {paginatedTrips.items.map((trip) => {
                    const fac = facilitiesById[trip.facilityId];
                    const receivedCount = state.bookings.filter(
                      (b) => b.tripId === trip.id && b.status === 'received',
                    ).length;
                    const inTransitCount = state.bookings.filter(
                      (b) => b.tripId === trip.id && b.status === 'in_transit',
                    ).length;
                    const lifecycleAction = getTripLifecycleAction(trip.status);
                    return (
                      <article key={trip.id} className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                              <CountryFlag region={fac?.region} className="h-3.5 w-5" />
                              {trip.tripCode}
                            </p>
                            <h3 className="mt-0.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                              {trip.originCity} → {trip.destinationCity}
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {fac?.currency} · {t('rateItemsCount', { count: trip.rateCard.length })}
                            </p>
                          </div>
                          <span className="shrink-0 text-right text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {tripStatusLabel(trip.status)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-[#112A42]">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">{t('colDeparture')}: </span>
                            <span className="font-mono font-semibold text-slate-800 tabular-nums dark:text-slate-200">
                              {formatShortDate(trip.departureDate)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">
                              {lifecycleAction === 'arrive' ? `${t('inTransit')}: ` : `${t('colReceived')}: `}
                            </span>
                            <span className="font-mono font-bold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                              {lifecycleAction === 'arrive' ? inTransitCount : receivedCount}
                            </span>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTrip({
                                isNew: false,
                                trip: {
                                  ...trip,
                                  rateCard: trip.rateCard.map((r) => ({ ...r })),
                                },
                              })
                            }
                            className="pressable min-h-[38px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
                          >
                            {t('edit')}
                          </button>
                          {lifecycleAction === 'dispatch' && (
                            <button
                              type="button"
                              onClick={() => handleBulkDispatch(trip)}
                              className="pressable inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-[#F26430] px-3 text-xs font-bold text-white hover:bg-[#DC501F]"
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('bulkDispatch')}
                            </button>
                          )}
                          {lifecycleAction === 'arrive' && (
                            <button
                              type="button"
                              onClick={() => handleBulkArrive(trip)}
                              className="pressable inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-[#0A7EA4] px-3 text-xs font-bold text-white hover:bg-[#086788]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('markArrivedBtn')}
                            </button>
                          )}
                          {lifecycleAction === 'completed' && (
                            <button
                              type="button"
                              disabled
                              className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('tripArrivedDoneBtn')}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Desktop table view */}
                <table className="hidden w-full text-left text-sm md:table">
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
                    {paginatedTrips.items.map((trip) => {
                      const fac = facilitiesById[trip.facilityId];
                      const receivedCount = state.bookings.filter(
                        (b) => b.tripId === trip.id && b.status === 'received',
                      ).length;
                      const inTransitCount = state.bookings.filter(
                        (b) => b.tripId === trip.id && b.status === 'in_transit',
                      ).length;
                      const lifecycleAction = getTripLifecycleAction(trip.status);
                      return (
                        <tr key={trip.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                          <td className="px-4 py-3">
                            <p className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                              <CountryFlag region={fac?.region} className="h-3.5 w-5" />
                              {trip.tripCode}
                            </p>
                            <p className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100">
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
                          <td className="px-4 py-3 text-right">
                            <span className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                              {lifecycleAction === 'arrive' ? inTransitCount : receivedCount}
                            </span>
                            {lifecycleAction === 'arrive' && (
                              <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                {t('inTransit')}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingTrip({
                                    isNew: false,
                                    trip: {
                                      ...trip,
                                      rateCard: trip.rateCard.map((r) => ({ ...r })),
                                    },
                                  })
                                }
                                className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
                              >
                                {t('edit')}
                              </button>
                              {lifecycleAction === 'dispatch' && (
                                <button
                                  type="button"
                                  onClick={() => handleBulkDispatch(trip)}
                                  className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#F26430] px-2.5 text-xs font-bold text-white hover:bg-[#DC501F]"
                                >
                                  <Send className="h-3 w-3" aria-hidden="true" />
                                  {t('bulkDispatch')}
                                </button>
                              )}
                              {lifecycleAction === 'arrive' && (
                                <button
                                  type="button"
                                  onClick={() => handleBulkArrive(trip)}
                                  className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#0A7EA4] px-2.5 text-xs font-bold text-white hover:bg-[#086788]"
                                >
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  {t('markArrivedBtn')}
                                </button>
                              )}
                              {lifecycleAction === 'completed' && (
                                <button
                                  type="button"
                                  disabled
                                  className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-slate-100 px-2.5 text-xs font-bold text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                                >
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                  {t('tripArrivedDoneBtn')}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                <PaginationBar
                  pagination={paginatedTrips}
                  onPageChange={setTripPage}
                  ariaLabel="Trips pagination"
                />
              </div>
            </div>
          )}

          {/* BOOKINGS — DIVIDED BY EACH TRIP */}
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
                <div className="flex flex-wrap items-center gap-2">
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
                  <button
                    type="button"
                    onClick={() => setProxyBookingModal({})}
                    className="pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3C5D] px-3.5 text-xs font-bold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                  >
                    {t('newBookingOnBehalf')}
                  </button>
                </div>
              </div>

              {bookingGroupsByTrip.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-xs font-medium text-slate-500 dark:border-sky-300/15 dark:bg-[#0D2134] dark:text-slate-400">
                  {t('noBookingsFound')}
                </div>
              ) : (
                <div className="space-y-4">
                  {bookingGroupsByTrip.map((group) => {
                    const trip = group.trip;
                    return (
                      <section
                        key={group.tripId}
                        aria-labelledby={`trip-group-${group.tripId}`}
                        className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#E9F5FA]/70 px-4 py-3 dark:border-sky-300/10 dark:bg-[#112A42]">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              {trip ? (
                                <CountryFlag region={facilitiesById[trip.facilityId]?.region} className="h-3.5 w-5" />
                              ) : (
                                <PlaneTakeoff
                                  className="h-4 w-4 shrink-0 text-[#0B3C5D] dark:text-[#7DD3FC]"
                                  aria-hidden="true"
                                />
                              )}
                              <h2
                                id={`trip-group-${group.tripId}`}
                                className="font-mono text-sm font-bold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]"
                              >
                                {trip ? trip.tripCode : t('unassignedTripLabel')}
                              </h2>
                              {trip && (
                                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                                  {trip.originCity} → {trip.destinationCity}
                                </span>
                              )}
                            </div>
                            {trip && (
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                {t('departsPrefix')} {formatShortDate(trip.departureDate)} ·{' '}
                                {tripStatusLabel(trip.status)}
                              </p>
                            )}
                          </div>
                          <div className="text-right text-xs font-semibold text-slate-600 dark:text-slate-300">
                            <span className="font-mono tabular-nums">
                              {group.bookings.length === 1
                                ? t('bookingCountSingle')
                                : t('bookingsCountShort', { count: group.bookings.length })}
                            </span>
                            <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-mono tabular-nums">
                              {group.totalItemsCount}{' '}
                              {group.totalItemsCount === 1 ? t('itemSingle') : t('itemPlural')}
                            </span>
                          </div>
                        </div>

                        {/* Mobile stacked booking cards — zero horizontal scroll */}
                        <div className="divide-y divide-slate-100 dark:divide-sky-300/10 md:hidden">
                          {group.bookings.map((booking) => (
                            <article key={booking.id} className="space-y-2.5 p-4">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                    {booking.trackingCode}
                                  </p>
                                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                                    {booking.recipientName}
                                  </p>
                                  <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                    {booking.recipientPhone}
                                  </p>
                                </div>
                                <div className="shrink-0 text-right">
                                  {isPricingConfirmed(booking) ? (
                                    <>
                                      <p className="font-mono text-sm font-bold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                                        {formatMoney(booking.totalAmount, booking.currency)}
                                      </p>
                                      {booking.confirmedWeightKg !== undefined && (
                                        <p className="font-mono text-[10px] text-emerald-700 tabular-nums dark:text-emerald-300">
                                          {booking.confirmedWeightKg} kg
                                        </p>
                                      )}
                                    </>
                                  ) : (
                                    <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                                      {t('pendingScaleShort')}
                                    </p>
                                  )}
                                  <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                    {packageStatusLabel(booking.status)}
                                  </p>
                                </div>
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {booking.items.length}{' '}
                                {booking.items.length === 1 ? t('itemSingle') : t('itemPlural')}
                                {booking.items.length > 0 && (
                                  <>
                                    {' · '}
                                    {booking.items.map((i) => i.itemType).join(', ')}
                                  </>
                                )}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingBooking({
                                      ...booking,
                                      items: booking.items.map((i) => ({ ...i })),
                                    })
                                  }
                                  className="min-h-[36px] flex-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
                                >
                                  {t('editItems')}
                                </button>
                                {booking.status === 'ready_for_pickup' ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleCheckOutBooking(booking)}
                                      className="pressable inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                                    >
                                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                      {t('checkOutBtn')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setStatusUpdateTarget(booking)}
                                      className="min-h-[36px] rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
                                    >
                                      {t('updateStatus')}
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setStatusUpdateTarget(booking)}
                                    className="min-h-[36px] flex-1 rounded-xl bg-[#0B3C5D] px-3 text-xs font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                                  >
                                    {booking.status === 'booked' ? t('confirmAndReceiveBtn') : t('updateStatus')}
                                  </button>
                                )}
                                {confirmDeleteBookingId === booking.id ? (
                                  <div className="flex w-full items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const code = booking.trackingCode;
                                        const res = await deleteBooking(booking.id);
                                        if (res.ok) {
                                          setConfirmDeleteBookingId(null);
                                          showToast(t('bookingCancelledToast', { trackingCode: code }));
                                        } else if (res.error) {
                                          showToast(res.error);
                                        }
                                      }}
                                      className="min-h-[36px] flex-1 rounded-xl bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
                                    >
                                      {t('confirmDelete')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteBookingId(null)}
                                      className="min-h-[36px] flex-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-300"
                                    >
                                      {t('cancel')}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBookingId(booking.id)}
                                    aria-label={`${t('deleteBooking')} ${booking.trackingCode}`}
                                    className="flex h-[36px] w-[36px] shrink-0 items-center justify-center rounded-xl border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            </article>
                          ))}
                        </div>

                        {/* Desktop table view per trip */}
                        <table className="hidden w-full text-left text-sm md:table">
                          <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-600 dark:border-sky-300/10 dark:bg-[#0F263B] dark:text-slate-300">
                            <tr>
                              <th className="px-4 py-2.5">{t('colTrackingTrip')}</th>
                              <th className="px-4 py-2.5">{t('colRecipient')}</th>
                              <th className="px-4 py-2.5 text-right">{t('colTotal')}</th>
                              <th className="px-4 py-2.5">{t('colStatus')}</th>
                              <th className="px-4 py-2.5 text-right">{t('colActions')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-sky-300/10">
                            {group.bookings.map((booking) => (
                              <tr key={booking.id} className="hover:bg-slate-50/70 dark:hover:bg-white/5">
                                <td className="px-4 py-3">
                                  <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                    {booking.trackingCode}
                                  </p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400">
                                    {booking.items.length}{' '}
                                    {booking.items.length === 1 ? t('itemSingle') : t('itemPlural')}
                                    {booking.items.length > 0 && (
                                      <> · {booking.items.map((i) => i.itemType).join(', ')}</>
                                    )}
                                  </p>
                                </td>
                                <td className="px-4 py-3">
                                  <p className="font-medium text-slate-900 dark:text-slate-100">
                                    {booking.recipientName}
                                  </p>
                                  <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                                    {booking.recipientPhone}
                                  </p>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  {isPricingConfirmed(booking) ? (
                                    <div>
                                      <p className="font-mono text-sm font-semibold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                                        {formatMoney(booking.totalAmount, booking.currency)}
                                      </p>
                                      {booking.confirmedWeightKg !== undefined && (
                                        <p className="font-mono text-[10px] text-emerald-700 tabular-nums dark:text-emerald-300">
                                          {booking.confirmedWeightKg} kg
                                        </p>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                                      {t('pendingScaleShort')}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                  {packageStatusLabel(booking.status)}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <div className="inline-flex items-center gap-1.5">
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
                                    {booking.status === 'ready_for_pickup' ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleCheckOutBooking(booking)}
                                          className="pressable inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                                        >
                                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                          {t('checkOutBtn')}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setStatusUpdateTarget(booking)}
                                          className="min-h-[34px] rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
                                        >
                                          {t('updateStatus')}
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setStatusUpdateTarget(booking)}
                                        className="min-h-[34px] rounded-lg bg-[#0B3C5D] px-2.5 text-xs font-semibold text-white hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
                                      >
                                        {booking.status === 'booked' ? t('confirmAndReceiveBtn') : t('updateStatus')}
                                      </button>
                                    )}
                                    {confirmDeleteBookingId === booking.id ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            const code = booking.trackingCode;
                                            const res = await deleteBooking(booking.id);
                                            if (res.ok) {
                                              setConfirmDeleteBookingId(null);
                                              showToast(t('bookingCancelledToast', { trackingCode: code }));
                                            } else if (res.error) {
                                              showToast(res.error);
                                            }
                                          }}
                                          className="min-h-[34px] rounded-lg bg-red-600 px-2.5 text-xs font-bold text-white hover:bg-red-700"
                                        >
                                          {t('confirmDelete')}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteBookingId(null)}
                                          className="min-h-[34px] rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-300"
                                        >
                                          {t('cancel')}
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteBookingId(booking.id)}
                                        aria-label={`${t('deleteBooking')} ${booking.trackingCode}`}
                                        className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/40"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* REWARDS & PROMO CODES */}
          {activeTab === 'rewards' && <AdminRewardsPromosPanel onToast={showToast} />}

          {/* ACCOUNTS — DIVIDED INTO ADMIN ACCOUNTS & USER ACCOUNTS */}
          {activeTab === 'admins' && (
            <div className="space-y-5">
              {/* Account Search */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <input
                  type="search"
                  aria-label={t('searchAccountsPlaceholder')}
                  value={accountSearch}
                  onChange={(e) => {
                    setAccountSearch(e.target.value);
                    setUserPage(1);
                  }}
                  placeholder={t('searchAccountsPlaceholder')}
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8] sm:max-w-sm"
                />
                <div className="flex items-center gap-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                    {t('adminAccountsTitle')}: <strong className="font-mono tabular-nums">{adminAccounts.length}</strong>
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <UserIcon className="h-3.5 w-3.5 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
                    {t('userAccountsTitle')}: <strong className="font-mono tabular-nums">{userAccounts.length}</strong>
                  </span>
                </div>
              </div>

              {accountError && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
                >
                  {accountError}
                </p>
              )}

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
                {/* Left/Main Column: Two Clearly Divided Account Sections */}
                <div className="space-y-5 lg:col-span-8">
                  {/* SECTION 1: ADMIN ACCOUNTS */}
                  <section
                    aria-labelledby="admin-accounts-heading"
                    className="overflow-hidden rounded-2xl border border-[#F26430]/25 bg-white shadow-[0_4px_14px_rgba(11,60,93,0.04)] dark:border-[#FF8C3B]/25 dark:bg-[#0D2134]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-[#FFF1EB]/70 px-4 py-3.5 dark:border-sky-300/10 dark:bg-[#241915] lg:px-5">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4.5 w-4.5 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                        <h2
                          id="admin-accounts-heading"
                          className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100"
                        >
                          {t('adminAccountsTitle')}
                        </h2>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#F26430] tabular-nums dark:text-[#FF8C3B]">
                        {adminAccounts.length}
                      </span>
                    </div>

                    {adminAccounts.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        {t('noAdminAccountsMatch')}
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-sky-300/10">
                        {adminAccounts.map((u) => {
                          const isSelf = u.id === currentUser.id;
                          const canDemote = !isSelf && totalAdminCount > 1;
                          const location = [u.city, u.country].filter(Boolean).join(', ');
                          return (
                            <div
                              key={u.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 lg:px-5"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <Avatar
                                  name={u.name}
                                  seed={u.avatarSeed}
                                  avatarUrl={u.avatarUrl}
                                  presetIndex={u.avatarPresetIndex}
                                  size={40}
                                />
                                <div className="min-w-0">
                                  <p className="flex items-center gap-1.5 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                                    <span className="truncate">{u.name}</span>
                                    {isSelf && (
                                      <span className="text-[11px] font-semibold text-[#F26430] dark:text-[#FF8C3B]">
                                        ({t('youBadge')})
                                      </span>
                                    )}
                                  </p>
                                  <p className="break-all text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                                  <p className="break-words text-[11px] text-slate-400 dark:text-slate-500">
                                    {[u.phone, location, u.authProvider === 'google' ? t('providerGoogle') : t('providerEmail')]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="text-xs font-bold text-[#F26430] dark:text-[#FF8C3B]">
                                  {t('adminRoleBadge')}
                                </span>
                                {canDemote && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setAccountError(null);
                                      const res = await updateUserRole(u.id, 'user');
                                      if (!res.ok) {
                                        setAccountError(res.error || 'Could not update role.');
                                      } else {
                                        showToast(`${u.email} moved to User Accounts.`);
                                      }
                                    }}
                                    className="pressable min-h-[32px] rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-sky-300/20 dark:text-slate-300 dark:hover:bg-white/10"
                                  >
                                    {t('demoteToUser')}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* SECTION 2: USER ACCOUNTS */}
                  <section
                    aria-labelledby="user-accounts-heading"
                    className="overflow-hidden rounded-2xl border border-[#0B3C5D]/12 bg-white shadow-[0_4px_14px_rgba(11,60,93,0.04)] dark:border-sky-300/15 dark:bg-[#0D2134]"
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-[#E9F5FA]/70 px-4 py-3.5 dark:border-sky-300/10 dark:bg-[#112A42] lg:px-5">
                      <div className="flex items-center gap-2">
                        <Users className="h-4.5 w-4.5 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
                        <h2
                          id="user-accounts-heading"
                          className="font-display text-sm font-bold text-[#0B3C5D] dark:text-slate-100"
                        >
                          {t('userAccountsTitle')}
                        </h2>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#0A7EA4] tabular-nums dark:text-sky-300">
                        {userAccounts.length}
                      </span>
                    </div>

                    {userAccounts.length === 0 ? (
                      <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        {accountSearch.trim() ? t('noUserAccountsMatch') : t('noUserAccountsYet')}
                      </p>
                    ) : (
                      <>
                        <div className="divide-y divide-slate-100 dark:divide-sky-300/10">
                          {paginatedUsers.items.map((u) => {
                            const location = [u.city, u.country].filter(Boolean).join(', ');
                            const bkCount = bookingsCountByUser[u.id] || 0;
                            return (
                              <div
                                key={u.id}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 lg:px-5"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  <Avatar
                                    name={u.name}
                                    seed={u.avatarSeed}
                                    avatarUrl={u.avatarUrl}
                                    presetIndex={u.avatarPresetIndex}
                                    size={40}
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                                      {u.name}
                                    </p>
                                    <p className="break-all text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                                    <p className="break-words text-[11px] text-slate-400 dark:text-slate-500">
                                      {[
                                        u.phone,
                                        location,
                                        bkCount === 1
                                          ? t('bookingCountSingle')
                                          : t('bookingsCountShort', { count: bkCount }),
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-2">
                                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                                    {t('userRoleBadge')}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setAccountError(null);
                                      const res = await updateUserRole(u.id, 'admin');
                                      if (!res.ok) {
                                        setAccountError(res.error || 'Could not update role.');
                                      } else {
                                        showToast(`${u.email} promoted to Admin Accounts.`);
                                      }
                                    }}
                                    className="pressable min-h-[32px] rounded-lg border border-[#0B3C5D]/20 bg-[#E9F5FA] px-2.5 text-xs font-bold text-[#0B3C5D] hover:bg-[#0B3C5D] hover:text-white dark:border-sky-300/20 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-[#0A7EA4] dark:hover:text-white"
                                  >
                                    {t('promoteToAdmin')}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <PaginationBar
                          pagination={paginatedUsers}
                          onPageChange={setUserPage}
                          ariaLabel="User accounts pagination"
                        />
                      </>
                    )}
                  </section>
                </div>

                {/* Side Column: How to Grant Admin Access */}
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-sky-300/15 dark:bg-[#0D2134] lg:col-span-4 lg:p-5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4.5 w-4.5 text-[#F26430] dark:text-[#FF8C3B]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Adding New Admins
                    </h2>
                  </div>
                  <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    <li>
                      <span className="font-bold text-[#0B3C5D] dark:text-sky-300">1.</span> Ask your teammate to sign in once with Google (or email) on DropSwift.
                    </li>
                    <li>
                      <span className="font-bold text-[#0B3C5D] dark:text-sky-300">2.</span> Find their account in the <span className="font-semibold">User Accounts</span> section.
                    </li>
                    <li>
                      <span className="font-bold text-[#0B3C5D] dark:text-sky-300">3.</span> Click <span className="font-semibold">{t('promoteToAdmin')}</span> to grant instant access to the Admin Console.
                    </li>
                  </ol>
                  <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500 dark:border-sky-300/10 dark:bg-[#091A2A] dark:text-slate-400">
                    Role changes are synced immediately to Firestore (<span className="font-mono">/admins</span>) and protected by security rules.
                  </p>
                </section>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile-only floating bottom tab bar (icon color highlight, no background pill) */}
      <div className="pb-safe pointer-events-none fixed bottom-0 left-1/2 z-30 flex w-full max-w-md -translate-x-1/2 justify-center px-2 pb-3 lg:hidden">
        <nav
          aria-label="Admin mobile navigation"
          className="pointer-events-auto grid w-full grid-cols-7 items-center rounded-full border border-[#0B3C5D]/12 bg-white/95 p-1 shadow-[0_10px_30px_rgba(11,60,93,0.16)] backdrop-blur-md dark:border-sky-300/15 dark:bg-[#0D2134]/95 dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
        >
          {navItems.map(({ id, shortLabel, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-label={label}
                aria-current={isActive ? 'page' : undefined}
                className={`pressable flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full bg-transparent text-[9.5px] font-bold ${
                  isActive
                    ? 'text-[#0B3C5D] dark:text-slate-100'
                    : 'text-slate-400 hover:text-[#0B3C5D] dark:text-slate-500 dark:hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`h-4.5 w-4.5 transition-transform duration-200 ${
                    isActive ? 'scale-110 text-[#F26430] dark:text-[#FF8C3B]' : ''
                  }`}
                  strokeWidth={isActive ? 2.4 : 2}
                  aria-hidden="true"
                />
                <span className="max-w-full truncate px-0.5">{shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Facility Editor Modal */}
      {editingFacility && (
        <FacilityEditorModal
          facility={editingFacility}
          fxRates={state.settings.customFxToMmk}
          onClose={() => setEditingFacility(null)}
          onSave={async (fac) => {
            const res = await saveFacility(fac);
            if (!res.ok) {
              return { ok: false, error: res.error || 'Could not save facility.' };
            }
            setEditingFacility(null);
            showToast(`Saved facility ${fac.name} (${fac.currency}).`);
            return { ok: true };
          }}
        />
      )}

      {/* Trip Editor Modal */}
      {editingTrip && (
        <TripEditorModal
          trip={editingTrip.trip}
          isNew={editingTrip.isNew}
          existingTrips={state.trips}
          facilities={state.facilities}
          onClose={() => setEditingTrip(null)}
          onSave={async (trip) => {
            const res = await saveTrip(trip);
            if (!res.ok) {
              return { ok: false, error: res.error || 'Could not save trip.' };
            }
            setEditingTrip(null);
            showToast(`Saved trip ${trip.tripCode}.`);
            return { ok: true };
          }}
        />
      )}

      {/* Booking Items Editor Modal */}
      {editingBooking && (
        <BookingItemsEditorModal
          booking={editingBooking}
          rateCard={state.trips.find((tr) => tr.id === editingBooking.tripId)?.rateCard || []}
          mode="admin"
          onClose={() => setEditingBooking(null)}
          onSave={async (patch) => {
            const res = await updateBookingDetails(editingBooking.id, patch);
            if (res.ok) {
              const code = editingBooking.trackingCode;
              setEditingBooking(null);
              showToast(t('bookingUpdatedToast', { trackingCode: code }));
            }
            return res;
          }}
        />
      )}

      {/* Update Package Status & Hub Scale/Price Confirmation Modal */}
      {statusUpdateTarget && (
        <StatusUpdateModal
          booking={statusUpdateTarget}
          facility={facilitiesById[statusUpdateTarget.facilityId]}
          rateCard={state.trips.find((tr) => tr.id === statusUpdateTarget.tripId)?.rateCard || []}
          promoCodes={promoCodes}
          onClose={() => setStatusUpdateTarget(null)}
          onSave={async (nextStatus, location, note, pricingConfirmation) => {
            const res = await updatePackageStatus(
              statusUpdateTarget.id,
              nextStatus,
              location,
              note,
              pricingConfirmation,
            );
            if (!res.ok) {
              return { ok: false, error: res.error || 'Could not update package status.' };
            }
            showToast(
              pricingConfirmation?.pricingConfirmed
                ? t('statusConfirmedToast', {
                    trackingCode: statusUpdateTarget.trackingCode,
                    amount: formatMoney(
                      pricingConfirmation.totalAmount ?? statusUpdateTarget.totalAmount,
                      statusUpdateTarget.currency,
                    ),
                  })
                : `${statusUpdateTarget.trackingCode} updated to ${packageStatusLabel(nextStatus)}.`,
            );
            setStatusUpdateTarget(null);
            return { ok: true };
          }}
        />
      )}
      {/* Admin Proxy Booking Modal */}
      {proxyBookingModal && (
        <AdminProxyBookingModal
          preselectedTripId={proxyBookingModal.preselectedTripId}
          onClose={() => setProxyBookingModal(null)}
          onCreated={({ booking, invoice }) => {
            showToast(
              `Created proxy booking ${booking.trackingCode} (${invoice.invoiceNumber}).`,
            );
          }}
        />
      )}

      {/* Admin Data Backup & Demo Clear Modal */}
      {dataBackupOpen && (
        <AdminDataBackupModal
          onClose={() => setDataBackupOpen(false)}
          onToast={showToast}
        />
      )}

      {/* Admin Ops DropSwift AI Side Panel (Desktop) / Slide-up Drawer (Mobile) */}
      <AiAssistantDrawer
        variant="admin"
        onNavigateTab={(tab) => {
          if (tab === 'home' || tab === 'package' || tab === 'profile') {
            onExit();
          } else if (tab === 'admin') {
            setActiveTab('overview');
          }
        }}
        onAdminNavigateSection={(section, search) => {
          setActiveTab(section);
          if (section === 'bookings' && search !== undefined) {
            setBookingStatusFilter('all');
            setBookingSearch(search);
          }
        }}
        onOpenProxyBooking={(tripId) => {
          setProxyBookingModal(tripId ? { preselectedTripId: tripId } : {});
        }}
        onViewPackage={(trackingCode) => {
          setBookingStatusFilter('all');
          setBookingSearch(trackingCode);
          setActiveTab('bookings');
        }}
        onAdminToast={showToast}
      />
    </div>
  );
}

function PaginationBar<T>({
  pagination,
  onPageChange,
  ariaLabel,
}: {
  pagination: ReturnType<typeof paginateItems<T>>;
  onPageChange: (nextPage: number) => void;
  ariaLabel: string;
}) {
  const { t } = useI18n();
  if (pagination.totalItems === 0) return null;
  return (
    <nav
      aria-label={ariaLabel}
      className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 dark:border-sky-300/10 dark:text-slate-300"
    >
      <p className="font-mono tabular-nums">
        {t('paginationSummary', {
          start: pagination.startIndex,
          end: pagination.endIndex,
          total: pagination.totalItems,
        })}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!pagination.hasPrev}
          onClick={() => onPageChange(pagination.page - 1)}
          className="pressable inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t('prevPage')}
        </button>
        <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
          {t('pageOfTotal', { page: pagination.page, totalPages: pagination.totalPages })}
        </span>
        <button
          type="button"
          disabled={!pagination.hasNext}
          onClick={() => onPageChange(pagination.page + 1)}
          className="pressable inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-sky-300/20 dark:text-slate-200 dark:hover:bg-white/10"
        >
          {t('nextPage')}
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

function FacilityEditorModal({
  facility,
  fxRates,
  onClose,
  onSave,
}: {
  facility: Facility;
  fxRates: Record<Exclude<CurrencyCode, 'MMK'>, number>;
  onClose: () => void;
  onSave: (fac: Facility) => Promise<{ ok: boolean; error?: string }>;
}) {
  const { t, regionLabel } = useI18n();
  const [draft, setDraft] = useState<Facility>(() => {
    const regionCurrency = getCurrencyForRegion(facility.region);
    const hasMismatch = facility.currency !== regionCurrency;
    return {
      ...facility,
      currency: regionCurrency,
      mmkFxRate:
        regionCurrency === 'MMK'
          ? 1
          : hasMismatch
            ? fxRates[regionCurrency] || DEFAULT_FX_TO_MMK[regionCurrency]
            : facility.mmkFxRate,
    };
  });
  const [facAddrLine1, setFacAddrLine1] = useState(() => splitAddressLines(facility.facilityAddress).line1);
  const [facAddrLine2, setFacAddrLine2] = useState(() => splitAddressLines(facility.facilityAddress).line2);
  const [pickupAddrLine1, setPickupAddrLine1] = useState(() => splitAddressLines(facility.pickupAddress).line1);
  const [pickupAddrLine2, setPickupAddrLine2] = useState(() => splitAddressLines(facility.pickupAddress).line2);
  const [customFormatEnabled, setCustomFormatEnabled] = useState<boolean>(() => {
    const saved = (facility.addressFormatTips || '').trim();
    if (!saved) return false;
    const { line1, line2 } = splitAddressLines(facility.facilityAddress);
    const standard = line1.trim()
      ? buildStandardAddressFormat({
          line1,
          line2,
          city: facility.city,
          country: facility.country || regionLabel(facility.region),
          phone: facility.phone,
        }).trim()
      : '';
    return saved !== standard;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const combinedFacilityAddress = joinAddressLines(facAddrLine1, facAddrLine2);
  const combinedPickupAddress = joinAddressLines(pickupAddrLine1, pickupAddrLine2);

  const autoFormatGuide = facAddrLine1.trim()
    ? buildStandardAddressFormat({
        line1: facAddrLine1,
        line2: facAddrLine2,
        city: draft.city,
        country: draft.country || regionLabel(draft.region),
        phone: draft.phone,
      })
    : '';

  const effectiveFormatGuide =
    customFormatEnabled && (draft.addressFormatTips || '').trim()
      ? (draft.addressFormatTips || '').trim()
      : autoFormatGuide;

  const handleResetToAutoFormat = () => {
    setCustomFormatEnabled(false);
    setDraft((prev) => ({
      ...prev,
      addressFormatTips: autoFormatGuide,
    }));
  };

  const handleEnableCustomFormat = () => {
    setCustomFormatEnabled(true);
    setDraft((prev) => ({
      ...prev,
      addressFormatTips: (prev.addressFormatTips || '').trim() || autoFormatGuide,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    if (draft.code.trim().length < 2) {
      setError('Facility code must be at least 2 characters.');
      return;
    }
    if (draft.name.trim().length < 2) {
      setError('Facility name must be at least 2 characters.');
      return;
    }
    if (!draft.city.trim() || !draft.country.trim()) {
      setError('City and country are required.');
      return;
    }
    if (!Number.isFinite(draft.mmkFxRate) || draft.mmkFxRate <= 0) {
      setError('MMK FX rate must be greater than 0.');
      return;
    }
    if (combinedFacilityAddress.trim().length < 4) {
      setError('Facility address line 1 must be at least 4 characters.');
      return;
    }
    setSaving(true);
    try {
      const res = await onSave({
        ...draft,
        facilityAddress: combinedFacilityAddress,
        pickupAddress: combinedPickupAddress,
        addressFormatTips: effectiveFormatGuide,
      });
      if (!res.ok) {
        setError(res.error || 'Could not save facility.');
      }
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]';

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
      >
        <form
          onSubmit={handleSubmit}
          className="animate-sheet-up pb-safe max-h-[90dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
        >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {facility.name ? `${t('editFacilityPrefix')} ${facility.code}` : t('newFacility')}
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close facility editor"
            className="p-1.5 text-slate-500 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:text-white"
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
              onChange={(e) => {
                const nextRegion = e.target.value as RegionCode;
                const nextCurrency = getCurrencyForRegion(nextRegion);
                const prevDefaultCountry = regionLabel(draft.region).toLowerCase();
                const shouldSyncCountry =
                  !draft.country.trim() ||
                  draft.country.trim().toLowerCase() === prevDefaultCountry;
                setDraft({
                  ...draft,
                  region: nextRegion,
                  currency: nextCurrency,
                  country: shouldSyncCountry ? regionLabel(nextRegion) : draft.country,
                  mmkFxRate:
                    nextCurrency === 'MMK'
                      ? 1
                      : fxRates[nextCurrency] || DEFAULT_FX_TO_MMK[nextCurrency],
                });
              }}
              className={fieldCls}
            >
              {REGION_OPTIONS.map((r) => {
                const cur = getCurrencyForRegion(r);
                return (
                  <option key={r} value={r}>
                    {regionLabel(r)} ({cur})
                  </option>
                );
              })}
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
            <div
              aria-readonly="true"
              className={`${fieldCls} flex items-center justify-between bg-slate-50 font-mono text-xs font-bold text-[#0B3C5D] dark:bg-[#091A2A] dark:text-[#7DD3FC]`}
            >
              <span>
                {draft.currency} · {CURRENCY_META[draft.currency].symbol}
              </span>
              <span className="font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {CURRENCY_META[draft.currency].label}
              </span>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('mmkFxRateLabel')}</label>
            {draft.currency === 'MMK' ? (
              <div
                aria-readonly="true"
                className={`${fieldCls} flex items-center bg-slate-50 font-mono text-xs font-medium text-slate-500 dark:bg-[#091A2A] dark:text-slate-400`}
              >
                {t('mmkLocalCurrencyHint')}
              </div>
            ) : (
              <input
                type="number"
                step="0.01"
                required
                value={draft.mmkFxRate}
                onChange={(e) => setDraft({ ...draft, mmkFxRate: parseFloat(e.target.value) || 0 })}
                className={`${fieldCls} font-mono tabular-nums`}
              />
            )}
          </div>
        </div>
        <div className="space-y-2.5 rounded-xl border border-[#0B3C5D]/20 bg-[#FAFDFE] p-3 dark:border-sky-300/20 dark:bg-[#091A2A]">
          <div>
            <p className="text-xs font-extrabold text-[#0B3C5D] dark:text-[#7DD3FC]">
              {t('facilityAddressLabel')} *
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {t('facilityAddressSeriousHint')}
            </p>
          </div>
          <div>
            <label htmlFor="fac-address-1" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              {t('addressLine1Label')} *
            </label>
            <input
              id="fac-address-1"
              required
              value={facAddrLine1}
              onChange={(e) => setFacAddrLine1(e.target.value)}
              placeholder="House / Building no., street name"
              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/25 dark:bg-[#0A1A2A] dark:text-white dark:focus:border-[#38BDF8]"
            />
          </div>
          <div>
            <label htmlFor="fac-address-2" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              {t('addressLine2Label')}
            </label>
            <input
              id="fac-address-2"
              value={facAddrLine2}
              onChange={(e) => setFacAddrLine2(e.target.value)}
              placeholder="Suite, floor, district, landmark, postal code"
              className="mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]"
            />
          </div>
          {combinedFacilityAddress && (
            <div className="rounded-lg border border-[#0B3C5D]/12 bg-white px-3 py-2 dark:border-sky-300/15 dark:bg-[#0D2134]">
              <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t('formattedPreviewLabel')}
              </p>
              <FormattedAddress
                address={combinedFacilityAddress}
                city={draft.city}
                country={draft.country}
                showCityCountry
                className="text-xs font-bold leading-snug text-[#0B3C5D] dark:text-white"
                secondaryClassName="text-[11px] font-medium leading-snug text-slate-700 dark:text-slate-300"
              />
            </div>
          )}
        </div>
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-sky-300/15 dark:bg-[#091A2A]/70">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {t('pickupAddressLabel')}
          </p>
          <div>
            <label htmlFor="fac-pickup-1" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('pickupAddressLine1Label')}
            </label>
            <input
              id="fac-pickup-1"
              value={pickupAddrLine1}
              onChange={(e) => setPickupAddrLine1(e.target.value)}
              placeholder="House / Building no., street name"
              className={fieldCls}
            />
          </div>
          <div>
            <label htmlFor="fac-pickup-2" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {t('pickupAddressLine2Label')}
            </label>
            <input
              id="fac-pickup-2"
              value={pickupAddrLine2}
              onChange={(e) => setPickupAddrLine2(e.target.value)}
              placeholder="Floor, unit, district, landmark (optional)"
              className={fieldCls}
            />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3 dark:border-sky-300/15 dark:bg-[#091A2A]/75">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <label
                htmlFor="fac-tips"
                className="flex items-center gap-1.5 text-xs font-bold text-[#0B3C5D] dark:text-sky-200"
              >
                <Info className="h-3.5 w-3.5 shrink-0 text-[#0A7EA4]" aria-hidden="true" />
                {t('addressFormatTipsTitle')}
              </label>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {customFormatEnabled
                  ? t('addressFormatCustomActive')
                  : t('addressFormatAutoHint')}
              </p>
            </div>
            {customFormatEnabled ? (
              <button
                type="button"
                onClick={handleResetToAutoFormat}
                className="pressable rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 dark:border-sky-300/20 dark:bg-[#0D2134] dark:text-slate-200 dark:hover:bg-white/10"
              >
                {t('addressFormatResetAutoBtn')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleEnableCustomFormat}
                className="pressable rounded-lg border border-[#0B3C5D]/20 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3C5D] hover:bg-[#E9F5FA] dark:border-sky-300/25 dark:bg-[#0D2134] dark:text-sky-200 dark:hover:bg-sky-950/60"
              >
                {t('addressFormatCustomizeBtn')}
              </button>
            )}
          </div>

          {customFormatEnabled ? (
            <textarea
              id="fac-tips"
              rows={5}
              value={draft.addressFormatTips || ''}
              onChange={(e) => setDraft({ ...draft, addressFormatTips: e.target.value })}
              placeholder={autoFormatGuide}
              className="mt-2.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/25 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          ) : null}

          {effectiveFormatGuide ? (
            <div className="mt-2.5 rounded-lg border border-slate-200/80 bg-white px-3 py-2 dark:border-sky-300/12 dark:bg-[#0D2134]">
              <FormattedAddressGuide text={effectiveFormatGuide} />
            </div>
          ) : (
            <p className="mt-2 text-[11px] italic text-slate-400 dark:text-slate-500">
              {t('addressFormatFillAddressHint')}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="fac-hours" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            {t('hoursLabel')}
          </label>
          <input
            id="fac-hours"
            value={draft.operatingHours}
            onChange={(e) => setDraft({ ...draft, operatingHours: e.target.value })}
            placeholder="Mon–Sat · 09:00–18:00"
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
            className="min-h-[42px] flex-1 rounded-xl bg-[#0B3C5D] text-sm font-semibold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            {saving ? 'Saving…' : t('saveFacility')}
          </button>
        </div>
        </form>
      </div>
    </ModalPortal>
  );
}

function StatusUpdateModal({
  booking,
  facility,
  rateCard,
  promoCodes,
  onClose,
  onSave,
}: {
  booking: PackageBooking;
  facility?: Facility;
  rateCard: RateCardItem[];
  promoCodes: import('../types/domain').PromoCode[];
  onClose: () => void;
  onSave: (
    nextStatus: PackageStatus,
    location: string,
    note: string,
    pricingConfirmation?: StatusPricingConfirmation,
  ) => Promise<{ ok: boolean; error?: string }>;
}) {
  const { t, packageStatusLabel } = useI18n();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusValue, setStatusValue] = useState<PackageStatus>(
    booking.status === 'booked' ? 'received' : booking.status,
  );
  const [statusLocation, setStatusLocation] = useState(facility?.name || '');
  const [statusNote, setStatusNote] = useState('');
  const [items, setItems] = useState<PackageItem[]>(() =>
    booking.items.map((item) => ({ ...item })),
  );
  const [weightInput, setWeightInput] = useState<string>(() => {
    if (booking.confirmedWeightKg !== undefined) return String(booking.confirmedWeightKg);
    const kgSum = calculateTotalWeightKg(booking.items);
    return kgSum > 0 ? String(kgSum) : '';
  });

  const needsScaleConfirm =
    statusValue === 'received' ||
    (statusValue !== 'booked' && !isPricingConfirmed(booking));

  const totals = useMemo(() => {
    const raw = calculateBookingTotals(items, booking.currency, booking.mmkFxRateSnapshot);
    const matchedPromo = booking.promoCodeUsed
      ? promoCodes.find(
          (p) => p.code.trim().toUpperCase() === booking.promoCodeUsed?.trim().toUpperCase(),
        ) ?? null
      : null;
    const discounted = calculateBookingDiscounts({
      subtotal: raw.subtotal,
      handlingFee: raw.handlingFee,
      currency: booking.currency,
      fxRateToMmk: booking.mmkFxRateSnapshot,
      tierDiscountPercent: booking.tierDiscountPercent ?? 0,
      promo: matchedPromo,
    });
    return {
      subtotal: raw.subtotal,
      handlingFee: raw.handlingFee,
      subtotalAmount: discounted.subtotalAmount,
      tierDiscountPercent: discounted.tierDiscountPercent,
      tierDiscountAmount: discounted.tierDiscountAmount,
      promoDiscountAmount: discounted.promoDiscountAmount,
      finalTotalAmount: discounted.finalTotalAmount,
      totalAmount: discounted.finalTotalAmount,
      totalMmkSnapshot: discounted.finalTotalMmk,
    };
  }, [
    booking.currency,
    booking.mmkFxRateSnapshot,
    booking.promoCodeUsed,
    booking.tierDiscountPercent,
    items,
    promoCodes,
  ]);

  const updateItemLine = (idx: number, patch: Partial<PackageItem>) => {
    setItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const merged = { ...item, ...patch };
        const preset = rateCard.find((r) => r.id === merged.rateCardItemId);
        const lineTotal = calculatePackageItemLineTotal(
          {
            id: merged.rateCardItemId,
            itemType: merged.itemType,
            unit: merged.unit,
            rate: merged.unitRate,
            minCharge:
              preset && preset.rate === merged.unitRate && preset.unit === merged.unit
                ? preset.minCharge
                : undefined,
          },
          merged.quantity,
        );
        return { ...merged, lineTotal };
      }),
    );
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    const parsedWeight = parseFloat(weightInput);
    const confirmedWeightKg =
      Number.isFinite(parsedWeight) && parsedWeight > 0
        ? parsedWeight
        : calculateTotalWeightKg(items) || undefined;

    setSaving(true);
    try {
      let res: { ok: boolean; error?: string };
      if (needsScaleConfirm) {
        const autoNote =
          statusNote.trim() ||
          `Weighed${confirmedWeightKg ? ` (${confirmedWeightKg} kg)` : ''} and final due confirmed at ${formatMoney(totals.totalAmount, booking.currency)}.`;
        res = await onSave(statusValue, statusLocation, autoNote, {
          items,
          subtotal: totals.subtotal,
          handlingFee: totals.handlingFee,
          subtotalAmount: totals.subtotalAmount,
          tierDiscountPercent: totals.tierDiscountPercent,
          tierDiscountAmount: totals.tierDiscountAmount,
          promoDiscountAmount: totals.promoDiscountAmount,
          finalTotalAmount: totals.finalTotalAmount,
          totalAmount: totals.totalAmount,
          totalMmkSnapshot: totals.totalMmkSnapshot,
          pricingConfirmed: true,
          confirmedWeightKg,
        });
      } else {
        res = await onSave(statusValue, statusLocation, statusNote);
      }
      if (!res.ok) {
        setError(res.error || 'Could not update package status.');
      }
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]';

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
      >
        <form
          onSubmit={handleConfirm}
          className="animate-sheet-up pb-safe max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                <CountryFlag region={facility?.region} className="h-3.5 w-5" />
                {booking.trackingCode} · {booking.currency}
              </p>
              <h2 className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
                {t('updateTrackingStatus')}
              </h2>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              aria-label="Close status update dialog"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="upd-status" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('newStatus')}
              </label>
              <select
                id="upd-status"
                value={statusValue}
                onChange={(e) => setStatusValue(e.target.value as PackageStatus)}
                className={fieldCls}
              >
                {STATUS_SEQUENCE.map((st) => (
                  <option key={st} value={st}>
                    {packageStatusLabel(st)}
                  </option>
                ))}
              </select>
            </div>

            {needsScaleConfirm && (
              <section className="space-y-3 rounded-2xl border border-[#0A7EA4]/25 bg-[#E9F5FA]/60 p-3.5 dark:border-sky-300/20 dark:bg-[#091A2A]">
                <div className="flex items-start gap-2">
                  <Scale className="mt-0.5 h-4 w-4 shrink-0 text-[#0A7EA4] dark:text-sky-300" aria-hidden="true" />
                  <div>
                    <h3 className="text-xs font-bold text-[#0B3C5D] dark:text-sky-200">
                      {t('hubScaleConfirmTitle')}
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {t('hubScaleConfirmSub')}
                    </p>
                  </div>
                </div>

                <div>
                  <label htmlFor="upd-weight" className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    {t('actualWeightKgLabel')}
                  </label>
                  <input
                    id="upd-weight"
                    type="number"
                    step="0.01"
                    min="0"
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    placeholder="e.g. 4.8"
                    className={`${fieldCls} font-mono tabular-nums`}
                  />
                </div>

                <div className="space-y-2">
                  {items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-xs dark:border-sky-300/15 dark:bg-[#0D2134]"
                    >
                      <p className="font-semibold text-slate-800 dark:text-slate-100">
                        {item.itemType}
                      </p>
                      <div className="mt-1.5 grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                            {t('qtyLabel', { unit: item.unit })}
                          </label>
                          <input
                            type="number"
                            step={item.unit === 'kg' ? 'any' : '1'}
                            min="0.1"
                            value={item.quantity}
                            onChange={(e) =>
                              updateItemLine(idx, {
                                quantity: Math.max(0, parseFloat(e.target.value) || 0),
                              })
                            }
                            className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 dark:text-slate-400">
                            {t('unitRateLabel')}
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={item.unitRate}
                            onChange={(e) =>
                              updateItemLine(idx, {
                                unitRate: Math.max(0, parseFloat(e.target.value) || 0),
                              })
                            }
                            className="mt-0.5 min-h-[34px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100"
                          />
                        </div>
                        <div className="flex flex-col justify-end text-right">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                            {t('colTotal')}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#0B3C5D] tabular-nums dark:text-[#7DD3FC]">
                            {formatMoney(item.lineTotal, booking.currency)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5 border-t border-[#0A7EA4]/20 pt-2 text-xs">
                  {(totals.tierDiscountAmount > 0 || totals.promoDiscountAmount > 0) && (
                    <div className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <div className="flex justify-between">
                        <span>{t('subtotalLabel')}</span>
                        <span className="font-mono tabular-nums">{formatMoney(totals.subtotalAmount, booking.currency)}</span>
                      </div>
                      {totals.tierDiscountAmount > 0 && (
                        <div className="flex justify-between text-[#0A7EA4] dark:text-sky-300">
                          <span>{t('tierDiscountLine', { tier: 'Member', percent: totals.tierDiscountPercent })}</span>
                          <span className="font-mono tabular-nums">-{formatMoney(totals.tierDiscountAmount, booking.currency)}</span>
                        </div>
                      )}
                      {totals.promoDiscountAmount > 0 && booking.promoCodeUsed && (
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                          <span>{t('promoDiscountLine', { code: booking.promoCodeUsed })}</span>
                          <span className="font-mono tabular-nums">-{formatMoney(totals.promoDiscountAmount, booking.currency)}</span>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex items-baseline justify-between">
                    <span className="font-bold text-[#0B3C5D] dark:text-slate-100">
                      {t('confirmedDueLabel')} ({booking.currency})
                    </span>
                    <div className="text-right">
                      <p className="font-mono text-base font-extrabold text-[#F26430] tabular-nums dark:text-[#FF8C3B]">
                        {formatMoney(totals.totalAmount, booking.currency)}
                      </p>
                      {booking.currency !== 'MMK' && (
                        <p className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                          ≈ {formatMoney(totals.totalMmkSnapshot, 'MMK')}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}

            <div>
              <label htmlFor="upd-loc" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('locationLabel')}
              </label>
              <input
                id="upd-loc"
                type="text"
                value={statusLocation}
                onChange={(e) => setStatusLocation(e.target.value)}
                className={fieldCls}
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
                className={fieldCls}
              />
            </div>
            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={saving}
              className={`pressable min-h-[46px] w-full rounded-xl text-sm font-bold text-white disabled:opacity-60 ${
                needsScaleConfirm
                  ? 'bg-[#F26430] hover:bg-[#DC501F]'
                  : 'bg-[#0B3C5D] hover:bg-[#072942] dark:bg-[#0A7EA4] dark:hover:bg-[#086788]'
              }`}
            >
              {saving ? 'Saving…' : needsScaleConfirm ? t('confirmPriceAndSaveBtn') : t('saveStatus')}
            </button>
          </div>
        </form>
      </div>
    </ModalPortal>
  );
}

function TripEditorModal({
  trip,
  isNew,
  existingTrips,
  facilities,
  onClose,
  onSave,
}: {
  trip: ShipmentTrip;
  isNew: boolean;
  existingTrips: ShipmentTrip[];
  facilities: Facility[];
  onClose: () => void;
  onSave: (trip: ShipmentTrip) => Promise<{ ok: boolean; error?: string }>;
}) {
  const { t, tripStatusLabel } = useI18n();
  const [draft, setDraft] = useState<ShipmentTrip>(trip);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedFacility = facilities.find((f) => f.id === draft.facilityId);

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

  const handleFacilityChange = (facilityId: string) => {
    const fac = facilities.find((f) => f.id === facilityId);
    setDraft((prev) => {
      let nextDestination = prev.destinationCity;
      if (isNew && fac) {
        const lowerDest = prev.destinationCity.trim().toLowerCase();
        if (fac.region === 'MM' && (!lowerDest || lowerDest === 'myanmar' || lowerDest === 'yangon')) {
          nextDestination = 'Thailand';
        } else if (
          fac.region !== 'MM' &&
          (!lowerDest || lowerDest === (fac.country || '').toLowerCase())
        ) {
          nextDestination = 'Myanmar';
        }
      }
      return {
        ...prev,
        facilityId,
        originCity: fac?.city || prev.originCity,
        destinationCity: nextDestination,
        tripCode: isNew
          ? generateUniqueTripCode(fac, prev.departureDate, existingTrips, prev.id)
          : prev.tripCode,
      };
    });
  };

  const handleDepartureDateChange = (dateStr: string) => {
    if (!dateStr) return;
    const departureIso = `${dateStr}T06:00:00Z`;
    const fac = facilities.find((f) => f.id === draft.facilityId);
    setDraft((prev) => {
      const nextStatus = isTripClosed(prev.status)
        ? prev.status
        : resolveEffectiveTripStatus({ status: 'scheduled', departureDate: departureIso });
      const prevCutoff = prev.cutoffDate.slice(0, 10);
      const nextCutoff =
        isNew || prevCutoff > dateStr ? computeDefaultCutoffDate(departureIso) : prev.cutoffDate;
      return {
        ...prev,
        departureDate: departureIso,
        cutoffDate: nextCutoff,
        status: nextStatus,
        tripCode: isNew
          ? generateUniqueTripCode(fac, departureIso, existingTrips, prev.id)
          : prev.tripCode,
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    if (!draft.facilityId) {
      setError('Please select a facility hub first (create a hub under Facilities if none exist).');
      return;
    }
    if (!draft.tripCode.trim() || draft.tripCode.trim().length < 4) {
      setError('Trip code must be at least 4 characters.');
      return;
    }
    if (draft.cutoffDate.slice(0, 10) > draft.departureDate.slice(0, 10)) {
      setError(t('errCutoffAfterDeparture'));
      return;
    }
    const fac = facilities.find((f) => f.id === draft.facilityId);
    const computedStatus = isTripClosed(draft.status)
      ? draft.status
      : resolveEffectiveTripStatus({ status: 'scheduled', departureDate: draft.departureDate });
    if (!draft.destinationCity.trim()) {
      setError('Destination country or city is required.');
      return;
    }
    setSaving(true);
    try {
      const res = await onSave({
        ...draft,
        status: computedStatus,
        originCity: draft.originCity.trim() || fac?.city || 'Origin',
        destinationCity: draft.destinationCity.trim(),
      });
      if (!res.ok) {
        setError(res.error || 'Could not save trip.');
      }
    } finally {
      setSaving(false);
    }
  };

  const fieldCls =
    'mt-1 min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0B3C5D] focus:outline-none dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-slate-100 dark:focus:border-[#38BDF8]';

  return (
    <ModalPortal>
      <div
        className="animate-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-[2px] dark:bg-black/70 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
      >
        <form
          onSubmit={handleSubmit}
          className="animate-sheet-up pb-safe max-h-[90dvh] w-full max-w-xl space-y-3 overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 dark:border-sky-300/15 dark:bg-[#0D2134] sm:rounded-2xl"
        >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isNew ? t('newShipmentTrip') : `${t('editTripPrefix')} ${draft.tripCode}`}
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close trip editor"
            className="p-1.5 text-slate-500 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Auto-generated unique Trip ID banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0A7EA4]/20 bg-[#E9F5FA]/70 px-3.5 py-2.5 dark:border-sky-300/20 dark:bg-[#091A2A]">
          <div>
            <p className="text-[11px] font-semibold text-[#0A7EA4] dark:text-sky-300">
              {t('tripCodeAutoLabel')}
            </p>
            <p className="mt-0.5 flex items-center gap-2 font-mono text-base font-extrabold text-[#0B3C5D] tabular-nums dark:text-white">
              <CountryFlag region={selectedFacility?.region} className="h-3.5 w-5" />
              {draft.tripCode}
            </p>
          </div>
          <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            {isNew ? t('tripCodeFormatHint') : t('tripCodeLockedHint')}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('facilityLabel')}</label>
            <select
              value={draft.facilityId}
              onChange={(e) => handleFacilityChange(e.target.value)}
              className={fieldCls}
            >
              {facilities.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('autoStatusLabel')}
            </label>
            {(() => {
              const liveStatus = isTripClosed(draft.status)
                ? draft.status
                : resolveEffectiveTripStatus({
                    status: 'scheduled',
                    departureDate: draft.departureDate,
                  });
              const toneCls =
                liveStatus === 'boarding'
                  ? 'border-orange-200 bg-orange-50 text-[#C2410C] dark:border-orange-500/30 dark:bg-orange-950/40 dark:text-orange-300'
                  : liveStatus === 'departed'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : liveStatus === 'arrived'
                      ? 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      : 'border-[#0A7EA4]/25 bg-[#E9F5FA] text-[#0B3C5D] dark:border-sky-300/25 dark:bg-sky-950/50 dark:text-sky-200';
              return (
                <>
                  <div
                    className={`mt-1 flex min-h-[40px] items-center rounded-lg border px-3 text-sm font-bold ${toneCls}`}
                  >
                    {tripStatusLabel(liveStatus)}
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                    {isTripClosed(liveStatus)
                      ? t('autoStatusHintClosed')
                      : t('autoStatusHintPreDispatch')}
                  </p>
                </>
              );
            })()}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('departureDateLabel')}</label>
            <input
              type="date"
              required
              value={draft.departureDate.slice(0, 10)}
              onChange={(e) => handleDepartureDateChange(e.target.value)}
              className={`${fieldCls} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">{t('cargoCutoff')}</label>
            <input
              type="date"
              required
              value={draft.cutoffDate.slice(0, 10)}
              onChange={(e) => {
                if (!e.target.value) return;
                setDraft({ ...draft, cutoffDate: `${e.target.value}T12:00:00Z` });
              }}
              className={`${fieldCls} font-mono`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="trip-dest" className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              {t('destinationCountryLabel')}
            </label>
            <input
              id="trip-dest"
              list="dropswift-destination-presets"
              required
              value={draft.destinationCity}
              onChange={(e) => setDraft({ ...draft, destinationCity: e.target.value })}
              placeholder={t('destinationCountryPlaceholder')}
              className={fieldCls}
            />
            <datalist id="dropswift-destination-presets">
              {DESTINATION_PRESETS.map((preset) => (
                <option key={preset} value={preset} />
              ))}
            </datalist>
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

        {/* Rate card items */}
        <div className="border-t border-slate-100 pt-3 dark:border-sky-300/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('rateCardItemsLabel')}
              {selectedFacility && (
                <span className="ml-1.5 font-mono text-[11px] font-bold text-[#0A7EA4] dark:text-[#7DD3FC]">
                  ({selectedFacility.currency} · {CURRENCY_META[selectedFacility.currency].symbol})
                </span>
              )}
            </span>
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
                  aria-label={`Rate in ${selectedFacility?.currency || 'native currency'}`}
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
            className="min-h-[42px] flex-1 rounded-xl bg-[#0B3C5D] text-sm font-semibold text-white hover:bg-[#072942] disabled:opacity-60 dark:bg-[#0A7EA4] dark:hover:bg-[#086788]"
          >
            {saving ? 'Saving…' : t('saveTrip')}
          </button>
        </div>
        </form>
      </div>
    </ModalPortal>
  );
}
