import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { Download, Home, Package, Settings, User, WifiOff } from 'lucide-react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { Avatar } from './components/Avatar';
import { BrandLogo } from './components/BrandLogo';
import {
  CookieConsentBanner,
  getStoredCookieConsent,
  saveCookieConsent,
  type CookieConsentChoice,
} from './components/CookieConsentBanner';
import { HomeView } from './components/HomeView';
import { InstallAutoBanner } from './components/InstallSheet';
import { NotificationBell } from './components/NotificationBell';
import { hasSeenOnboarding, OnboardingModal } from './components/OnboardingModal';
import { RewardEarnedModal } from './components/RewardEarnedModal';
import { AppProvider, useApp } from './context/AppContext';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useI18n } from './i18n/translations';
import { consumePendingAiDraft, type AiBookingDraftCard, type AiTabTarget } from './lib/aiAssistant';
import type { Facility, RewardNotification, ShipmentTrip } from './types/domain';

function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk \d+ failed|error loading dynamically imported module/i.test(
    msg,
  );
}

function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (firstError) {
      if (!isDynamicImportError(firstError)) throw firstError;
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      return await factory();
    }
  });
}

const AdminDashboard = lazyWithRetry(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const AuthModal = lazyWithRetry(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal })),
);
const BookingModal = lazyWithRetry(() =>
  import('./components/BookingModal').then((m) => ({ default: m.BookingModal })),
);
const InstallGuideSheet = lazyWithRetry(() =>
  import('./components/InstallSheet').then((m) => ({ default: m.InstallGuideSheet })),
);
const PackagesView = lazyWithRetry(() =>
  import('./components/PackagesView').then((m) => ({ default: m.PackagesView })),
);
const ProfileView = lazyWithRetry(() =>
  import('./components/ProfileView').then((m) => ({ default: m.ProfileView })),
);
const SettingsView = lazyWithRetry(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView })),
);

type Tab = 'home' | 'packages' | 'profile' | 'settings';

interface PendingAction {
  type: 'tab' | 'book' | 'draft';
  tab?: Tab;
  trip?: ShipmentTrip;
  facility?: Facility;
  draft?: AiBookingDraftCard;
}

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return path === '/admin' || path.startsWith('/admin/') || hash === '#/admin';
}

function ViewFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center p-8">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#0A7EA4] border-t-transparent" />
    </div>
  );
}

