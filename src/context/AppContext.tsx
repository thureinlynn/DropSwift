import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  clearDemoDataFromFirestore,
  commitBulkDispatchDocs,
  createBookingDoc,
  deleteBookingDoc,
  deletePromoCodeDoc,
  deliverBookingWithPointsTransaction,
  fetchOrCreateUserProfile,
  importBackupToFirestore,
  saveGlobalFxDoc,
  saveLoyaltyConfigDoc,
  seedDefaultCatalogDocs,
  seedDemoPromoCodesDocs,
  setUserRoleDocs,
  subscribeAllUsersForAdmin,
  subscribeCurrentUserDoc,
  subscribePointTransactions,
  subscribePromoCodes,
  subscribePublicCatalog,
  subscribeUserBookings,
  togglePromoCodeActiveDoc,
  updateBookingDoc,
  updateUserProfileDoc,
  upsertFacilityDoc,
  upsertPromoCodeDoc,
  upsertTripDoc,
} from '../data/firestoreService';
import {
  bulkImportExpensesBatch,
  bulkImportOfflineBookingsBatch,
  closeCashShiftTransaction,
  createAdminProxyBookingTransaction,
  deleteExpenseTransaction,
  openCashShiftTransaction,
  recordPosPaymentTransaction,
  saveExpenseTransaction,
  savePosInvoiceTransaction,
  subscribeAdminFinanceData,
  updateBookingPosStageTransaction,
  voidPosInvoiceTransaction,
} from '../data/posFirestoreService';
import { SEED_PROMO_CODES } from '../data/seed';
import { convertToMmk, DEFAULT_FX_TO_MMK, getCurrencyForRegion } from '../utils/currency';
import {
  calculateBookingDiscounts,
  computeUserTierStatus,
  DEFAULT_LOYALTY_CONFIG,
  normalizeLoyaltyConfig,
  validatePromoCode,
} from '../utils/loyalty';
import { getDemoDataBreakdown, type DropSwiftBackupPayload } from '../utils/backupData';
import { parseFirestoreErrorInfo } from '../utils/firestoreDiagnostics';
import {
  auth,
  getFirebaseErrorMessage,
  googleProvider,
  isBootstrapAdminEmail,
  isPermissionDeniedError,
} from '../lib/firebase';
import type {
  AppDataState,
  AppSettings,
  AuditLogEntry,
  BookingAddOn,
  BookingSource,
  CashShift,
  CurrencyCode,
  DiscountType,
  ExpenseCategory,
  ExpenseRecord,
  Facility,
  Invoice,
  InvoiceLineItem,
  LoyaltyConfig,
  PackageBooking,
  PackageItem,
  PackageStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentSplitPart,
  PointTransaction,
  PosIntakeStage,
  PromoCode,
  RewardNotification,
  ShipmentTrip,
  UserAccount,
  UserGender,
  VolumetricDimensions,
} from '../types/domain';
import {
  createLocalRewardNotificationRepository,
  createRewardNotificationRecord,
  enqueueRewardNotification,
  formatRouteSummary,
  getNextUnseenRewardNotification,
  getUnseenRewardNotificationsForUser,
  markRewardNotificationAsSeen,
  reconcileDeliveredRewardNotifications,
  REWARD_NOTIFICATIONS_STORAGE_KEY,
  type CreateRewardNotificationInput,
} from '../utils/rewardNotifications';
import {
  applyAutoTripStatus,
  calculateBookingTotals,
  calculateTotalWeightKg,
  canChangeAccountRole,
  generateTrackingCode,
  generateUniqueTripCode,
  isTripClosed,
  isTripCodeUnique,
  performBulkArrive,
  performBulkDispatch,
  resolveEffectiveTripStatus,
  sortTripsByNearestDeparture,
  type StatusPricingConfirmation,
  validateBookingItems,
} from '../utils/cargoLogic';
import {
  addMoney,
  calculateLineItemTotal,
  type CsvImportBookingRow,
  type CsvImportExpenseRow,
  roundCurrencyAmount,
} from '../utils/posAccounting';

const UI_PREFS_KEY = 'dropswift_ui_prefs_v1';
const LOCAL_PROMOS_KEY = 'dropswift_promo_codes_v1';
const LOCAL_PROMOS_CLEARED_KEY = 'dropswift_promos_cleared_v1';

interface CreateBookingInput {
  tripId: string;
  recipientName: string;
  recipientPhone: string;
  deliveryNotes?: string;
  items: PackageItem[];
  promoCode?: string;
}

interface AuthResult {
  ok: boolean;
  error?: string;
  user?: UserAccount;
  needsVerification?: boolean;
}

interface BookingCreateResult {
  ok: boolean;
  booking?: PackageBooking;
  error?: string;
}

interface AdminProxyBookingInput {
  tripId: string;
  existingUserId?: string;
  isWalkInCustomer: boolean;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  deliveryNotes?: string;
  adminNotes?: string;
  bookingSource: BookingSource;
  items: PackageItem[];
  actualWeightKg?: number;
  dimensionsCm?: VolumetricDimensions;
  volumetricWeightKg?: number;
  declaredValue?: number;
  addOns?: BookingAddOn[];
  discountType: DiscountType;
  discountValue: number;
  taxRatePercent: number;
  dueDate?: string;
  initialPayment?: {
    amount: number;
    method: PaymentMethod;
    splitParts?: PaymentSplitPart[];
    referenceNumber?: string;
    notes?: string;
  };
}

interface SavePosInvoiceInput {
  bookingId: string;
  invoiceId?: string;
  lineItems: InvoiceLineItem[];
  discountType: DiscountType;
  discountValue: number;
  taxRatePercent: number;
  dueDate?: string;
  notes?: string;
  confirmedWeightKg?: number;
}

interface RecordPosPaymentInput {
  invoiceId: string;
  amount: number;
  method: PaymentMethod;
  splitParts?: PaymentSplitPart[];
  referenceNumber?: string;
  shiftId?: string;
  isRefund?: boolean;
  notes?: string;
}

interface SaveExpenseInput {
  id?: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  tripId?: string;
  shiftId?: string;
  vendor?: string;
  referenceNumber?: string;
  incurredAt: string;
}

