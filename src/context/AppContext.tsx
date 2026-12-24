import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  commitBulkDispatchDocs,
  createBookingDoc,
  deleteBookingDoc,
  fetchOrCreateUserProfile,
  saveGlobalFxDoc,
  seedDefaultCatalogDocs,
  setUserRoleDocs,
  subscribeAllUsersForAdmin,
  subscribePublicCatalog,
  subscribeUserBookings,
  updateBookingDoc,
  updateUserProfileDoc,
  upsertFacilityDoc,
  upsertTripDoc,
} from '../data/firestoreService';
import { DEFAULT_FX_TO_MMK, getCurrencyForRegion } from '../utils/currency';
import {
  auth,
  getFirebaseErrorMessage,
  googleProvider,
  isBootstrapAdminEmail,
} from '../lib/firebase';
import type {
  AppDataState,
  AppSettings,
  CurrencyCode,
  Facility,
  PackageBooking,
  PackageItem,
  PackageStatus,
  ShipmentTrip,
  UserAccount,
  UserGender,
} from '../types/domain';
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
  updateBookingStatusWithTimeline,
  validateBookingItems,
} from '../utils/cargoLogic';

const UI_PREFS_KEY = 'dropswift_ui_prefs_v1';

interface CreateBookingInput {
  tripId: string;
  recipientName: string;
  recipientPhone: string;
  deliveryNotes?: string;
  items: PackageItem[];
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

interface AppContextValue {
  isReady: boolean;
  isCatalogLoaded: boolean;
  catalogError: string | null;
  emailVerified: boolean;
  state: AppDataState;
  sortedTrips: ShipmentTrip[];
  currentUser: UserAccount | null;
  facilitiesById: Record<string, Facility>;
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
}

const DEFAULT_SETTINGS: AppSettings = {
  showMmkEquivalent: true,
  displayCurrency: 'NATIVE',
  customFxToMmk: { ...DEFAULT_FX_TO_MMK },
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
      }),
    );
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
  const [settings, setSettings] = useState<AppSettings>(() => loadUiPrefs());

  const isReady = authReady;
  const emailVerified = Boolean(firebaseUser?.emailVerified);
  const isAdmin = currentUser?.role === 'admin';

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

    return () => {
      window.clearTimeout(loadTimeout);
      unsub();
    };
  }, []);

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
        console.error('Bookings subscription failed:', getFirebaseErrorMessage(err));
      },
    );
    return () => unsub();
  }, [authReady, firebaseUser, currentUser, isAdmin]);

  // Subscribe to all users when signed in as admin
  useEffect(() => {
    if (!authReady || !firebaseUser || !isAdmin) {
      setAllUsers([]);
      return;
    }
    const unsub = subscribeAllUsersForAdmin(
      (list) => setAllUsers(list),
      (err) => {
        console.error('Users subscription failed:', getFirebaseErrorMessage(err));
      },
    );
    return () => unsub();
  }, [authReady, firebaseUser, isAdmin]);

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

  const state = useMemo<AppDataState>(
    () => ({
      facilities,
      trips: effectiveTrips,
      bookings,
      users: usersForState,
      settings,
    }),
    [bookings, effectiveTrips, facilities, settings, usersForState],
  );

  const facilitiesById = useMemo(() => {
    const map: Record<string, Facility> = {};
    for (const f of facilities) map[f.id] = f;
    return map;
  }, [facilities]);

  const sortedTrips = useMemo(() => sortTripsByNearestDeparture(effectiveTrips), [effectiveTrips]);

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
    return { ok: true };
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
    await firebaseSignOut(auth);
    setCurrentUser(null);
    setBookings([]);
    setAllUsers([]);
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
      const totals = calculateBookingTotals(input.items, facility.currency, effectiveFx);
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
        subtotal: totals.subtotal,
        handlingFee: totals.handlingFee,
        totalAmount: totals.totalAmount,
        totalMmkSnapshot: totals.totalMmkSnapshot,
        pricingConfirmed: false,
        status: 'booked',
        createdAt: now,
        updatedAt: now,
        timeline: [
          {
            status: 'booked',
            timestamp: now,
            location: 'Online Portal',
            note: `Booking created for trip ${trip.tripCode} (${facility.city} → ${trip.destinationCity}). Final weight and due price will be confirmed once received at hub.`,
          },
        ],
      };

      try {
        await createBookingDoc(booking);
        return { ok: true, booking };
      } catch (err) {
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save booking.') };
      }
    },
    [bookings, currentUser, effectiveTrips, facilitiesById, firebaseUser, settings.customFxToMmk],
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
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save hub.') };
      }
    },
    [settings.customFxToMmk],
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
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not save trip.') };
      }
    },
    [facilities, trips],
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
        subtotal: totals.subtotal,
        handlingFee: totals.handlingFee,
        totalAmount: totals.totalAmount,
        totalMmkSnapshot: totals.totalMmkSnapshot,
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
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update booking.') };
      }
    },
    [bookings, currentUser?.id, currentUser?.name, isAdmin],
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
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not delete booking.') };
      }
    },
    [bookings, currentUser?.id, isAdmin],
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
      const updated = updateBookingStatusWithTimeline(
        existing,
        status,
        location,
        note,
        new Date().toISOString(),
        enrichedConfirmation,
      );
      try {
        await updateBookingDoc(updated, true);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update status.') };
      }
    },
    [bookings, currentUser?.name],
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
      await commitBulkDispatchDocs(result.updatedTrip, changedBookings);
      return {
        dispatchedCount: result.dispatchedCount,
        remainingBookedCount: result.remainingBookedCount,
        tripCode: trip.tripCode,
      };
    },
    [bookings, effectiveTrips, facilitiesById],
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
      await commitBulkDispatchDocs(result.updatedTrip, changedBookings);
      return {
        arrivedCount: result.arrivedCount,
        unmovedCount: result.unmovedCount,
        tripCode: trip.tripCode,
      };
    },
    [bookings, effectiveTrips],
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
        return { ok: false, error: getFirebaseErrorMessage(err, 'Could not update role.') };
      }
    },
    [currentUser, isAdmin, usersForState],
  );

  const seedInitialCatalog = useCallback(async () => {
    if (!isAdmin) return { ok: false, error: 'Only administrators can seed initial catalog data.' };
    try {
      const result = await seedDefaultCatalogDocs();
      return { ok: true, ...result };
    } catch (err) {
      return { ok: false, error: getFirebaseErrorMessage(err, 'Could not load default catalog.') };
    }
  }, [isAdmin]);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      isCatalogLoaded,
      catalogError,
      emailVerified,
      state,
      sortedTrips,
      currentUser,
      facilitiesById,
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
    }),
    [
      isReady,
      isCatalogLoaded,
      catalogError,
      emailVerified,
      state,
      sortedTrips,
      currentUser,
      facilitiesById,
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
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
