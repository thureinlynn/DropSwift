import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LocalAuthProvider, LocalStorageCargoRepository } from '../data/storage';
import { createSeedState } from '../data/seed';
import type {
  AppDataState,
  AppSettings,
  AuthProvider,
  CargoRepository,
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
  calculateBookingTotals,
  canChangeAccountRole,
  generateRandomAvatarSeed,
  generateTrackingCode,
  getDeterministicAvatarIndex,
  performBulkDispatch,
  sortTripsByNearestDeparture,
  updateBookingStatusWithTimeline,
  validateBookingItems,
} from '../utils/cargoLogic';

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
}

interface AppContextValue {
  isReady: boolean;
  state: AppDataState;
  sortedTrips: ShipmentTrip[];
  currentUser: UserAccount | null;
  facilitiesById: Record<string, Facility>;
  // Auth actions
  signInWithEmail: (email: string, password: string) => Promise<AuthResult>;
  signUpWithEmail: (name: string, email: string, password: string, phone: string) => Promise<AuthResult>;
  signInWithGoogleDemo: () => Promise<AuthResult>;
  signInAsDemoAdmin: () => Promise<AuthResult>;
  signInAsDemoUser: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
  updateCurrentProfile: (patch: {
    name?: string;
    phone?: string;
    gender?: UserGender;
    country?: string;
    city?: string;
  }) => void;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthResult>;
  // Settings actions
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateFxRate: (currency: Exclude<CurrencyCode, 'MMK'>, mmkRate: number) => void;
  // Booking actions
  createBooking: (input: CreateBookingInput) => PackageBooking | null;
  // Admin actions
  saveFacility: (facility: Facility) => void;
  saveTrip: (trip: ShipmentTrip) => void;
  updateBookingDetails: (bookingId: string, patch: {
    recipientName: string;
    recipientPhone: string;
    deliveryNotes?: string;
    items: PackageItem[];
  }) => AuthResult;
  deleteBooking: (bookingId: string) => AuthResult;
  updatePackageStatus: (bookingId: string, status: PackageStatus, location: string, note: string) => void;
  bulkDispatchTrip: (tripId: string) => { dispatchedCount: number; tripCode: string } | null;
  createAdminAccount: (input: { name: string; email: string; password: string; phone: string }) => AuthResult;
  updateUserRole: (targetUserId: string, nextRole: 'user' | 'admin') => AuthResult;
  resetDemoData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({
  children,
  repository,
  authProvider,
}: {
  children: React.ReactNode;
  repository?: CargoRepository;
  authProvider?: AuthProvider;
}) {
  const repoRef = useRef<CargoRepository>(repository ?? new LocalStorageCargoRepository());
  const authRef = useRef<AuthProvider>(authProvider ?? new LocalAuthProvider());

  const [isReady, setIsReady] = useState(false);
  const [state, setState] = useState<AppDataState>(() => createSeedState());
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function hydrate() {
      const [loadedState, session] = await Promise.all([
        repoRef.current.loadState(),
        authRef.current.getSession(),
      ]);
      if (!active) return;
      setState(loadedState);
      if (session?.userId && loadedState.users.some((u) => u.id === session.userId)) {
        setCurrentUserId(session.userId);
      } else {
        setCurrentUserId(null);
      }
      setIsReady(true);
    }
    hydrate();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const isDark = state.settings.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#071521' : '#0B3C5D');
    }
  }, [state.settings.theme]);

  const persistState = useCallback((updater: (prev: AppDataState) => AppDataState) => {
    setState((prev) => {
      const next = updater(prev);
      void repoRef.current.saveState(next);
      return next;
    });
  }, []);

  const facilitiesById = useMemo(() => {
    const map: Record<string, Facility> = {};
    for (const f of state.facilities) map[f.id] = f;
    return map;
  }, [state.facilities]);

  const sortedTrips = useMemo(() => sortTripsByNearestDeparture(state.trips), [state.trips]);

  const currentUser = useMemo(
    () => (currentUserId ? state.users.find((u) => u.id === currentUserId) ?? null : null),
    [currentUserId, state.users],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !password) {
        return { ok: false, error: 'Enter both email and password.' };
      }
      const user = state.users.find((u) => u.email.toLowerCase() === normalized);
      if (!user || user.passwordHash !== password) {
        return { ok: false, error: 'Invalid email or password.' };
      }
      await authRef.current.saveSession({ userId: user.id, signedInAt: new Date().toISOString() });
      setCurrentUserId(user.id);
      return { ok: true, user };
    },
    [state.users],
  );

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string, phone: string): Promise<AuthResult> => {
      const cleanName = name.trim();
      const normalized = email.trim().toLowerCase();
      if (!cleanName || !normalized || password.length < 6) {
        return { ok: false, error: 'Provide your name, a valid email, and a 6+ character password.' };
      }
      if (state.users.some((u) => u.email.toLowerCase() === normalized)) {
        return { ok: false, error: 'An account with this email already exists.' };
      }
      const randomSeed = generateRandomAvatarSeed(cleanName);
      const newUser: UserAccount = {
        id: `user-${Date.now()}`,
        name: cleanName,
        email: normalized,
        passwordHash: password,
        phone: phone.trim(),
        gender: 'other',
        country: 'Myanmar',
        city: 'Yangon',
        role: 'user',
        authProvider: 'email',
        avatarSeed: randomSeed,
        avatarPresetIndex: getDeterministicAvatarIndex(randomSeed),
        createdAt: new Date().toISOString(),
      };
      persistState((prev) => ({
        ...prev,
        users: [...prev.users, newUser],
      }));
      await authRef.current.saveSession({ userId: newUser.id, signedInAt: new Date().toISOString() });
      setCurrentUserId(newUser.id);
      return { ok: true, user: newUser };
    },
    [persistState, state.users],
  );

  const signInWithGoogleDemo = useCallback(async (): Promise<AuthResult> => {
    const profile = authRef.current.getGoogleDemoProfile();
    const existing = state.users.find((u) => u.email.toLowerCase() === profile.email.toLowerCase());
    if (existing) {
      await authRef.current.saveSession({ userId: existing.id, signedInAt: new Date().toISOString() });
      setCurrentUserId(existing.id);
      return { ok: true, user: existing };
    }
    const randomSeed = generateRandomAvatarSeed(profile.name);
    const newUser: UserAccount = {
      id: `user-google-${Date.now()}`,
      name: profile.name,
      email: profile.email,
      passwordHash: '',
      phone: '+95 9 791 402 558',
      gender: 'female',
      country: 'Myanmar',
      city: 'Yangon',
      role: 'user',
      authProvider: 'google',
      avatarSeed: randomSeed,
      avatarPresetIndex: getDeterministicAvatarIndex(randomSeed),
      createdAt: new Date().toISOString(),
    };
    persistState((prev) => ({
      ...prev,
      users: [...prev.users, newUser],
    }));
    await authRef.current.saveSession({ userId: newUser.id, signedInAt: new Date().toISOString() });
    setCurrentUserId(newUser.id);
    return { ok: true, user: newUser };
  }, [persistState, state.users]);

  const signInAsDemoAdmin = useCallback(async (): Promise<AuthResult> => {
    const admin = state.users.find((u) => u.role === 'admin');
    if (!admin) return { ok: false, error: 'No demo admin account found.' };
    await authRef.current.saveSession({ userId: admin.id, signedInAt: new Date().toISOString() });
    setCurrentUserId(admin.id);
    return { ok: true, user: admin };
  }, [state.users]);

  const signInAsDemoUser = useCallback(async (): Promise<AuthResult> => {
    const user = state.users.find((u) => u.role === 'user');
    if (!user) return { ok: false, error: 'No demo user account found.' };
    await authRef.current.saveSession({ userId: user.id, signedInAt: new Date().toISOString() });
    setCurrentUserId(user.id);
    return { ok: true, user };
  }, [state.users]);

  const signOut = useCallback(async () => {
    await authRef.current.saveSession(null);
    setCurrentUserId(null);
  }, []);

  const updateCurrentProfile = useCallback(
    (patch: {
      name?: string;
      phone?: string;
      gender?: UserGender;
      country?: string;
      city?: string;
    }) => {
      if (!currentUserId) return;
      persistState((prev) => ({
        ...prev,
        users: prev.users.map((u) => {
          if (u.id !== currentUserId) return u;
          return {
            ...u,
            name: patch.name !== undefined ? patch.name.trim() || u.name : u.name,
            phone: patch.phone !== undefined ? patch.phone.trim() : u.phone,
            gender: patch.gender !== undefined ? patch.gender : u.gender,
            country: patch.country !== undefined ? patch.country.trim() : u.country,
            city: patch.city !== undefined ? patch.city.trim() : u.city,
          };
        }),
      }));
    },
    [currentUserId, persistState],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthResult> => {
      if (!currentUser) {
        return { ok: false, error: 'You must be signed in to change your password.' };
      }
      if (currentUser.authProvider !== 'email') {
        return { ok: false, error: 'Password changes are only available for email sign-up accounts.' };
      }
      if (currentPassword !== currentUser.passwordHash) {
        return { ok: false, error: 'Current password is incorrect.' };
      }
      if (newPassword.length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters.' };
      }
      persistState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id ? { ...u, passwordHash: newPassword } : u,
        ),
      }));
      return { ok: true, user: { ...currentUser, passwordHash: newPassword } };
    },
    [currentUser, persistState],
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      persistState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
          customFxToMmk: {
            ...prev.settings.customFxToMmk,
            ...(patch.customFxToMmk || {}),
          },
        },
      }));
    },
    [persistState],
  );

  const updateFxRate = useCallback(
    (currency: Exclude<CurrencyCode, 'MMK'>, mmkRate: number) => {
      if (!Number.isFinite(mmkRate) || mmkRate <= 0) return;
      persistState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          customFxToMmk: {
            ...prev.settings.customFxToMmk,
            [currency]: mmkRate,
          },
        },
        facilities: prev.facilities.map((f) =>
          f.currency === currency ? { ...f, mmkFxRate: mmkRate } : f,
        ),
      }));
    },
    [persistState],
  );

  const createBooking = useCallback(
    (input: CreateBookingInput): PackageBooking | null => {
      if (!currentUserId) return null;
      const trip = state.trips.find((t) => t.id === input.tripId);
      if (!trip || trip.status === 'departed' || trip.status === 'arrived') return null;
      const facility = facilitiesById[trip.facilityId];
      if (!facility || !validateBookingItems(input.items).ok) return null;
      if (!input.recipientName.trim() || !input.recipientPhone.trim()) return null;

      const effectiveFx = state.settings.customFxToMmk[facility.currency] || facility.mmkFxRate;
      const totals = calculateBookingTotals(input.items, facility.currency, effectiveFx);
      const now = new Date().toISOString();
      const booking: PackageBooking = {
        id: `pkg-${Date.now()}`,
        trackingCode: generateTrackingCode(
          trip.tripCode,
          state.bookings.length,
          state.bookings.map((b) => b.trackingCode),
        ),
        tripId: trip.id,
        facilityId: facility.id,
        userId: currentUserId,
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
        status: 'booked',
        createdAt: now,
        updatedAt: now,
        timeline: [
          {
            status: 'booked',
            timestamp: now,
            location: 'Online Portal',
            note: `Booking created for trip ${trip.tripCode} (${facility.city} → ${trip.destinationCity}).`,
          },
        ],
      };

      persistState((prev) => ({
        ...prev,
        bookings: [booking, ...prev.bookings],
      }));
      return booking;
    },
    [currentUserId, facilitiesById, persistState, state.bookings, state.settings.customFxToMmk, state.trips],
  );

  const saveFacility = useCallback(
    (facility: Facility) => {
      persistState((prev) => {
        const exists = prev.facilities.some((f) => f.id === facility.id);
        const nextFacilities = exists
          ? prev.facilities.map((f) => (f.id === facility.id ? facility : f))
          : [...prev.facilities, facility];
        return {
          ...prev,
          facilities: nextFacilities,
          settings: {
            ...prev.settings,
            customFxToMmk: {
              ...prev.settings.customFxToMmk,
              [facility.currency]: facility.mmkFxRate,
            },
          },
        };
      });
    },
    [persistState],
  );

  const saveTrip = useCallback(
    (trip: ShipmentTrip) => {
      persistState((prev) => {
        const exists = prev.trips.some((t) => t.id === trip.id);
        const nextTrips = exists
          ? prev.trips.map((t) => (t.id === trip.id ? trip : t))
          : [...prev.trips, trip];
        return { ...prev, trips: nextTrips };
      });
    },
    [persistState],
  );

  const updateBookingDetails = useCallback(
    (
      bookingId: string,
      patch: {
        recipientName: string;
        recipientPhone: string;
        deliveryNotes?: string;
        items: PackageItem[];
      },
    ): AuthResult => {
      if (!patch.recipientName.trim() || !patch.recipientPhone.trim()) {
        return { ok: false, error: 'Recipient name and phone number are required.' };
      }
      const validation = validateBookingItems(patch.items);
      if (!validation.ok) {
        return { ok: false, error: validation.error || 'Invalid booking items.' };
      }
      const existing = state.bookings.find((b) => b.id === bookingId);
      if (!existing) {
        return { ok: false, error: 'Booking not found.' };
      }
      const isAdmin = currentUser?.role === 'admin';
      if (!isAdmin && (existing.userId !== currentUserId || existing.status !== 'booked')) {
        return { ok: false, error: 'Only bookings in Booked status can be edited.' };
      }
      const now = new Date().toISOString();
      persistState((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) => {
          if (b.id !== bookingId) return b;
          const totals = calculateBookingTotals(patch.items, b.currency, b.mmkFxRateSnapshot);
          return {
            ...b,
            recipientName: patch.recipientName.trim(),
            recipientPhone: patch.recipientPhone.trim(),
            deliveryNotes: patch.deliveryNotes?.trim() || undefined,
            items: patch.items.map((item) => ({ ...item, itemType: item.itemType.trim() })),
            subtotal: totals.subtotal,
            handlingFee: totals.handlingFee,
            totalAmount: totals.totalAmount,
            totalMmkSnapshot: totals.totalMmkSnapshot,
            updatedAt: now,
          };
        }),
      }));
      return { ok: true };
    },
    [currentUser?.role, currentUserId, persistState, state.bookings],
  );

  const deleteBooking = useCallback(
    (bookingId: string): AuthResult => {
      const existing = state.bookings.find((b) => b.id === bookingId);
      if (!existing) {
        return { ok: false, error: 'Booking not found.' };
      }
      const isAdmin = currentUser?.role === 'admin';
      if (!isAdmin && (existing.userId !== currentUserId || existing.status !== 'booked')) {
        return { ok: false, error: 'Only bookings in Booked status can be cancelled.' };
      }
      persistState((prev) => ({
        ...prev,
        bookings: prev.bookings.filter((b) => b.id !== bookingId),
      }));
      return { ok: true };
    },
    [currentUser?.role, currentUserId, persistState, state.bookings],
  );

  const updatePackageStatus = useCallback(
    (bookingId: string, status: PackageStatus, location: string, note: string) => {
      persistState((prev) => ({
        ...prev,
        bookings: prev.bookings.map((b) =>
          b.id === bookingId ? updateBookingStatusWithTimeline(b, status, location, note) : b,
        ),
      }));
    },
    [persistState],
  );

  const bulkDispatchTrip = useCallback(
    (tripId: string) => {
      const trip = state.trips.find((t) => t.id === tripId);
      if (!trip) return null;
      const facility = facilitiesById[trip.facilityId];
      const result = performBulkDispatch(
        trip,
        state.bookings,
        facility?.city || trip.originCity,
      );
      persistState((prev) => ({
        ...prev,
        trips: prev.trips.map((t) => (t.id === tripId ? result.updatedTrip : t)),
        bookings: result.updatedBookings,
      }));
      return { dispatchedCount: result.dispatchedCount, tripCode: trip.tripCode };
    },
    [facilitiesById, persistState, state.bookings, state.trips],
  );

  const createAdminAccount = useCallback(
    (input: { name: string; email: string; password: string; phone: string }): AuthResult => {
      const cleanName = input.name.trim();
      const normalized = input.email.trim().toLowerCase();
      if (!cleanName || !normalized || input.password.length < 6) {
        return { ok: false, error: 'Name, email, and a 6+ character password are required.' };
      }
      if (state.users.some((u) => u.email.toLowerCase() === normalized)) {
        return { ok: false, error: 'An account with this email already exists.' };
      }
      const randomSeed = generateRandomAvatarSeed(cleanName);
      const admin: UserAccount = {
        id: `admin-${Date.now()}`,
        name: cleanName,
        email: normalized,
        passwordHash: input.password,
        phone: input.phone.trim(),
        gender: 'other',
        country: 'Myanmar',
        city: 'Yangon',
        role: 'admin',
        authProvider: 'email',
        avatarSeed: randomSeed,
        avatarPresetIndex: getDeterministicAvatarIndex(randomSeed),
        createdAt: new Date().toISOString(),
      };
      persistState((prev) => ({
        ...prev,
        users: [...prev.users, admin],
      }));
      return { ok: true, user: admin };
    },
    [persistState, state.users],
  );

  const updateUserRole = useCallback(
    (targetUserId: string, nextRole: 'user' | 'admin'): AuthResult => {
      if (!currentUser || currentUser.role !== 'admin') {
        return { ok: false, error: 'Only administrators can change account roles.' };
      }
      const check = canChangeAccountRole(state.users, currentUser.id, targetUserId, nextRole);
      if (!check.ok) {
        return { ok: false, error: check.error };
      }
      let updated: UserAccount | undefined;
      persistState((prev) => ({
        ...prev,
        users: prev.users.map((u) => {
          if (u.id !== targetUserId) return u;
          updated = { ...u, role: nextRole };
          return updated;
        }),
      }));
      return { ok: true, user: updated };
    },
    [currentUser, persistState, state.users],
  );

  const resetDemoData = useCallback(async () => {
    const reset = await repoRef.current.resetState();
    setState(reset);
    await authRef.current.saveSession(null);
    setCurrentUserId(null);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      state,
      sortedTrips,
      currentUser,
      facilitiesById,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogleDemo,
      signInAsDemoAdmin,
      signInAsDemoUser,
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
      createAdminAccount,
      updateUserRole,
      resetDemoData,
    }),
    [
      isReady,
      state,
      sortedTrips,
      currentUser,
      facilitiesById,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogleDemo,
      signInAsDemoAdmin,
      signInAsDemoUser,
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
      createAdminAccount,
      updateUserRole,
      resetDemoData,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