interface AppContextValue {
  isReady: boolean;
  isCatalogLoaded: boolean;
  catalogError: string | null;
  financeError: string | null;
  financePermissionDenied: boolean;
  financeDeniedCollections: string[];
  retryFinanceSubscription: () => void;
  emailVerified: boolean;
  state: AppDataState;
  sortedTrips: ShipmentTrip[];
  currentUser: UserAccount | null;
  facilitiesById: Record<string, Facility>;
  // Loyalty & Promo Collections
  promoCodes: PromoCode[];
  pointTransactions: PointTransaction[];
  loyaltyConfig: LoyaltyConfig;
  // Admin POS & Finance Collections
  invoices: Invoice[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  shifts: CashShift[];
  auditLogs: AuditLogEntry[];
  activeShift: CashShift | null;
  // Auth actions
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signUpWithEmail: (name: string, email: string, password: string, phone: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  resendVerificationEmail: () => Promise<AuthResult>;
  refreshAuthVerification: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
  updateCurrentProfile: (patch: {
    name?: string;
    phone?: string;
    gender?: UserGender;
    country?: string;
    city?: string;
  }) => Promise<AuthResult>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthResult>;
  // Settings actions
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateFxRate: (currency: Exclude<CurrencyCode, 'MMK'>, mmkRate: number) => Promise<void>;
  updateAllFxRates: (
    rates: Record<Exclude<CurrencyCode, 'MMK'>, number>,
  ) => Promise<{ ok: boolean; error?: string }>;
  // Booking actions
  createBooking: (input: CreateBookingInput) => Promise<BookingCreateResult>;
  // Admin actions
  saveFacility: (facility: Facility) => Promise<AuthResult>;
  saveTrip: (trip: ShipmentTrip) => Promise<AuthResult>;
  updateBookingDetails: (
    bookingId: string,
    patch: {
      recipientName: string;
      recipientPhone: string;
      deliveryNotes?: string;
      items: PackageItem[];
      confirmedWeightKg?: number;
    },
  ) => Promise<AuthResult>;
  deleteBooking: (bookingId: string) => Promise<AuthResult>;
  updatePackageStatus: (
    bookingId: string,
    status: PackageStatus,
    location: string,
    note: string,
    pricingConfirmation?: StatusPricingConfirmation,
  ) => Promise<AuthResult>;
  bulkDispatchTrip: (
    tripId: string,
  ) => Promise<{ dispatchedCount: number; remainingBookedCount: number; tripCode: string } | null>;
  bulkArriveTrip: (
    tripId: string,
  ) => Promise<{ arrivedCount: number; unmovedCount: number; tripCode: string } | null>;
  updateUserRole: (targetUserId: string, nextRole: 'user' | 'admin') => Promise<AuthResult>;
  seedInitialCatalog: () => Promise<{ ok: boolean; facilitiesCount?: number; tripsCount?: number; error?: string }>;
  // Proxy Booking & POS Finance Actions
  createAdminProxyBooking: (
    input: AdminProxyBookingInput,
  ) => Promise<{
    ok: boolean;
    booking?: PackageBooking;
    invoice?: Invoice;
    payment?: PaymentRecord;
    error?: string;
  }>;
  savePosInvoice: (
    input: SavePosInvoiceInput,
  ) => Promise<{ ok: boolean; invoice?: Invoice; error?: string }>;
  recordPosPayment: (
    input: RecordPosPaymentInput,
  ) => Promise<{ ok: boolean; invoice?: Invoice; payment?: PaymentRecord; error?: string }>;
  voidPosInvoice: (invoiceId: string, reason?: string) => Promise<AuthResult>;
  updateBookingPosStage: (
    bookingId: string,
    stage: PosIntakeStage,
    location: string,
    note?: string,
    confirmedWeightKg?: number,
  ) => Promise<AuthResult>;
  openCashShift: (input: {
    registerName: string;
    currency: CurrencyCode;
    openingFloat: number;
    notes?: string;
  }) => Promise<{ ok: boolean; shift?: CashShift; error?: string }>;
  closeCashShift: (input: {
    shiftId: string;
    actualClosingCash: number;
    notes?: string;
  }) => Promise<{ ok: boolean; shift?: CashShift; error?: string }>;
  saveExpense: (
    input: SaveExpenseInput,
  ) => Promise<{ ok: boolean; expense?: ExpenseRecord; error?: string }>;
  deleteExpense: (expenseId: string) => Promise<AuthResult>;
  bulkImportBookings: (
    rows: CsvImportBookingRow[],
  ) => Promise<{ ok: boolean; importedCount?: number; error?: string }>;
  bulkImportExpenses: (
    rows: CsvImportExpenseRow[],
  ) => Promise<{ ok: boolean; importedCount?: number; error?: string }>;
  importJsonBackup: (
    payload: DropSwiftBackupPayload,
  ) => Promise<{
    ok: boolean;
    facilitiesCount?: number;
    tripsCount?: number;
    bookingsCount?: number;
    expensesCount?: number;
    error?: string;
  }>;
  clearDemoData: () => Promise<{
    ok: boolean;
    deletedBookings?: number;
    deletedExpenses?: number;
    deletedTrips?: number;
    deletedFacilities?: number;
    error?: string;
  }>;
  // Loyalty & Promo Actions
  savePromoCode: (promo: PromoCode) => Promise<AuthResult>;
  togglePromoCodeActive: (promoId: string, isActive: boolean) => Promise<AuthResult>;
  deletePromoCode: (promoId: string) => Promise<AuthResult>;
  seedDemoPromoCodes: () => Promise<{ ok: boolean; count?: number; error?: string }>;
  updateLoyaltyConfig: (config: LoyaltyConfig) => Promise<AuthResult>;
  // Reward Notification Queue
  rewardNotifications: RewardNotification[];
  unseenRewardNotifications: RewardNotification[];
  activeRewardNotification: RewardNotification | null;
  markRewardNotificationSeen: (notificationId: string) => void;
  queueRewardNotification: (input: CreateRewardNotificationInput) => void;
}

const DEFAULT_SETTINGS: AppSettings = {
  showMmkEquivalent: true,
  displayCurrency: 'NATIVE',
  customFxToMmk: { ...DEFAULT_FX_TO_MMK },
  loyaltyConfig: DEFAULT_LOYALTY_CONFIG,
  language: 'en',
  theme: 'light',
};

function loadUiPrefs(): AppSettings {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      showMmkEquivalent:
        typeof parsed.showMmkEquivalent === 'boolean'
          ? parsed.showMmkEquivalent
          : DEFAULT_SETTINGS.showMmkEquivalent,
      displayCurrency: parsed.displayCurrency || 'NATIVE',
      language: parsed.language === 'my' ? 'my' : 'en',
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      customFxToMmk: { ...DEFAULT_FX_TO_MMK },
      loyaltyConfig: parsed.loyaltyConfig
        ? normalizeLoyaltyConfig(parsed.loyaltyConfig)
        : DEFAULT_LOYALTY_CONFIG,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveUiPrefs(settings: AppSettings) {
  try {
    localStorage.setItem(
      UI_PREFS_KEY,
      JSON.stringify({
        showMmkEquivalent: settings.showMmkEquivalent,
        displayCurrency: settings.displayCurrency,
        language: settings.language,
        theme: settings.theme,
        loyaltyConfig: settings.loyaltyConfig,
      }),
    );
  } catch {
    // ignore storage errors
  }
}

function loadLocalPromoCodes(): PromoCode[] {
  try {
    if (localStorage.getItem(LOCAL_PROMOS_CLEARED_KEY) === '1') {
      const rawCleared = localStorage.getItem(LOCAL_PROMOS_KEY);
      if (rawCleared) return JSON.parse(rawCleared) as PromoCode[];
      return [];
    }
    const raw = localStorage.getItem(LOCAL_PROMOS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PromoCode[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return SEED_PROMO_CODES.map((p) => ({ ...p }));
}

function saveLocalPromoCodes(promos: PromoCode[]) {
  try {
    localStorage.setItem(LOCAL_PROMOS_KEY, JSON.stringify(promos));
  } catch {
    // ignore storage errors
  }
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [isCatalogLoaded, setIsCatalogLoaded] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);

  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [trips, setTrips] = useState<ShipmentTrip[]>([]);
  const [bookings, setBookings] = useState<PackageBooking[]>([]);
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [shifts, setShifts] = useState<CashShift[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [firestorePromoCodes, setFirestorePromoCodes] = useState<PromoCode[]>([]);
  const [hasPromoSnapshot, setHasPromoSnapshot] = useState(false);
  const [promoPermissionDenied, setPromoPermissionDenied] = useState(false);
  const [localPromoCodes, setLocalPromoCodes] = useState<PromoCode[]>(() => loadLocalPromoCodes());
  const [pointTransactions, setPointTransactions] = useState<PointTransaction[]>([]);
  const [pointsPermissionDenied, setPointsPermissionDenied] = useState(false);
  const [financeError, setFinanceError] = useState<string | null>(null);
  const [financePermissionDenied, setFinancePermissionDenied] = useState(false);
  const [financeDeniedCollections, setFinanceDeniedCollections] = useState<string[]>([]);
  const [actionDeniedCollections, setActionDeniedCollections] = useState<string[]>([]);
  const [actionPermissionError, setActionPermissionError] = useState<string | null>(null);
  const [financeRetryTick, setFinanceRetryTick] = useState(0);
  const [settings, setSettings] = useState<AppSettings>(() => loadUiPrefs());
  const rewardNotificationRepo = useMemo(() => createLocalRewardNotificationRepository(), []);
  const [rewardNotifications, setRewardNotifications] = useState<RewardNotification[]>(() =>
    rewardNotificationRepo.loadAll(),
  );
  const observedBookingStatusesRef = useRef<Map<string, PackageStatus>>(new Map());
  const liveTransitionIdsRef = useRef<Set<string>>(new Set());

  const recordAdminPermissionError = useCallback(
    (err: unknown, fallbackCollection?: string) => {
      if (!isPermissionDeniedError(err)) return;
      const parsed = parseFirestoreErrorInfo(err);
      const col = parsed?.collectionName || fallbackCollection;
      if (col) {
        setActionDeniedCollections((prev) => (prev.includes(col) ? prev : [...prev, col]));
      }
      setActionPermissionError(getFirebaseErrorMessage(err));
    },
    [],
  );

  const retryFinanceSubscription = useCallback(() => {
    setFinanceError(null);
    setFinancePermissionDenied(false);
    setFinanceDeniedCollections([]);
    setActionDeniedCollections([]);
    setActionPermissionError(null);
    setPointsPermissionDenied(false);
    setPromoPermissionDenied(false);
    setFinanceRetryTick((prev) => prev + 1);
  }, []);

  const isReady = authReady;
  const emailVerified = Boolean(firebaseUser?.emailVerified);
  const isAdmin = currentUser?.role === 'admin';
  const activeShift = useMemo(() => shifts.find((s) => s.status === 'open') ?? null, [shifts]);

  // Apply light/dark theme to document root
  useEffect(() => {
    const isDark = settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#071521' : '#0B3C5D');
    }
  }, [settings.theme]);

  // Subscribe to public catalog (facilities, trips, global FX rates)
  useEffect(() => {
    let seenFacilities = false;
    let seenTrips = false;
    let settled = false;
    const markLoaded = () => {
      if (seenFacilities && seenTrips) {
        settled = true;
        setIsCatalogLoaded(true);
      }
    };

    const loadTimeout = window.setTimeout(() => {
      if (!settled) {
        setIsCatalogLoaded(true);
        setCatalogError((curr) =>
          curr ?? 'Connection to Firestore timed out. Retrying automatically in the background.',
        );
      }
    }, 10000);

    const unsub = subscribePublicCatalog({
      onFacilities: (list) => {
        window.clearTimeout(loadTimeout);
        setFacilities(list);
        setCatalogError(null);
        seenFacilities = true;
        markLoaded();
      },
      onTrips: (list) => {
        window.clearTimeout(loadTimeout);
        setTrips(list);
        setCatalogError(null);
        seenTrips = true;
        markLoaded();
      },
      onGlobalFx: (fxPatch) => {
        setSettings((prev) => ({
          ...prev,
          customFxToMmk: {
            ...prev.customFxToMmk,
            ...fxPatch,
          },
        }));
      },
      onLoyaltyConfig: (loyaltyCfg) => {
        setSettings((prev) => {
          const next = { ...prev, loyaltyConfig: loyaltyCfg };
          saveUiPrefs(next);
          return next;
        });
      },
      onError: (err) => {
        window.clearTimeout(loadTimeout);
        settled = true;
        setCatalogError(
          getFirebaseErrorMessage(
            err,
            'Could not load trips from Firestore. Check that your Firestore rules are published.',
          ),
        );
        setIsCatalogLoaded(true);
      },
    });

    const unsubPromos = subscribePromoCodes(
      (list) => {
        setFirestorePromoCodes(list);
        setHasPromoSnapshot(true);
        setPromoPermissionDenied(false);
      },
      () => {
        setPromoPermissionDenied(true);
      },
    );

    return () => {
      window.clearTimeout(loadTimeout);
      unsub();
      unsubPromos();
    };
  }, [financeRetryTick]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setFirebaseUser(fbUser);

      if (!fbUser) {
        setCurrentUser(null);
        setBookings([]);
        setAllUsers([]);
        setAuthReady(true);
        return;
      }

      const provider: 'google' | 'email' = fbUser.providerData.some(
        (p) => p.providerId === 'google.com',
      )
        ? 'google'
        : 'email';

      try {
        const profile = await fetchOrCreateUserProfile({
          uid: fbUser.uid,
          email: fbUser.email || '',
          displayName: fbUser.displayName,
          phoneNumber: fbUser.phoneNumber,
          photoURL: fbUser.photoURL,
          emailVerified: fbUser.emailVerified,
          provider,
        });
        if (!active) return;
        const googlePhoto = fbUser.photoURL?.trim() || undefined;
        setCurrentUser(
          googlePhoto ? { ...profile, avatarUrl: googlePhoto } : profile,
        );
      } catch (err) {
        console.error('Failed to hydrate user profile:', err);
        if (!active) return;
        // Fallback minimal local representation so user can sign out cleanly
        const fallbackEmail = (fbUser.email || '').toLowerCase();
        setCurrentUser({
          id: fbUser.uid,
          name: fbUser.displayName || fallbackEmail.split('@')[0] || 'Member',
          email: fallbackEmail,
          passwordHash: '',
          phone: fbUser.phoneNumber || '',
          role:
            fbUser.emailVerified && isBootstrapAdminEmail(fallbackEmail)
              ? 'admin'
              : 'user',
          authProvider: provider,
          ...(fbUser.photoURL ? { avatarUrl: fbUser.photoURL } : {}),
          avatarSeed: fbUser.uid,
          createdAt: new Date().toISOString(),
        });
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Subscribe to current user doc live (points, tier, profile updates)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const unsub = subscribeCurrentUserDoc(firebaseUser.uid, (liveUser) => {
      setCurrentUser((prev) => {
        if (!prev) return liveUser;
        return {
          ...liveUser,
          avatarUrl: prev.avatarUrl || liveUser.avatarUrl,
        };
      });
    });
    return () => unsub();
  }, [authReady, firebaseUser]);

  // Subscribe to pointTransactions once signed in
  useEffect(() => {
    if (!authReady || !firebaseUser || !currentUser) {
      setPointTransactions([]);
      setPointsPermissionDenied(false);
      return;
    }
    const unsub = subscribePointTransactions(
      firebaseUser.uid,
      isAdmin,
      (list) => {
        setPointTransactions(list);
        setPointsPermissionDenied(false);
      },
      () => {
        setPointTransactions([]);
        if (isAdmin) {
          setPointsPermissionDenied(true);
        }
      },
    );
    return () => unsub();
  }, [authReady, firebaseUser, currentUser, isAdmin, financeRetryTick]);

  // Subscribe to bookings once signed in
  useEffect(() => {
    if (!authReady || !firebaseUser || !currentUser) {
      setBookings([]);
      return;
    }
    const unsub = subscribeUserBookings(
      firebaseUser.uid,
      isAdmin,
      (list) => setBookings(list),
      (err) => {
        if (isAdmin) {
          recordAdminPermissionError(err, 'bookings');
        }
        console.error('Bookings subscription failed:', getFirebaseErrorMessage(err));
      },
    );
    return () => unsub();
  }, [authReady, firebaseUser, currentUser, isAdmin, financeRetryTick, recordAdminPermissionError]);

  // Subscribe to all users when signed in as admin
  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) {
      setAllUsers([]);
      return;
    }
    const unsub = subscribeAllUsersForAdmin(
      (list) => setAllUsers(list),
      (err) => {
        recordAdminPermissionError(err, 'users');
        console.error('Users subscription failed:', getFirebaseErrorMessage(err));
      },
    );
    return () => unsub();
  }, [authReady, firebaseUser, isAdmin, financeRetryTick, recordAdminPermissionError]);

  // Subscribe to POS & Finance collections ONLY when signed in as admin
  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) {
      setInvoices([]);
      setPayments([]);
      setExpenses([]);
      setShifts([]);
      setAuditLogs([]);
      setFinanceError(null);
      setFinancePermissionDenied(false);
      setFinanceDeniedCollections([]);
      return;
    }
    setFinanceError(null);
    setFinancePermissionDenied(false);
    setFinanceDeniedCollections([]);

    const unsub = subscribeAdminFinanceData({
      onInvoices: setInvoices,
      onPayments: setPayments,
      onExpenses: setExpenses,
      onShifts: setShifts,
      onAuditLogs: setAuditLogs,
      onSynced: (allHealthy) => {
        if (allHealthy) {
          setFinanceError(null);
          setFinancePermissionDenied(false);
          setFinanceDeniedCollections([]);
        }
      },
      onError: (err, info) => {
        const message = getFirebaseErrorMessage(err);
        setFinanceError(message);
        if (info?.permissionDenied) {
          setFinancePermissionDenied(true);
          setFinanceDeniedCollections(info.deniedCollections);
        } else {
          console.error('Finance subscription error:', message);
        }
      },
    });
    return () => unsub();
  }, [authReady, firebaseUser, isAdmin, financeRetryTick]);

  const usersForState = useMemo(() => {
    if (isAdmin && allUsers.length > 0) {
      if (!currentUser?.avatarUrl) return allUsers;
      return allUsers.map((u) =>
        u.id === currentUser.id && !u.avatarUrl
          ? { ...u, avatarUrl: currentUser.avatarUrl }
          : u,
      );
    }
    return currentUser ? [currentUser] : [];
  }, [allUsers, currentUser, isAdmin]);

  // Single source of truth: derive Open for Booking vs Closing Soon from departure date
  // while keeping persisted Departed / Arrived milestones authoritative.
  const effectiveTrips = useMemo(
    () => trips.map((trip) => applyAutoTripStatus(trip)),
    [trips],
  );

  const loyaltyConfig = useMemo(
    () => normalizeLoyaltyConfig(settings.loyaltyConfig),
    [settings.loyaltyConfig],
  );

  const promoCodes = useMemo(() => {
    if (promoPermissionDenied || !hasPromoSnapshot) {
      return localPromoCodes;
    }
    if (firestorePromoCodes.length > 0) {
      return firestorePromoCodes;
    }
    try {
      if (localStorage.getItem(LOCAL_PROMOS_CLEARED_KEY) === '1') {
        return [];
      }
    } catch {
      // ignore storage
    }
    return localPromoCodes;
  }, [firestorePromoCodes, hasPromoSnapshot, localPromoCodes, promoPermissionDenied]);

  const state = useMemo<AppDataState>(
    () => ({
      facilities,
      trips: effectiveTrips,
      bookings,
      users: usersForState,
      settings,
      promoCodes,
      pointTransactions,
    }),
    [bookings, effectiveTrips, facilities, pointTransactions, promoCodes, settings, usersForState],
  );

  const facilitiesById = useMemo(() => {
    const map: Record<string, Facility> = {};
    for (const f of facilities) map[f.id] = f;
    return map;
  }, [facilities]);

  const sortedTrips = useMemo(() => sortTripsByNearestDeparture(effectiveTrips), [effectiveTrips]);

  const queueRewardNotification = useCallback(
    (input: CreateRewardNotificationInput) => {
      const record = createRewardNotificationRecord({
        ...input,
        loyaltyConfig: input.loyaltyConfig ?? loyaltyConfig,
      });
      if (!record) return;
      setRewardNotifications((prev) => {
        const next = enqueueRewardNotification(prev, record);
        if (next !== prev) {
          rewardNotificationRepo.saveAll(next);
        }
        return next;
      });
    },
    [loyaltyConfig, rewardNotificationRepo],
  );

  const markRewardNotificationSeen = useCallback(
    (notificationId: string) => {
      setRewardNotifications((prev) => {
        const next = markRewardNotificationAsSeen(prev, notificationId);
        if (next !== prev) {
          rewardNotificationRepo.saveAll(next);
        }
        return next;
      });
    },
    [rewardNotificationRepo],
  );

  // Sync delivered bookings into the user's reward notification queue (supports cross-device updates)
  useEffect(() => {
    if (!currentUser) {
      observedBookingStatusesRef.current.clear();
      liveTransitionIdsRef.current.clear();
      return;
    }

    const prevMap = observedBookingStatusesRef.current;
    for (const b of bookings) {
      const prevStatus = prevMap.get(b.id);
      if (prevStatus && prevStatus !== 'delivered' && b.status === 'delivered') {
        liveTransitionIdsRef.current.add(b.id);
      }
      prevMap.set(b.id, b.status);
    }

    setRewardNotifications((prev) => {
      const { next, changed } = reconcileDeliveredRewardNotifications({
        existing: prev,
        userId: currentUser.id,
        userPoints: currentUser.points ?? 0,
        bookings,
        facilitiesById,
        trips: effectiveTrips,
        loyaltyConfig,
        liveTransitionBookingIds: liveTransitionIdsRef.current,
      });
      if (changed) {
        rewardNotificationRepo.saveAll(next);
      }
      return changed ? next : prev;
    });
  }, [
    bookings,
    currentUser,
    effectiveTrips,
    facilitiesById,
    loyaltyConfig,
    rewardNotificationRepo,
  ]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === REWARD_NOTIFICATIONS_STORAGE_KEY) {
        setRewardNotifications(rewardNotificationRepo.loadAll());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [rewardNotificationRepo]);

  const unseenRewardNotifications = useMemo(
    () => getUnseenRewardNotificationsForUser(rewardNotifications, currentUser?.id),
    [currentUser?.id, rewardNotifications],
  );

  const activeRewardNotification = useMemo(
    () => getNextUnseenRewardNotification(rewardNotifications, currentUser?.id),
    [currentUser?.id, rewardNotifications],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !password) {
        return { ok: false, error: 'Enter both email and password.' };
      }
      try {
        const cred = await signInWithEmailAndPassword(auth, normalized, password);
        const profile = await fetchOrCreateUserProfile({
          uid: cred.user.uid,
          email: cred.user.email || normalized,
          displayName: cred.user.displayName,
          phoneNumber: cred.user.phoneNumber,
          emailVerified: cred.user.emailVerified,
          provider: 'email',
        });
        setFirebaseUser(cred.user);
        setCurrentUser(profile);
        return {
          ok: true,
          user: profile,
        };
      } catch (err) {
        return { ok: false, error: getFirebaseErrorMessage(err, 'Invalid email or password.') };
      }
    },
    [],
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string, phone: string): Promise<AuthResult> => {
      const cleanName = name.trim();
      const normalized = email.trim().toLowerCase();
      if (!cleanName || !normalized || password.length < 6) {
        return {
          ok: false,
          error: 'Provide your name, a valid email, and a 6+ character password.',
        };
      }
      try {
        const cred = await createUserWithEmailAndPassword(auth, normalized, password);
        await updateProfile(cred.user, { displayName: cleanName });
        const profile = await fetchOrCreateUserProfile({
          uid: cred.user.uid,
          email: normalized,
          displayName: cleanName,
          phoneNumber: phone.trim(),
          emailVerified: cred.user.emailVerified,
          provider: 'email',
        });
        setFirebaseUser(cred.user);
        setCurrentUser({ ...profile, phone: phone.trim() });
        return {
          ok: true,
          user: { ...profile, phone: phone.trim() },
        };
      } catch (err) {
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not create account.') };
      }
    },
    [],
  );

  const signInWithGoogle = useCallback(async (): Promise<AuthResult> => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const profile = await fetchOrCreateUserProfile({
        uid: cred.user.uid,
        email: cred.user.email || '',
        displayName: cred.user.displayName,
        phoneNumber: cred.user.phoneNumber,
        photoURL: cred.user.photoURL,
        emailVerified: cred.user.emailVerified,
        provider: 'google',
      });
      const googlePhoto = cred.user.photoURL?.trim() || undefined;
      const hydratedProfile = googlePhoto
        ? { ...profile, avatarUrl: googlePhoto }
        : profile;
      setFirebaseUser(cred.user);
      setCurrentUser(hydratedProfile);
      return { ok: true, user: hydratedProfile };
    } catch (err) {
      return { ok: false, error: getFirebaseErrorMessage(err, 'Google sign-in failed.') };
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<AuthResult> => {
    if (!auth.currentUser) {
      return { ok: false, error: 'Sign in first.' };
    }
    if (auth.currentUser.emailVerified) {
      return { ok: true, needsVerification: false };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      return { ok: true, needsVerification: true };
    } catch (err) {
      return {
        ok: false,
        error: getFirebaseErrorMessage(err, 'Could not send verification email.'),
      };
    }
  }, []);

  const refreshAuthVerification = useCallback(async (): Promise<AuthResult> => {
    if (!auth.currentUser) return { ok: false, error: 'Sign in first.' };
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const refreshed = auth.currentUser;
      setFirebaseUser(refreshed);
      const provider: 'google' | 'email' = refreshed.providerData.some(
        (p) => p.providerId === 'google.com',
      )
        ? 'google'
        : 'email';
      const profile = await fetchOrCreateUserProfile({
        uid: refreshed.uid,
        email: refreshed.email || '',
        displayName: refreshed.displayName,
        phoneNumber: refreshed.phoneNumber,
        photoURL: refreshed.photoURL,
        emailVerified: refreshed.emailVerified,
        provider,
      });
      const googlePhoto = refreshed.photoURL?.trim() || undefined;
      const hydratedProfile = googlePhoto
        ? { ...profile, avatarUrl: googlePhoto }
        : profile;
      setCurrentUser(hydratedProfile);
      return {
        ok: true,
        user: hydratedProfile,
        needsVerification: !refreshed.emailVerified,
      };
    } catch (err) {
      return { ok: false, error: getFirebaseErrorMessage(err, 'Could not refresh status.') };
    }
  }, []);

  const signOut = useCallback(async () => {
    try {
      for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
        const key = window.sessionStorage.key(i);
        if (key && key.startsWith('dropswift_fx_check_')) {
          window.sessionStorage.removeItem(key);
        }
      }
    } catch {
      // ignore storage errors
    }
    await firebaseSignOut(auth);
    setCurrentUser(null);
    setBookings([]);
    setAllUsers([]);
    setInvoices([]);
    setPayments([]);
    setExpenses([]);
    setShifts([]);
    setAuditLogs([]);
  }, []);

  const updateCurrentProfile = useCallback(
    async (patch: {
      name?: string;
      phone?: string;
      gender?: UserGender;
      country?: string;
      city?: string;
    }): Promise<AuthResult> => {
      if (!currentUser || !firebaseUser) {
        return { ok: false, error: 'Please sign in first.' };
      }
      try {
        await updateUserProfileDoc(currentUser.id, patch);
        const updated: UserAccount = {
          ...currentUser,
          name: patch.name !== undefined ? patch.name.trim() || currentUser.name : currentUser.name,
          phone: patch.phone !== undefined ? patch.phone.trim() : currentUser.phone,
          gender: patch.gender !== undefined ? patch.gender : currentUser.gender,
          country: patch.country !== undefined ? patch.country.trim() : currentUser.country,
          city: patch.city !== undefined ? patch.city.trim() : currentUser.city,
        };
        setCurrentUser(updated);
        if (patch.name && patch.name.trim() !== firebaseUser.displayName) {
          try {
            await updateProfile(firebaseUser, { displayName: patch.name.trim() });
          } catch {
            // non-fatal
          }
        }
        return { ok: true, user: updated };
      } catch (err) {
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update profile.') };
      }
    },
    [currentUser, firebaseUser],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthResult> => {
      if (!currentUser || !firebaseUser || !firebaseUser.email) {
        return { ok: false, error: 'You must be signed in to change your password.' };
      }
      if (currentUser.authProvider !== 'email') {
        return { ok: false, error: 'Password changes are only available for email sign-up accounts.' };
      }
      if (newPassword.length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters.' };
      }
      try {
        const credential = EmailAuthProvider.credential(firebaseUser.email, currentPassword);
        await reauthenticateWithCredential(firebaseUser, credential);
        await updatePassword(firebaseUser, newPassword);
        return { ok: true, user: currentUser };
      } catch (err) {
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update password.') };
      }
    },
    [currentUser, firebaseUser],
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        ...patch,
        customFxToMmk: {
          ...prev.customFxToMmk,
          ...(patch.customFxToMmk || {}),
        },
      };
      saveUiPrefs(next);
      return next;
    });
  }, []);

  const updateFxRate = useCallback(
    async (currency: Exclude<CurrencyCode, 'MMK'>, mmkRate: number) => {
      if (!Number.isFinite(mmkRate) || mmkRate <= 0) return;
      const nextFx = {
        ...settings.customFxToMmk,
        [currency]: mmkRate,
      };
      await saveGlobalFxDoc(nextFx);
      for (const f of facilities.filter((fac) => fac.currency === currency)) {
        await upsertFacilityDoc({ ...f, mmkFxRate: mmkRate });
      }
    },
    [facilities, settings.customFxToMmk],
  );

  const updateAllFxRates = useCallback(
    async (
      rates: Record<Exclude<CurrencyCode, 'MMK'>, number>,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can update exchange rates.' };
      }
      const nextFx: Record<Exclude<CurrencyCode, 'MMK'>, number> = {
        ...settings.customFxToMmk,
      };
      const currencies: Exclude<CurrencyCode, 'MMK'>[] = [
        'USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB',
      ];
      for (const code of currencies) {
        const val = Number(rates[code]);
        if (!Number.isFinite(val) || val <= 0 || val > 1000000) {
          return { ok: false, error: `Please enter a valid positive MMK rate for ${code}.` };
        }
        nextFx[code] = val;
      }

      try {
        await saveGlobalFxDoc(nextFx);
        for (const f of facilities) {
          if (f.currency === 'MMK') continue;
          const nextRate = nextFx[f.currency];
          if (nextRate && nextRate !== f.mmkFxRate) {
            await upsertFacilityDoc({ ...f, mmkFxRate: nextRate });
          }
        }
        setSettings((prev) => ({
          ...prev,
          customFxToMmk: nextFx,
        }));
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, 'settings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save exchange rates.') };
      }
    },
    [currentUser, facilities, isAdmin, recordAdminPermissionError, settings.customFxToMmk],
  );

  const createBooking = useCallback(
    async (input: CreateBookingInput): Promise<BookingCreateResult> => {
      if (!currentUser || !firebaseUser) {
        return { ok: false, error: 'Please sign in before booking.' };
      }
      const trip = effectiveTrips.find((t) => t.id === input.tripId);
      const departureMs = trip ? new Date(trip.departureDate).getTime() : NaN;
      if (
        !trip ||
        isTripClosed(trip.status) ||
        (!Number.isNaN(departureMs) && departureMs <= Date.now())
      ) {
        return { ok: false, error: 'This trip is no longer open for booking.' };
      }
      const facility = facilitiesById[trip.facilityId];
      if (!facility || !validateBookingItems(input.items).ok) {
        return { ok: false, error: 'Please enter valid parcel items.' };
      }
      if (!input.recipientName.trim() || !input.recipientPhone.trim()) {
        return { ok: false, error: 'Recipient name and phone are required.' };
      }

      const effectiveFx =
        facility.currency === 'MMK'
          ? 1
          : settings.customFxToMmk[facility.currency] || facility.mmkFxRate;
      const baseTotals = calculateBookingTotals(input.items, facility.currency, effectiveFx);
      const subtotalMmk = convertToMmk(baseTotals.subtotal, facility.currency, effectiveFx);
      const tierStatus = computeUserTierStatus(currentUser.points ?? 0, loyaltyConfig);

      let matchedPromo: PromoCode | null = null;
      if (input.promoCode && input.promoCode.trim()) {
        const promoCheck = validatePromoCode({
          promoCodes,
          codeInput: input.promoCode,
          facilityId: facility.id,
          subtotalMmk,
        });
        if (!promoCheck.valid) {
          return { ok: false, error: promoCheck.reason };
        }
        matchedPromo = promoCheck.promo;
      }

      const discountTotals = calculateBookingDiscounts({
        subtotal: baseTotals.subtotal,
        handlingFee: baseTotals.handlingFee,
        currency: facility.currency,
        fxRateToMmk: effectiveFx,
        tierDiscountPercent: tierStatus.discountPercent,
        promo: matchedPromo,
      });

      const now = new Date().toISOString();
      const booking: PackageBooking = {
        id: `pkg-${Date.now()}`,
        trackingCode: generateTrackingCode(
          trip.tripCode,
          bookings.length,
          bookings.map((b) => b.trackingCode),
        ),
        tripId: trip.id,
        facilityId: facility.id,
        userId: currentUser.id,
        recipientName: input.recipientName.trim(),
        recipientPhone: input.recipientPhone.trim(),
        deliveryNotes: input.deliveryNotes?.trim() || undefined,
        currency: facility.currency,
        mmkFxRateSnapshot: effectiveFx,
        items: input.items,
        subtotal: discountTotals.subtotalAmount,
        subtotalAmount: discountTotals.subtotalAmount,
        handlingFee: discountTotals.handlingFee,
        tierDiscountPercent: discountTotals.tierDiscountPercent,
        tierDiscountAmount: discountTotals.tierDiscountAmount,
        ...(discountTotals.promoCodeUsed ? { promoCodeUsed: discountTotals.promoCodeUsed } : {}),
        promoDiscountAmount: discountTotals.promoDiscountAmount,
        finalTotalAmount: discountTotals.finalTotalAmount,
        totalAmount: discountTotals.finalTotalAmount,
        totalMmkSnapshot: discountTotals.finalTotalMmk,
        pointsEarned: 0,
        pointsAwarded: false,
        pricingConfirmed: false,
        status: 'booked',
        createdAt: now,
        updatedAt: now,
        timeline: [
          {
            status: 'booked',
            timestamp: now,
            location: 'Online Portal',
            note: `Booking created for trip ${trip.tripCode} (${facility.city} → ${trip.destinationCity}).${discountTotals.tierDiscountPercent > 0 ? ` ${tierStatus.tier} tier -${discountTotals.tierDiscountPercent}% applied.` : ''}${discountTotals.promoCodeUsed ? ` Promo ${discountTotals.promoCodeUsed} applied.` : ''} Final weight and due price will be confirmed once received at hub.`,
          },
        ],
      };

      const promoSyncedInFirestore = Boolean(
        matchedPromo && firestorePromoCodes.some((p) => p.id === matchedPromo.id),
      );
      try {
        await createBookingDoc(
          booking,
          promoSyncedInFirestore ? matchedPromo?.id : undefined,
        );
        if (matchedPromo && !promoSyncedInFirestore) {
          setLocalPromoCodes((prev) => {
            const next = prev.map((p) =>
              p.id === matchedPromo!.id ? { ...p, usedCount: p.usedCount + 1 } : p,
            );
            saveLocalPromoCodes(next);
            return next;
          });
        }
        return { ok: true, booking };
      } catch (err) {
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save booking.') };
      }
    },
    [
      bookings,
      currentUser,
      effectiveTrips,
      facilitiesById,
      firebaseUser,
      firestorePromoCodes.length,
      loyaltyConfig,
      promoCodes,
      promoPermissionDenied,
      settings.customFxToMmk,
    ],
  );

  const saveFacility = useCallback(
    async (facility: Facility): Promise<AuthResult> => {
      try {
        const regionCurrency = getCurrencyForRegion(facility.region);
        const safeFxRate =
          regionCurrency === 'MMK'
            ? 1
            : Number.isFinite(facility.mmkFxRate) && facility.mmkFxRate > 0
              ? facility.mmkFxRate
              : DEFAULT_FX_TO_MMK[regionCurrency];
        await upsertFacilityDoc({
          ...facility,
          currency: regionCurrency,
          mmkFxRate: safeFxRate,
        });
        if (regionCurrency !== 'MMK') {
          const nextFx = {
            ...settings.customFxToMmk,
            [regionCurrency]: safeFxRate,
          };
          await saveGlobalFxDoc(nextFx);
        }
        return { ok: true };
      } catch (err) {
        if (isAdmin) recordAdminPermissionError(err, 'facilities');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save hub.') };
      }
    },
    [isAdmin, recordAdminPermissionError, settings.customFxToMmk],
  );

  const saveTrip = useCallback(
    async (trip: ShipmentTrip): Promise<AuthResult> => {
      try {
        const facility = facilities.find((f) => f.id === trip.facilityId);
        const existing = trips.find((t) => t.id === trip.id);
        const normalizedCode = trip.tripCode.trim().toUpperCase();
        const safeCode =
          normalizedCode && isTripCodeUnique(normalizedCode, trips, trip.id)
            ? normalizedCode
            : generateUniqueTripCode(facility, trip.departureDate, trips, trip.id);
        // Never allow regressing an already-departed/arrived trip back to pre-dispatch status.
        const baseStatus =
          existing && isTripClosed(existing.status) ? existing.status : 'scheduled';
        const autoStatus = resolveEffectiveTripStatus({
          status: baseStatus,
          departureDate: trip.departureDate,
        });
        await upsertTripDoc({
          ...trip,
          tripCode: safeCode,
          status: autoStatus,
          departedAt:
            existing?.departedAt ?? (autoStatus === 'departed' ? trip.departedAt : undefined),
        });
        return { ok: true };
      } catch (err) {
        if (isAdmin) recordAdminPermissionError(err, 'trips');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save trip.') };
      }
    },
    [facilities, isAdmin, recordAdminPermissionError, trips],
  );

  const updateBookingDetails = useCallback(
    async (
      bookingId: string,
      patch: {
        recipientName: string;
        recipientPhone: string;
        deliveryNotes?: string;
        items: PackageItem[];
        confirmedWeightKg?: number;
      },
    ): Promise<AuthResult> => {
      if (!patch.recipientName.trim() || !patch.recipientPhone.trim()) {
        return { ok: false, error: 'Recipient name and phone number are required.' };
      }
      const validation = validateBookingItems(patch.items);
      if (!validation.ok) {
        return { ok: false, error: validation.error || 'Invalid booking items.' };
      }
      const existing = bookings.find((b) => b.id === bookingId);
      if (!existing) {
        return { ok: false, error: 'Booking not found.' };
      }
      if (!isAdmin && (existing.userId !== currentUser?.id || existing.status !== 'booked')) {
        return { ok: false, error: 'Only bookings in Booked status can be edited.' };
      }
      const now = new Date().toISOString();
      const cleanItems = patch.items.map((item) => ({ ...item, itemType: item.itemType.trim() }));
      const totals = calculateBookingTotals(cleanItems, existing.currency, existing.mmkFxRateSnapshot);
      const existingPromo = existing.promoCodeUsed
        ? promoCodes.find((p) => p.code.toUpperCase() === existing.promoCodeUsed?.toUpperCase()) ?? null
        : null;
      const discountCalc = calculateBookingDiscounts({
        subtotal: totals.subtotal,
        handlingFee: totals.handlingFee,
        currency: existing.currency,
        fxRateToMmk: existing.mmkFxRateSnapshot,
        tierDiscountPercent: existing.tierDiscountPercent ?? 0,
        promo: existingPromo,
      });
      const derivedKg =
        patch.confirmedWeightKg !== undefined
          ? patch.confirmedWeightKg
          : calculateTotalWeightKg(cleanItems) || existing.confirmedWeightKg;
      const shouldConfirm = isAdmin && existing.status !== 'booked';

      const updated: PackageBooking = {
        ...existing,
        recipientName: patch.recipientName.trim(),
        recipientPhone: patch.recipientPhone.trim(),
        deliveryNotes: patch.deliveryNotes?.trim() || undefined,
        items: cleanItems,
        subtotal: discountCalc.subtotalAmount,
        subtotalAmount: discountCalc.subtotalAmount,
        handlingFee: discountCalc.handlingFee,
        tierDiscountPercent: discountCalc.tierDiscountPercent,
        tierDiscountAmount: discountCalc.tierDiscountAmount,
        promoDiscountAmount: existingPromo
          ? discountCalc.promoDiscountAmount
          : Math.min(discountCalc.afterTierAmount, existing.promoDiscountAmount ?? 0),
        finalTotalAmount: existingPromo
          ? discountCalc.finalTotalAmount
          : Math.max(0, discountCalc.afterTierAmount - Math.min(discountCalc.afterTierAmount, existing.promoDiscountAmount ?? 0)),
        totalAmount: existingPromo
          ? discountCalc.finalTotalAmount
          : Math.max(0, discountCalc.afterTierAmount - Math.min(discountCalc.afterTierAmount, existing.promoDiscountAmount ?? 0)),
        totalMmkSnapshot: existingPromo
          ? discountCalc.finalTotalMmk
          : convertToMmk(
              Math.max(0, discountCalc.afterTierAmount - Math.min(discountCalc.afterTierAmount, existing.promoDiscountAmount ?? 0)),
              existing.currency,
              existing.mmkFxRateSnapshot,
            ),
        ...(shouldConfirm
          ? {
              pricingConfirmed: true,
              confirmedWeightKg: derivedKg,
              confirmedAt: now,
              confirmedBy: currentUser?.name || 'Admin',
            }
          : {}),
        updatedAt: now,
      };

      try {
        await updateBookingDoc(updated, isAdmin);
        return { ok: true };
      } catch (err) {
        if (isAdmin) recordAdminPermissionError(err, 'bookings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update booking.') };
      }
    },
    [bookings, currentUser?.id, currentUser?.name, isAdmin, promoCodes, recordAdminPermissionError],
  );

  const deleteBooking = useCallback(
    async (bookingId: string): Promise<AuthResult> => {
      const existing = bookings.find((b) => b.id === bookingId);
      if (!existing) {
        return { ok: false, error: 'Booking not found.' };
      }
      if (!isAdmin && (existing.userId !== currentUser?.id || existing.status !== 'booked')) {
        return { ok: false, error: 'Only bookings in Booked status can be cancelled.' };
      }
      try {
        await deleteBookingDoc(bookingId);
        return { ok: true };
      } catch (err) {
        if (isAdmin) recordAdminPermissionError(err, 'bookings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not delete booking.') };
      }
    },
    [bookings, currentUser?.id, isAdmin, recordAdminPermissionError],
  );

  const updatePackageStatus = useCallback(
    async (
      bookingId: string,
      status: PackageStatus,
      location: string,
      note: string,
      pricingConfirmation?: StatusPricingConfirmation,
    ): Promise<AuthResult> => {
      const existing = bookings.find((b) => b.id === bookingId);
      if (!existing) return { ok: false, error: 'Booking not found.' };
      const enrichedConfirmation: StatusPricingConfirmation | undefined = pricingConfirmation
        ? {
            ...pricingConfirmation,
            confirmedBy: pricingConfirmation.confirmedBy || currentUser?.name || 'Hub Staff',
          }
        : undefined;
      try {
        const result = await deliverBookingWithPointsTransaction({
          booking: existing,
          status,
          location,
          note,
          pricingConfirmation: enrichedConfirmation,
          loyaltyConfig,
          actorName: currentUser?.name || 'Hub Staff',
        });
        if (result.awardedPoints > 0) {
          const ownerUser = usersForState.find((u) => u.id === existing.userId);
          const basePoints = Math.max(0, Math.floor(Number(ownerUser?.points) || 0));
          const trip = effectiveTrips.find((tr) => tr.id === existing.tripId);
          const facility = facilitiesById[existing.facilityId];
          queueRewardNotification({
            userId: existing.userId,
            trackingCode: existing.trackingCode,
            bookingId: existing.id,
            routeSummary: formatRouteSummary(facility, trip),
            pointsEarned: result.awardedPoints,
            totalPoints: basePoints + result.awardedPoints,
            loyaltyConfig,
            completedAt: new Date().toISOString(),
          });
        }
        return { ok: true };
      } catch (err) {
        if (isAdmin) recordAdminPermissionError(err, status === 'delivered' ? 'pointTransactions' : 'bookings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update status.') };
      }
    },
    [
      bookings,
      currentUser?.name,
      effectiveTrips,
      facilitiesById,
      isAdmin,
      loyaltyConfig,
      queueRewardNotification,
      recordAdminPermissionError,
      usersForState,
    ],
  );

  const bulkDispatchTrip = useCallback(
    async (tripId: string) => {
      const trip = effectiveTrips.find((t) => t.id === tripId);
      if (!trip || isTripClosed(trip.status)) return null;
      const facility = facilitiesById[trip.facilityId];
      const result = performBulkDispatch(
        trip,
        bookings,
        facility?.city || trip.originCity,
      );
      const changedBookings = result.updatedBookings.filter((updated) => {
        const prev = bookings.find((b) => b.id === updated.id);
        return prev && prev.status !== updated.status;
      });
      try {
        await commitBulkDispatchDocs(result.updatedTrip, changedBookings);
      } catch (err) {
        if (isAdmin) recordAdminPermissionError(err, 'trips');
        throw new Error(getFirebaseErrorMessage(err, 'Bulk dispatch failed.'));
      }
      return {
        dispatchedCount: result.dispatchedCount,
        remainingBookedCount: result.remainingBookedCount,
        tripCode: trip.tripCode,
      };
    },
    [bookings, effectiveTrips, facilitiesById, isAdmin, recordAdminPermissionError],
  );

  const bulkArriveTrip = useCallback(
    async (tripId: string) => {
      const trip = effectiveTrips.find((t) => t.id === tripId);
      if (!trip || trip.status !== 'departed') return null;
      const result = performBulkArrive(trip, bookings);
      const changedBookings = result.updatedBookings.filter((updated) => {
        const prev = bookings.find((b) => b.id === updated.id);
        return prev && prev.status !== updated.status;
      });
      try {
        await commitBulkDispatchDocs(result.updatedTrip, changedBookings);
      } catch (err) {
        if (isAdmin) recordAdminPermissionError(err, 'trips');
        throw new Error(getFirebaseErrorMessage(err, 'Could not mark trip arrived.'));
      }
      return {
        arrivedCount: result.arrivedCount,
        unmovedCount: result.unmovedCount,
        tripCode: trip.tripCode,
      };
    },
    [bookings, effectiveTrips, isAdmin, recordAdminPermissionError],
  );

  const updateUserRole = useCallback(
    async (targetUserId: string, nextRole: 'user' | 'admin'): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can change account roles.' };
      }
      const check = canChangeAccountRole(usersForState, currentUser.id, targetUserId, nextRole);
      if (!check.ok) {
        return { ok: false, error: check.error };
      }
      const target = usersForState.find((u) => u.id === targetUserId);
      if (!target) {
        return { ok: false, error: 'Account not found.' };
      }
      try {
        await setUserRoleDocs(target, nextRole);
        return { ok: true, user: { ...target, role: nextRole } };
      } catch (err) {
        recordAdminPermissionError(err, 'admins');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update role.') };
      }
    },
    [currentUser, isAdmin, recordAdminPermissionError, usersForState],
  );

  const seedInitialCatalog = useCallback(async () => {
    if (!isAdmin) return { ok: false, error: 'Only administrators can seed initial catalog data.' };
    try {
      const result = await seedDefaultCatalogDocs();
      return { ok: true, ...result };
    } catch (err) {
      recordAdminPermissionError(err, 'facilities');
      return { ok: false, error: getFirebaseErrorMessage(err, 'Could not load default catalog.') };
    }
  }, [isAdmin, recordAdminPermissionError]);

  const createAdminProxyBooking = useCallback(
    async (input: AdminProxyBookingInput) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can create proxy bookings.' };
      }
      const trip = effectiveTrips.find((t) => t.id === input.tripId);
      if (!trip) return { ok: false, error: 'Please select a valid shipment trip.' };
      const facility = facilitiesById[trip.facilityId];
      if (!facility) return { ok: false, error: 'Origin facility not found.' };
      if (!validateBookingItems(input.items).ok) {
        return { ok: false, error: 'Add at least one valid package item.' };
      }
      if (!input.customerName.trim() || input.customerPhone.trim().length < 3) {
        return { ok: false, error: 'Customer name and phone number are required.' };
      }

      const effectiveFx =
        facility.currency === 'MMK'
          ? 1
          : settings.customFxToMmk[facility.currency] || facility.mmkFxRate;

      const addOns = (input.addOns || []).filter((a) => a.label.trim() && a.amount >= 0);
      const lineItems: InvoiceLineItem[] = [
        ...input.items.map((item) => ({
          id: `li-${item.id}`,
          description: item.description ? `${item.itemType} (${item.description})` : item.itemType,
          category: 'freight' as const,
          quantity: item.quantity,
          unit: item.unit,
          unitPrice: item.unitRate,
          lineTotal: roundCurrencyAmount(item.lineTotal, facility.currency),
          taxable: true,
        })),
        ...addOns.map((addon) => ({
          id: `li-${addon.id}`,
          description: addon.label.trim(),
          category: addon.label.toLowerCase().includes('insurance')
            ? ('insurance' as const)
            : addon.label.toLowerCase().includes('fragile')
              ? ('fragile_handling' as const)
              : addon.label.toLowerCase().includes('delivery') || addon.label.toLowerCase().includes('pickup')
                ? ('local_delivery' as const)
                : ('other' as const),
          quantity: 1,
          unit: 'flat',
          unitPrice: roundCurrencyAmount(addon.amount, facility.currency),
          lineTotal: roundCurrencyAmount(addon.amount, facility.currency),
          taxable: true,
        })),
      ];

      const subtotalItems = input.items.reduce(
        (sum, it) => addMoney(sum, it.lineTotal, facility.currency),
        0,
      );
      const addOnTotal = addOns.reduce(
        (sum, a) => addMoney(sum, a.amount, facility.currency),
        0,
      );
      const subtotal = addMoney(subtotalItems, addOnTotal, facility.currency);
      const now = new Date().toISOString();
      const trackingCode = generateTrackingCode(
        trip.tripCode,
        bookings.length,
        bookings.map((b) => b.trackingCode),
      );
      const resolvedUserId =
        !input.isWalkInCustomer && input.existingUserId
          ? input.existingUserId
          : `walkin-${Date.now().toString(36)}`;
      const confirmedWeight =
        input.actualWeightKg && input.actualWeightKg > 0
          ? input.actualWeightKg
          : input.volumetricWeightKg && input.volumetricWeightKg > 0
            ? input.volumetricWeightKg
            : calculateTotalWeightKg(input.items) || undefined;

      const isReceivedAtCounter = Boolean(input.actualWeightKg && input.actualWeightKg > 0);
      const bookingDraft: PackageBooking = {
        id: `pkg-${Date.now()}`,
        trackingCode,
        tripId: trip.id,
        facilityId: facility.id,
        userId: resolvedUserId,
        recipientName: input.customerName.trim(),
        recipientPhone: input.customerPhone.trim(),
        deliveryNotes: input.deliveryNotes?.trim() || undefined,
        currency: facility.currency,
        mmkFxRateSnapshot: effectiveFx,
        items: input.items,
        subtotal,
        handlingFee: addOnTotal,
        totalAmount: subtotal,
        totalMmkSnapshot: convertToMmk(subtotal, facility.currency, effectiveFx),
        pricingConfirmed: isReceivedAtCounter,
        ...(confirmedWeight ? { confirmedWeightKg: confirmedWeight, confirmedAt: now, confirmedBy: currentUser.name } : {}),
        status: isReceivedAtCounter ? 'received' : 'booked',
        intakeStage: isReceivedAtCounter ? 'weighed_invoiced' : 'booked',
        createdAt: now,
        updatedAt: now,
        timeline: [
          {
            status: isReceivedAtCounter ? 'received' : 'booked',
            timestamp: now,
            location: `${facility.city} Counter`,
            note: `Admin proxy booking created by ${currentUser.name} (${input.bookingSource.replace('_', ' ')}).`,
          },
        ],
        bookingSource: input.bookingSource,
        createdByAdminId: currentUser.id,
        isWalkInCustomer: input.isWalkInCustomer,
        customerEmail: input.customerEmail?.trim() || undefined,
        customerAddress: input.customerAddress?.trim() || undefined,
        declaredValue: input.declaredValue && input.declaredValue > 0 ? input.declaredValue : undefined,
        dimensionsCm: input.dimensionsCm,
        volumetricWeightKg: input.volumetricWeightKg && input.volumetricWeightKg > 0 ? input.volumetricWeightKg : undefined,
        addOns: addOns.length > 0 ? addOns : undefined,
        adminNotes: input.adminNotes?.trim() || undefined,
      };

      try {
        const res = await createAdminProxyBookingTransaction({
          booking: bookingDraft,
          lineItems,
          discountType: input.discountType,
          discountValue: input.discountValue,
          taxRatePercent: input.taxRatePercent,
          dueDate: input.dueDate,
          invoiceNotes: input.adminNotes,
          initialPayment: input.initialPayment,
          activeShiftId: activeShift?.id,
          actorNameOverride: currentUser.name,
        });
        return { ok: true, ...res };
      } catch (err) {
        recordAdminPermissionError(err, 'bookings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not create proxy booking.') };
      }
    },
    [activeShift?.id, bookings, currentUser, effectiveTrips, facilitiesById, isAdmin, recordAdminPermissionError, settings.customFxToMmk],
  );

  const savePosInvoice = useCallback(
    async (input: SavePosInvoiceInput) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can issue POS invoices.' };
      }
      const booking = bookings.find((b) => b.id === input.bookingId);
      if (!booking) return { ok: false, error: 'Booking not found.' };
      const existingInvoice = input.invoiceId
        ? invoices.find((inv) => inv.id === input.invoiceId) ?? null
        : invoices.find((inv) => inv.bookingId === booking.id && inv.status !== 'void') ?? null;
      try {
        const invoice = await savePosInvoiceTransaction({
          booking,
          existingInvoice,
          lineItems: input.lineItems,
          discountType: input.discountType,
          discountValue: input.discountValue,
          taxRatePercent: input.taxRatePercent,
          dueDate: input.dueDate,
          notes: input.notes,
          confirmedWeightKg: input.confirmedWeightKg,
          actorNameOverride: currentUser.name,
        });
        return { ok: true, invoice };
      } catch (err) {
        recordAdminPermissionError(err, 'invoices');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save invoice.') };
      }
    },
    [bookings, currentUser, invoices, isAdmin, recordAdminPermissionError],
  );

  const recordPosPayment = useCallback(
    async (input: RecordPosPaymentInput) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can record POS payments.' };
      }
      const invoice = invoices.find((inv) => inv.id === input.invoiceId);
      if (!invoice) return { ok: false, error: 'Invoice not found.' };
      const booking = bookings.find((b) => b.id === invoice.bookingId);
      if (!booking) return { ok: false, error: 'Linked booking not found.' };
      try {
        const result = await recordPosPaymentTransaction({
          invoice,
          booking,
          amount: input.amount,
          method: input.method,
          splitParts: input.splitParts,
          referenceNumber: input.referenceNumber,
          shiftId: input.shiftId || activeShift?.id,
          isRefund: input.isRefund,
          notes: input.notes,
          actorNameOverride: currentUser.name,
        });
        return { ok: true, ...result };
      } catch (err) {
        recordAdminPermissionError(err, 'payments');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not record payment.') };
      }
    },
    [activeShift?.id, bookings, currentUser, invoices, isAdmin, recordAdminPermissionError],
  );

  const voidPosInvoice = useCallback(
    async (invoiceId: string, reason?: string): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can void invoices.' };
      }
      const invoice = invoices.find((inv) => inv.id === invoiceId);
      if (!invoice) return { ok: false, error: 'Invoice not found.' };
      try {
        await voidPosInvoiceTransaction({
          invoice,
          reason,
          actorNameOverride: currentUser.name,
        });
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, 'invoices');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not void invoice.') };
      }
    },
    [currentUser, invoices, isAdmin, recordAdminPermissionError],
  );

  const updateBookingPosStage = useCallback(
    async (
      bookingId: string,
      stage: PosIntakeStage,
      location: string,
      note?: string,
      confirmedWeightKg?: number,
    ): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can update package lifecycle stages.' };
      }
      const booking = bookings.find((b) => b.id === bookingId);
      if (!booking) return { ok: false, error: 'Booking not found.' };
      try {
        const result = await updateBookingPosStageTransaction({
          booking,
          stage,
          location,
          note,
          confirmedWeightKg,
          actorNameOverride: currentUser.name,
        });
        if (result.awardedPoints > 0) {
          const ownerUser = usersForState.find((u) => u.id === booking.userId);
          const basePoints = Math.max(0, Math.floor(Number(ownerUser?.points) || 0));
          const trip = effectiveTrips.find((tr) => tr.id === booking.tripId);
          const facility = facilitiesById[booking.facilityId];
          queueRewardNotification({
            userId: booking.userId,
            trackingCode: booking.trackingCode,
            bookingId: booking.id,
            routeSummary: formatRouteSummary(facility, trip),
            pointsEarned: result.awardedPoints,
            totalPoints: basePoints + result.awardedPoints,
            loyaltyConfig,
            completedAt: new Date().toISOString(),
          });
        }
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, stage === 'delivered' ? 'pointTransactions' : 'bookings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update stage.') };
      }
    },
    [
      bookings,
      currentUser,
      effectiveTrips,
      facilitiesById,
      isAdmin,
      loyaltyConfig,
      queueRewardNotification,
      recordAdminPermissionError,
      usersForState,
    ],
  );

  const openCashShift = useCallback(
    async (input: {
      registerName: string;
      currency: CurrencyCode;
      openingFloat: number;
      notes?: string;
    }) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can open a cash drawer shift.' };
      }
      if (activeShift) {
        return { ok: false, error: 'Close the active shift before opening a new one.' };
      }
      try {
        const shift = await openCashShiftTransaction({
          ...input,
          actorNameOverride: currentUser.name,
        });
        return { ok: true, shift };
      } catch (err) {
        recordAdminPermissionError(err, 'shifts');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not open shift.') };
      }
    },
    [activeShift, currentUser, isAdmin, recordAdminPermissionError],
  );

  const closeCashShift = useCallback(
    async (input: { shiftId: string; actualClosingCash: number; notes?: string }) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can close a cash drawer shift.' };
      }
      const shift = shifts.find((s) => s.id === input.shiftId);
      if (!shift) return { ok: false, error: 'Shift not found.' };
      try {
        const closed = await closeCashShiftTransaction({
          shift,
          actualClosingCash: input.actualClosingCash,
          notes: input.notes,
          actorNameOverride: currentUser.name,
        });
        return { ok: true, shift: closed };
      } catch (err) {
        recordAdminPermissionError(err, 'shifts');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not close shift.') };
      }
    },
    [currentUser, isAdmin, recordAdminPermissionError, shifts],
  );

  const saveExpense = useCallback(
    async (input: SaveExpenseInput) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can log expenses.' };
      }
      const trip = input.tripId ? effectiveTrips.find((t) => t.id === input.tripId) : undefined;
      const fx =
        input.currency === 'MMK'
          ? 1
          : settings.customFxToMmk[input.currency] || DEFAULT_FX_TO_MMK[input.currency];
      try {
        const expense = await saveExpenseTransaction({
          id: input.id,
          category: input.category,
          description: input.description,
          amount: input.amount,
          currency: input.currency,
          mmkFxRateSnapshot: fx,
          tripId: trip?.id,
          tripCode: trip?.tripCode,
          shiftId: input.shiftId,
          vendor: input.vendor,
          referenceNumber: input.referenceNumber,
          incurredAt: input.incurredAt,
          actorNameOverride: currentUser.name,
        });
        return { ok: true, expense };
      } catch (err) {
        recordAdminPermissionError(err, 'expenses');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save expense.') };
      }
    },
    [currentUser, effectiveTrips, isAdmin, recordAdminPermissionError, settings.customFxToMmk],
  );

  const deleteExpense = useCallback(
    async (expenseId: string): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can delete expenses.' };
      }
      const exp = expenses.find((e) => e.id === expenseId);
      if (!exp) return { ok: false, error: 'Expense not found.' };
      try {
        await deleteExpenseTransaction(exp, currentUser.name);
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, 'expenses');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not delete expense.') };
      }
    },
    [currentUser, expenses, isAdmin, recordAdminPermissionError],
  );

  const bulkImportBookings = useCallback(
    async (rows: CsvImportBookingRow[]) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can bulk import bookings.' };
      }
      const validRows = rows.filter((r) => r.valid && r.tripId);
      if (validRows.length === 0) {
        return { ok: false, error: 'No valid booking rows to import.' };
      }
      const now = new Date().toISOString();
      const payloads: PackageBooking[] = [];

      for (let i = 0; i < validRows.length; i++) {
        const row = validRows[i];
        const trip = effectiveTrips.find((t) => t.id === row.tripId);
        if (!trip) continue;
        const facility = facilitiesById[trip.facilityId];
        if (!facility) continue;
        const fx =
          facility.currency === 'MMK'
            ? 1
            : settings.customFxToMmk[facility.currency] || facility.mmkFxRate;
        const lineTotal = calculateLineItemTotal(row.weightKg, row.unitRate, facility.currency);
        const mmkTotal = convertToMmk(lineTotal, facility.currency, fx);
        payloads.push({
          id: `pkg-imp-${Date.now()}-${i}`,
          trackingCode: row.trackingCode,
          tripId: trip.id,
          facilityId: facility.id,
          userId: `walkin-imp-${Date.now().toString(36)}-${i}`,
          recipientName: row.customerName,
          recipientPhone: row.customerPhone,
          currency: facility.currency,
          mmkFxRateSnapshot: fx,
          items: [
            {
              id: `item-imp-${i}`,
              rateCardItemId: trip.rateCard[0]?.id || 'csv-rate',
              itemType: row.itemType,
              unit: 'kg',
              quantity: row.weightKg,
              unitRate: row.unitRate,
              lineTotal,
            },
          ],
          subtotal: lineTotal,
          handlingFee: 0,
          totalAmount: lineTotal,
          totalMmkSnapshot: mmkTotal,
          pricingConfirmed: false,
          status: 'booked',
          intakeStage: 'booked',
          bookingSource: row.source,
          createdByAdminId: currentUser.id,
          isWalkInCustomer: true,
          customerEmail: row.customerEmail,
          customerAddress: row.customerAddress,
          adminNotes: row.notes,
          createdAt: now,
          updatedAt: now,
          timeline: [
            {
              status: 'booked',
              timestamp: now,
              location: 'CSV Bulk Import',
              note: `Imported via CSV by ${currentUser.name} (${row.source.replace('_', ' ')}).`,
            },
          ],
        });
      }

      try {
        const importedCount = await bulkImportOfflineBookingsBatch(payloads, currentUser.name);
        return { ok: true, importedCount };
      } catch (err) {
        recordAdminPermissionError(err, 'bookings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Bulk booking import failed.') };
      }
    },
    [currentUser, effectiveTrips, facilitiesById, isAdmin, recordAdminPermissionError, settings.customFxToMmk],
  );

  const bulkImportExpenses = useCallback(
    async (rows: CsvImportExpenseRow[]) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can bulk import expenses.' };
      }
      const validRows = rows.filter((r) => r.valid);
      if (validRows.length === 0) {
        return { ok: false, error: 'No valid expense rows to import.' };
      }
      const now = new Date().toISOString();
      const payloads: ExpenseRecord[] = validRows.map((row, i) => {
        const fx =
          row.currency === 'MMK'
            ? 1
            : settings.customFxToMmk[row.currency] || DEFAULT_FX_TO_MMK[row.currency];
        return {
          id: `exp-imp-${Date.now()}-${i}`,
          category: row.category,
          description: row.description,
          amount: row.amount,
          currency: row.currency,
          mmkFxRateSnapshot: fx,
          amountMmkSnapshot: convertToMmk(row.amount, row.currency, fx),
          ...(row.tripId ? { tripId: row.tripId } : {}),
          ...(row.tripCode ? { tripCode: row.tripCode } : {}),
          ...(row.vendor ? { vendor: row.vendor } : {}),
          ...(row.referenceNumber ? { referenceNumber: row.referenceNumber } : {}),
          incurredAt: row.incurredAt,
          createdByAdminId: currentUser.id,
          createdByAdminName: currentUser.name,
          createdAt: now,
          updatedAt: now,
        };
      });

      try {
        const importedCount = await bulkImportExpensesBatch(payloads, currentUser.name);
        return { ok: true, importedCount };
      } catch (err) {
        recordAdminPermissionError(err, 'expenses');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Bulk expense import failed.') };
      }
    },
    [currentUser, isAdmin, recordAdminPermissionError, settings.customFxToMmk],
  );

  const importJsonBackup = useCallback(
    async (payload: DropSwiftBackupPayload) => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can import JSON backups.' };
      }
      try {
        const res = await importBackupToFirestore(payload);
        return { ok: true, ...res };
      } catch (err) {
        recordAdminPermissionError(err, 'facilities');
        return { ok: false, error: getFirebaseErrorMessage(err, 'JSON backup import failed.') };
      }
    },
    [currentUser, isAdmin, recordAdminPermissionError],
  );

  const clearDemoData = useCallback(async () => {
    if (!currentUser || !isAdmin) {
      return { ok: false, error: 'Only administrators can clear demo data.' };
    }
    const breakdown = getDemoDataBreakdown({
      facilities,
      trips: effectiveTrips,
      bookings,
      expenses,
    });
    if (breakdown.totalClearableCount === 0) {
      return {
        ok: true,
        deletedBookings: 0,
        deletedExpenses: 0,
        deletedTrips: 0,
        deletedFacilities: 0,
      };
    }
    try {
      const res = await clearDemoDataFromFirestore(breakdown);
      return { ok: true, ...res };
    } catch (err) {
      recordAdminPermissionError(err, 'bookings');
      return { ok: false, error: getFirebaseErrorMessage(err, 'Could not clear demo data.') };
    }
  }, [bookings, currentUser, effectiveTrips, expenses, facilities, isAdmin, recordAdminPermissionError]);

  const savePromoCode = useCallback(
    async (promo: PromoCode): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can manage promo codes.' };
      }
      const cleanCode = promo.code.trim().toUpperCase();
      if (cleanCode.length < 2) {
        return { ok: false, error: 'Promo code must be at least 2 characters.' };
      }
      const normalized: PromoCode = {
        ...promo,
        id: promo.id || `promo-${cleanCode.toLowerCase()}-${Date.now().toString(36)}`,
        code: cleanCode,
        value: Math.max(0, Number(promo.value) || 0),
        maxUses: Math.max(0, Math.round(Number(promo.maxUses) || 0)),
        usedCount: Math.max(0, Math.round(Number(promo.usedCount) || 0)),
        facilityId: promo.facilityId || 'ALL',
      };
      try {
        localStorage.removeItem(LOCAL_PROMOS_CLEARED_KEY);
      } catch {
        // ignore storage
      }
      if (promoPermissionDenied) {
        setLocalPromoCodes((prev) => {
          const exists = prev.some((p) => p.id === normalized.id);
          const next = exists
            ? prev.map((p) => (p.id === normalized.id ? normalized : p))
            : [...prev, normalized];
          saveLocalPromoCodes(next);
          return next;
        });
        return { ok: true };
      }
      try {
        await upsertPromoCodeDoc(normalized);
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, 'promoCodes');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save promo code.') };
      }
    },
    [currentUser, isAdmin, promoPermissionDenied, recordAdminPermissionError],
  );

  const togglePromoCodeActive = useCallback(
    async (promoId: string, isActive: boolean): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can update promo codes.' };
      }
      if (promoPermissionDenied || !firestorePromoCodes.some((p) => p.id === promoId)) {
        setLocalPromoCodes((prev) => {
          const next = prev.map((p) => (p.id === promoId ? { ...p, isActive } : p));
          saveLocalPromoCodes(next);
          return next;
        });
        if (promoPermissionDenied) return { ok: true };
      }
      try {
        if (firestorePromoCodes.some((p) => p.id === promoId)) {
          await togglePromoCodeActiveDoc(promoId, isActive);
        } else {
          const target = promoCodes.find((p) => p.id === promoId);
          if (target) await upsertPromoCodeDoc({ ...target, isActive });
        }
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, 'promoCodes');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not toggle promo code.') };
      }
    },
    [currentUser, firestorePromoCodes, isAdmin, promoCodes, promoPermissionDenied, recordAdminPermissionError],
  );

  const deletePromoCode = useCallback(
    async (promoId: string): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can delete promo codes.' };
      }
      setLocalPromoCodes((prev) => {
        const next = prev.filter((p) => p.id !== promoId);
        saveLocalPromoCodes(next);
        if (next.length === 0) {
          try {
            localStorage.setItem(LOCAL_PROMOS_CLEARED_KEY, '1');
          } catch {
            // ignore storage
          }
        }
        return next;
      });
      if (promoPermissionDenied) return { ok: true };
      try {
        if (firestorePromoCodes.some((p) => p.id === promoId)) {
          await deletePromoCodeDoc(promoId);
        }
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, 'promoCodes');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not delete promo code.') };
      }
    },
    [currentUser, firestorePromoCodes, isAdmin, promoPermissionDenied, recordAdminPermissionError],
  );

  const seedDemoPromoCodes = useCallback(async () => {
    if (!currentUser || !isAdmin) {
      return { ok: false, error: 'Only administrators can seed demo promo codes.' };
    }
    try {
      localStorage.removeItem(LOCAL_PROMOS_CLEARED_KEY);
    } catch {
      // ignore storage
    }
    setLocalPromoCodes(SEED_PROMO_CODES.map((p) => ({ ...p })));
    saveLocalPromoCodes(SEED_PROMO_CODES);
    if (promoPermissionDenied) {
      return { ok: true, count: SEED_PROMO_CODES.length };
    }
    try {
      const count = await seedDemoPromoCodesDocs();
      return { ok: true, count };
    } catch (err) {
      recordAdminPermissionError(err, 'promoCodes');
      return { ok: false, error: getFirebaseErrorMessage(err, 'Could not seed demo promo codes.') };
    }
  }, [currentUser, isAdmin, promoPermissionDenied, recordAdminPermissionError]);

  const updateLoyaltyConfig = useCallback(
    async (config: LoyaltyConfig): Promise<AuthResult> => {
      if (!currentUser || !isAdmin) {
        return { ok: false, error: 'Only administrators can update loyalty configuration.' };
      }
      const clean = normalizeLoyaltyConfig(config);
      setSettings((prev) => {
        const next = { ...prev, loyaltyConfig: clean };
        saveUiPrefs(next);
        return next;
      });
      try {
        await saveLoyaltyConfigDoc(clean, settings.customFxToMmk);
        return { ok: true };
      } catch (err) {
        recordAdminPermissionError(err, 'settings');
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save loyalty settings.') };
      }
    },
    [currentUser, isAdmin, recordAdminPermissionError, settings.customFxToMmk],
  );

  const combinedDeniedCollections = useMemo(
    () =>
      Array.from(
        new Set([
          ...financeDeniedCollections,
          ...actionDeniedCollections,
          ...(promoPermissionDenied && isAdmin ? ['promoCodes'] : []),
          ...(pointsPermissionDenied && isAdmin ? ['pointTransactions'] : []),
        ]),
      ),
    [
      actionDeniedCollections,
      financeDeniedCollections,
      isAdmin,
      pointsPermissionDenied,
      promoPermissionDenied,
    ],
  );

  const combinedPermissionDenied = useMemo(
    () =>
      financePermissionDenied ||
      actionDeniedCollections.length > 0 ||
      (isAdmin && (promoPermissionDenied || pointsPermissionDenied)),
    [actionDeniedCollections.length, financePermissionDenied, isAdmin, pointsPermissionDenied, promoPermissionDenied],
  );

  const combinedFinanceError = useMemo(() => {
    if (financeError) return financeError;
    if (actionPermissionError) return actionPermissionError;
    if (combinedPermissionDenied && combinedDeniedCollections.length > 0) {
      return `Firestore security rules blocked access to: ${combinedDeniedCollections.join(', ')}.`;
    }
    return null;
  }, [actionPermissionError, combinedDeniedCollections, combinedPermissionDenied, financeError]);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      isCatalogLoaded,
      catalogError,
      financeError: combinedFinanceError,
      financePermissionDenied: combinedPermissionDenied,
      financeDeniedCollections: combinedDeniedCollections,
      retryFinanceSubscription,
      emailVerified,
      state,
      sortedTrips,
      currentUser,
      facilitiesById,
      promoCodes,
      pointTransactions,
      loyaltyConfig,
      invoices,
      payments,
      expenses,
      shifts,
      auditLogs,
      activeShift,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      resendVerificationEmail,
      refreshAuthVerification,
      signOut,
      updateCurrentProfile,
      changePassword,
      updateSettings,
      updateFxRate,
      updateAllFxRates,
      createBooking,
      saveFacility,
      saveTrip,
      updateBookingDetails,
      deleteBooking,
      updatePackageStatus,
      bulkDispatchTrip,
      bulkArriveTrip,
      updateUserRole,
      seedInitialCatalog,
      createAdminProxyBooking,
      savePosInvoice,
      recordPosPayment,
      voidPosInvoice,
      updateBookingPosStage,
      openCashShift,
      closeCashShift,
      saveExpense,
      deleteExpense,
      bulkImportBookings,
      bulkImportExpenses,
      importJsonBackup,
      clearDemoData,
      savePromoCode,
      togglePromoCodeActive,
      deletePromoCode,
      seedDemoPromoCodes,
      updateLoyaltyConfig,
      rewardNotifications,
      unseenRewardNotifications,
      activeRewardNotification,
      markRewardNotificationSeen,
      queueRewardNotification,
    }),
    [
      isReady,
      isCatalogLoaded,
      catalogError,
      financeError,
      financePermissionDenied,
      financeDeniedCollections,
      retryFinanceSubscription,
      emailVerified,
      state,
      sortedTrips,
      currentUser,
      facilitiesById,
      promoCodes,
      pointTransactions,
      loyaltyConfig,
      invoices,
      payments,
      expenses,
      shifts,
      auditLogs,
      activeShift,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      resendVerificationEmail,
      refreshAuthVerification,
      signOut,
      updateCurrentProfile,
      changePassword,
      updateSettings,
      updateFxRate,
      updateAllFxRates,
      createBooking,
      saveFacility,
      saveTrip,
      updateBookingDetails,
      deleteBooking,
      updatePackageStatus,
      bulkDispatchTrip,
      bulkArriveTrip,
      updateUserRole,
      seedInitialCatalog,
      createAdminProxyBooking,
      savePosInvoice,
      recordPosPayment,
      voidPosInvoice,
      updateBookingPosStage,
      openCashShift,
      closeCashShift,
      saveExpense,
      deleteExpense,
      bulkImportBookings,
      bulkImportExpenses,
      importJsonBackup,
      clearDemoData,
      savePromoCode,
      togglePromoCodeActive,
      deletePromoCode,
      seedDemoPromoCodes,
      updateLoyaltyConfig,
      rewardNotifications,
      unseenRewardNotifications,
      activeRewardNotification,
      markRewardNotificationSeen,
      queueRewardNotification,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