function DropSwiftShell() {
  const {
    isReady,
    currentUser,
    state,
    facilitiesById,
    loyaltyConfig,
    activeRewardNotification,
    unseenRewardNotifications,
    markRewardNotificationSeen,
  } = useApp();
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const pwa = usePWAInstall();

  const [activeTab, setActiveTab] = useState<Tab>('home');
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminPath());

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authReason, setAuthReason] = useState<string | undefined>(undefined);
  const [authInitialMode, setAuthInitialMode] = useState<'signin' | 'signup'>('signin');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const [showOnboarding, setShowOnboarding] = useState<boolean>(() =>
    !isAdminPath() && !hasSeenOnboarding(),
  );
  const [cookieChoice, setCookieChoice] = useState<CookieConsentChoice | null>(() =>
    getStoredCookieConsent(),
  );
  const [forceCookieBanner, setForceCookieBanner] = useState(false);

  const [bookingTarget, setBookingTarget] = useState<{
    trip: ShipmentTrip;
    facility: Facility;
    draftItems?: AiBookingDraftCard['items'];
    promoCode?: string;
  } | null>(null);
  const [confirmationToast, setConfirmationToast] = useState<string | null>(null);
  const [newlyBookedCode, setNewlyBookedCode] = useState<string | null>(null);
  const [receiptTargetCode, setReceiptTargetCode] = useState<string | null>(null);

  useEffect(() => {
    const syncRoute = () => setIsAdminRoute(isAdminPath());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  const enterAdminPortal = () => {
    if (window.location.pathname !== '/admin') {
      window.history.pushState(null, '', '/admin');
    }
    setIsAdminRoute(true);
  };

  const exitAdminPortal = () => {
    if (isAdminPath()) {
      window.history.pushState(null, '', '/');
    }
    setIsAdminRoute(false);
  };

  if (!isReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#F4F8FB] dark:bg-[#071521]">
        <div className="h-14 w-14 rounded-2xl bg-white p-1 dark:bg-[#0E2439] dark:ring-1 dark:ring-sky-300/15">
          <BrandLogo alt="DropSwift" />
        </div>
        <p className="font-display text-sm font-semibold text-[#0B3C5D] dark:text-slate-100">
          {t('loadingApp')}
        </p>
      </div>
    );
  }

  // Dedicated Admin Console route (/admin or #/admin) with its own login portal
  if (isAdminRoute) {
    return (
      <Suspense fallback={<ViewFallback />}>
        <AdminDashboard onExit={exitAdminPortal} />
      </Suspense>
    );
  }

  const handleTabClick = (tab: Tab) => {
    if (tab === 'home' || tab === 'settings') {
      setActiveTab(tab);
      return;
    }
    if (!currentUser) {
      setPendingAction({ type: 'tab', tab });
      setAuthInitialMode('signin');
      setAuthReason(
        tab === 'packages' ? t('authReasonPackages') : t('authReasonProfile'),
      );
      setAuthModalOpen(true);
      return;
    }
    setActiveTab(tab);
  };

  const handleBookRequest = (trip: ShipmentTrip, facility: Facility) => {
    if (!currentUser) {
      setPendingAction({ type: 'book', trip, facility });
      setAuthInitialMode('signup');
      setAuthReason(t('authReasonBook', { tripCode: trip.tripCode }));
      setAuthModalOpen(true);
      return;
    }
    setBookingTarget({ trip, facility });
  };

  const handleAuthSuccess = () => {
    const action = pendingAction;
    setPendingAction(null);
    if (!action) {
      const savedDraft = consumePendingAiDraft();
      if (savedDraft) {
        const trip = state.trips.find((tr) => tr.id === savedDraft.tripId);
        const facility = facilitiesById[savedDraft.facilityId];
        if (trip && facility) {
          setBookingTarget({
            trip,
            facility,
            draftItems: savedDraft.items,
            promoCode: savedDraft.promoCodeUsed,
          });
        }
      }
      return;
    }
    if (action.type === 'tab' && action.tab) {
      setActiveTab(action.tab);
    } else if (action.type === 'book' && action.trip && action.facility) {
      setBookingTarget({ trip: action.trip, facility: action.facility });
    } else if (action.type === 'draft' && action.draft) {
      consumePendingAiDraft();
      const trip = state.trips.find((tr) => tr.id === action.draft!.tripId);
      const facility = facilitiesById[action.draft.facilityId];
      if (trip && facility) {
        setBookingTarget({
          trip,
          facility,
          draftItems: action.draft.items,
          promoCode: action.draft.promoCodeUsed,
        });
      }
    }
  };

  const handleAiNavigate = (tab: AiTabTarget) => {
    if (tab === 'admin') {
      if (currentUser?.role === 'admin') {
        enterAdminPortal();
      }
      return;
    }
    const mapped: Tab = tab === 'package' ? 'packages' : tab;
    handleTabClick(mapped);
  };

  const handleAiOpenAuth = (
    reason: string,
    afterAuth?: { type: 'tab'; tab: AiTabTarget } | { type: 'draft'; draft: AiBookingDraftCard },
  ) => {
    setAuthReason(reason);
    if (afterAuth?.type === 'draft') {
      setAuthInitialMode('signup');
      setPendingAction({ type: 'draft', draft: afterAuth.draft });
    } else if (afterAuth?.type === 'tab' && afterAuth.tab !== 'admin') {
      setAuthInitialMode('signin');
      setPendingAction({
        type: 'tab',
        tab: afterAuth.tab === 'package' ? 'packages' : afterAuth.tab,
      });
    } else {
      setAuthInitialMode('signin');
    }
    setAuthModalOpen(true);
  };

  const handleAiViewPackage = (trackingCode: string) => {
    if (!currentUser) {
      setAuthInitialMode('signin');
      setAuthReason(t('authReasonPackages'));
      setPendingAction({ type: 'tab', tab: 'packages' });
      setAuthModalOpen(true);
      return;
    }
    setNewlyBookedCode(trackingCode);
    setActiveTab('packages');
  };

  const handleBooked = (trackingCode: string) => {
    setConfirmationToast(t('bookingToast', { trackingCode }));
    setNewlyBookedCode(trackingCode);
    setActiveTab('packages');
    setTimeout(() => {
      setConfirmationToast((curr) =>
        curr?.includes(trackingCode) ? null : curr,
      );
    }, 4500);
  };

  const handleRewardViewReceipt = (notification: RewardNotification) => {
    markRewardNotificationSeen(notification.id);
    const hasBooking = Boolean(
      currentUser &&
        state.bookings.some(
          (b) =>
            b.userId === currentUser.id &&
            b.trackingCode.trim().toUpperCase() === notification.trackingCode.trim().toUpperCase(),
        ),
    );
    if (hasBooking) {
      setReceiptTargetCode(notification.trackingCode);
      setActiveTab('profile');
    } else {
      setNewlyBookedCode(notification.trackingCode);
      setActiveTab('packages');
    }
  };

  const showRewardModal = Boolean(
    currentUser &&
      activeRewardNotification &&
      (activeTab === 'home' || activeTab === 'packages' || activeTab === 'profile') &&
      !authModalOpen &&
      !bookingTarget &&
      !showOnboarding &&
      !pwa.showGuideSheet,
  );

  return (
    <div className="min-h-screen bg-[#F4F8FB] dark:bg-[#071521]">
      {/* Full-width responsive shell: mobile-first stacked, full-layout on desktop */}
      <div className="relative flex min-h-screen w-full flex-col">
        {/* Sticky top navigation bar */}
        <header className="pt-safe sticky top-0 z-30 w-full shrink-0 border-b border-[#0B3C5D]/10 bg-white/95 backdrop-blur-md dark:border-sky-300/12 dark:bg-[#0B1D2E]/95">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:h-16 md:px-6">
            <div className="flex items-center gap-8">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="pressable flex shrink-0 items-center gap-2 whitespace-nowrap"
                aria-label="DropSwift home"
              >
                <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 dark:bg-transparent">
                  <BrandLogo alt="" />
                </span>
                <span className="font-display text-lg font-extrabold tracking-tight text-[#0B3C5D] dark:text-white">
                  Drop<span className="text-[#F26430]">Swift</span>
                </span>
              </button>

              {/* Desktop inline navigation */}
              <nav className="hidden items-center gap-1 md:flex" aria-label="Desktop navigation">
                {(
                  [
                    { id: 'home', label: t('navDepartures'), Icon: Home },
                    { id: 'packages', label: t('navMyPackages'), Icon: Package },
                    { id: 'profile', label: t('navProfile'), Icon: User },
                    { id: 'settings', label: t('navSettings'), Icon: Settings },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const isActive = activeTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleTabClick(id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`pressable flex min-h-[38px] items-center gap-2 rounded-full px-3.5 text-sm font-semibold ${
                        isActive
                          ? 'bg-[#0B3C5D] text-white shadow-xs dark:bg-[#0A7EA4] dark:text-white'
                          : 'text-slate-600 hover:bg-[#E9F5FA] hover:text-[#0B3C5D] dark:text-slate-300 dark:hover:bg-sky-950/60 dark:hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 ${isActive ? 'text-[#FF8C3B]' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {!pwa.isInstalled && (
                <button
                  type="button"
                  onClick={pwa.triggerInstall}
                  aria-label={t('install')}
                  className="pressable flex h-[34px] w-[34px] items-center justify-center rounded-full border border-[#0B3C5D]/15 bg-[#E9F5FA] text-[#0B3C5D] hover:bg-[#D4ECF5] dark:border-sky-300/20 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60 md:w-auto md:gap-1.5 md:px-3"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden text-xs font-bold md:inline">{t('install')}</span>
                </button>
              )}

              {currentUser && (
                <>
                  <NotificationBell
                    userId={currentUser.id}
                    bookings={state.bookings}
                    onSelectPackage={(trackingCode) => {
                      setNewlyBookedCode(trackingCode);
                      setActiveTab('packages');
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    aria-label={t('navProfile')}
                    className="pressable rounded-full p-0.5 ring-1 ring-[#0B3C5D]/15 hover:ring-[#0A7EA4] focus-visible:outline-2 focus-visible:outline-[#0A7EA4] dark:ring-sky-300/25"
                  >
                    <Avatar
                      name={currentUser.name}
                      seed={currentUser.avatarSeed}
                      avatarUrl={currentUser.avatarUrl}
                      presetIndex={currentUser.avatarPresetIndex}
                      size={28}
                    />
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Offline state banner */}
        {!isOnline && (
          <div
            role="status"
            className="flex items-center justify-center gap-2 bg-[#F26430] px-4 py-1.5 text-xs font-semibold text-white"
          >
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            {t('offlineBanner')}
          </div>
        )}

        {/* Automatic dismissible PWA install banner when beforeinstallprompt fires */}
        {pwa.showAutoBanner && activeTab === 'home' && (
          <div className="mx-auto w-full max-w-7xl md:px-2">
            <InstallAutoBanner
              onInstall={pwa.triggerInstall}
              onDismiss={pwa.dismissBanner}
            />
          </div>
        )}

        {/* Booking confirmation toast */}
        {confirmationToast && (
          <div className="mx-auto w-full max-w-7xl px-4 md:px-6">
            <div
              role="status"
              className="animate-card-in mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-700/40 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              {confirmationToast}
            </div>
          </div>
        )}

        {/* Scrollable main content */}
        <main className="mx-auto w-full max-w-7xl flex-1 pb-28 md:pb-10">
          {activeTab === 'home' && <HomeView onBookRequest={handleBookRequest} />}
          {activeTab === 'packages' && currentUser && (
            <Suspense fallback={<ViewFallback />}>
              <PackagesView
                onExploreTrips={() => setActiveTab('home')}
                initialSelectedTrackingCode={newlyBookedCode}
                onConsumeInitialSelection={() => setNewlyBookedCode(null)}
              />
            </Suspense>
          )}
          {activeTab === 'profile' && currentUser && (
            <Suspense fallback={<ViewFallback />}>
              <ProfileView
                onOpenAdmin={enterAdminPortal}
                onSignedOut={() => setActiveTab('home')}
                initialReceiptTrackingCode={receiptTargetCode}
                onConsumeInitialReceipt={() => setReceiptTargetCode(null)}
              />
            </Suspense>
          )}
          {activeTab === 'settings' && (
            <Suspense fallback={<ViewFallback />}>
              <SettingsView
                onTriggerInstall={pwa.triggerInstall}
                isAppInstalled={pwa.isInstalled}
                onOpenIntro={() => setShowOnboarding(true)}
                onManageCookies={() => setForceCookieBanner(true)}
              />
            </Suspense>
          )}
        </main>

        {/* Mobile-only floating rounded bottom navigation dock (safe-area aware; active tab highlights icon color only, no background pill) */}
        <div className="pb-safe pointer-events-none fixed bottom-0 left-1/2 z-30 flex w-full max-w-md -translate-x-1/2 justify-center px-4 pb-3 md:hidden">
          <nav
            aria-label="Primary navigation"
            className="pointer-events-auto grid w-full max-w-[380px] grid-cols-4 items-center rounded-full border border-[#0B3C5D]/12 bg-white/95 p-1.5 shadow-[0_10px_30px_rgba(11,60,93,0.16)] backdrop-blur-md dark:border-sky-300/15 dark:bg-[#0D2134]/95 dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
          >
            {(
              [
                { id: 'home', label: t('navHome'), Icon: Home },
                { id: 'packages', label: t('navPackage'), Icon: Package },
                { id: 'profile', label: t('navProfile'), Icon: User },
                { id: 'settings', label: t('navSettings'), Icon: Settings },
              ] as const
            ).map(({ id, label, Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleTabClick(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`pressable flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full bg-transparent text-[11px] font-bold ${
                    isActive
                      ? 'text-[#0B3C5D] dark:text-slate-100'
                      : 'text-slate-400 hover:text-[#0B3C5D] dark:text-slate-500 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon
                    className={`h-5 w-5 transition-transform duration-200 ${
                      isActive ? 'scale-110 text-[#F26430] dark:text-[#FF8C3B]' : ''
                    }`}
                    strokeWidth={isActive ? 2.4 : 2}
                    aria-hidden="true"
                  />
                  <span className="max-w-full truncate px-1">{label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Lazy-loaded Modals & Sheets */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalOpen}
            reason={authReason}
            initialMode={authInitialMode}
            onClose={() => {
              setAuthModalOpen(false);
              setPendingAction(null);
            }}
            onSuccess={handleAuthSuccess}
          />
        </Suspense>
      )}

      {bookingTarget && (
        <Suspense fallback={null}>
          <BookingModal
            key={`${bookingTarget.trip.id}-${currentUser?.id || 'guest'}-${bookingTarget.draftItems?.length || 0}-${bookingTarget.promoCode || ''}`}
            trip={bookingTarget.trip}
            facility={bookingTarget.facility}
            initialDraftItems={bookingTarget.draftItems}
            initialPromoCode={bookingTarget.promoCode}
            onClose={() => setBookingTarget(null)}
            onBooked={handleBooked}
          />
        </Suspense>
      )}

      {pwa.showGuideSheet && (
        <Suspense fallback={null}>
          <InstallGuideSheet
            isOpen={pwa.showGuideSheet}
            isIOS={pwa.isIOS}
            canPromptNatively={pwa.canPromptNatively}
            onClose={pwa.closeGuideSheet}
            onNativeInstall={pwa.triggerInstall}
          />
        </Suspense>
      )}

      {/* First-visit intro walkthrough */}
      <OnboardingModal
        isOpen={showOnboarding}
        onComplete={() => setShowOnboarding(false)}
      />

      {/* Cookie consent banner (shown after intro closes so overlays never stack) */}
      <CookieConsentBanner
        visible={!showOnboarding && (forceCookieBanner || cookieChoice === null)}
        onChoice={(choice) => {
          saveCookieConsent(choice);
          setCookieChoice(choice);
          setForceCookieBanner(false);
        }}
      />

      {/* Transaction Complete & Points Earned Modal */}
      {showRewardModal && currentUser && activeRewardNotification && (
        <RewardEarnedModal
          notification={activeRewardNotification}
          currentUserPoints={currentUser.points ?? 0}
          loyaltyConfig={loyaltyConfig}
          queueTotalCount={unseenRewardNotifications.length}
          onViewReceipt={handleRewardViewReceipt}
          onClose={markRewardNotificationSeen}
        />
      )}

      {/* Floating DropSwift AI Assistant */}
      <AiAssistantDrawer
        variant="customer"
        onNavigateTab={handleAiNavigate}
        onOpenAuth={handleAiOpenAuth}
        onOpenBookingForm={(trip, facility, draft) => {
          if (!currentUser) {
            setAuthInitialMode('signup');
            setAuthReason(t('authReasonBook', { tripCode: trip.tripCode }));
            setPendingAction(
              draft
                ? { type: 'draft', draft }
                : { type: 'book', trip, facility },
            );
            setAuthModalOpen(true);
            return;
          }
          setBookingTarget({
            trip,
            facility,
            draftItems: draft?.items,
            promoCode: draft?.promoCodeUsed,
          });
        }}
        onViewPackage={handleAiViewPackage}
        onBookingCreated={handleBooked}
      />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <DropSwiftShell />
    </AppProvider>
  );
}
