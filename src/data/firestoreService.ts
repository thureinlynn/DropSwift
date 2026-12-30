import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isBootstrapAdminEmail,
  isPermissionDeniedError,
  OperationType,
} from '../lib/firebase';
import { createSeedState, SEED_PROMO_CODES } from './seed';
import type {
  BookingSource,
  CurrencyCode,
  ExpenseCategory,
  ExpenseRecord,
  Facility,
  InvoiceStatus,
  LoyaltyConfig,
  PackageBooking,
  PackageItem,
  PackageStatus,
  PointTransaction,
  PosIntakeStage,
  PromoCode,
  RegionCode,
  ShipmentTrip,
  UserAccount,
  UserGender,
  UserRole,
} from '../types/domain';
import {
  generateRandomAvatarSeed,
  getDeterministicAvatarIndex,
  updateBookingStatusWithTimeline,
  type StatusPricingConfirmation,
} from '../utils/cargoLogic';
import { convertToMmk, DEFAULT_FX_TO_MMK, getCurrencyForRegion } from '../utils/currency';
import { calculateNextBookingPointsAward, normalizeLoyaltyConfig } from '../utils/loyalty';
import {
  clampRecentTimeline,
  normalizePhoneForFirestoreRule,
} from '../utils/firestoreDiagnostics';
import type { DemoDataBreakdown, DropSwiftBackupPayload } from '../utils/backupData';

const createdAtCache = new Map<string, Timestamp>();

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? stripUndefined(item as Record<string, unknown>)
          : item,
      );
    } else {
      out[k] = v;
    }
  }
  return out;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function cacheCreatedAt(pathKey: string, val: unknown) {
  if (val instanceof Timestamp) {
    createdAtCache.set(pathKey, val);
  }
}

async function resolveCreatedAt(col: string, id: string): Promise<Timestamp | ReturnType<typeof serverTimestamp>> {
  const key = `${col}/${id}`;
  const cached = createdAtCache.get(key);
  if (cached) return cached;
  try {
    const snap = await getDoc(doc(db, col, id));
    if (snap.exists()) {
      const ts = snap.data().createdAt;
      if (ts instanceof Timestamp) {
        createdAtCache.set(key, ts);
        return ts;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, key);
  }
  return serverTimestamp();
}

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function mapFacilityDoc(id: string, data: Record<string, unknown>): Facility {
  cacheCreatedAt(`facilities/${id}`, data.createdAt);
  const region = (data.region as Facility['region']) || 'TH';
  const expectedCurrency = getCurrencyForRegion(region);
  const storedCurrency = data.currency as Facility['currency'] | undefined;
  const currencyMismatch = storedCurrency !== expectedCurrency;
  return {
    id,
    code: String(data.code || ''),
    region,
    name: String(data.name || ''),
    city: String(data.city || ''),
    country: String(data.country || ''),
    currency: expectedCurrency,
    mmkFxRate:
      expectedCurrency === 'MMK'
        ? 1
        : currencyMismatch
          ? DEFAULT_FX_TO_MMK[expectedCurrency]
          : Number(data.mmkFxRate) || DEFAULT_FX_TO_MMK[expectedCurrency],
    facilityAddress: String(data.facilityAddress || ''),
    pickupAddress: String(data.pickupAddress || ''),
    phone: String(data.phone || ''),
    viber: String(data.viber || ''),
    whatsapp: String(data.whatsapp || ''),
    operatingHours: String(data.operatingHours || ''),
    addressFormatTips: data.addressFormatTips ? String(data.addressFormatTips) : '',
  };
}

function mapTripDoc(id: string, data: Record<string, unknown>): ShipmentTrip {
  cacheCreatedAt(`trips/${id}`, data.createdAt);
  const rawRateCard = Array.isArray(data.rateCard) ? data.rateCard : [];
  return {
    id,
    tripCode: String(data.tripCode || ''),
    facilityId: String(data.facilityId || ''),
    originCity: String(data.originCity || ''),
    destinationCity: String(data.destinationCity || ''),
    departureDate: String(data.departureDate || ''),
    cutoffDate: String(data.cutoffDate || ''),
    estimatedDurationDays: String(data.estimatedDurationDays || ''),
    status: (data.status as ShipmentTrip['status']) || 'scheduled',
    ...(data.departedAt ? { departedAt: String(data.departedAt) } : {}),
    rateCard: rawRateCard.slice(0, 30) as ShipmentTrip['rateCard'],
  };
}

function mapBookingDoc(id: string, data: Record<string, unknown>): PackageBooking {
  cacheCreatedAt(`bookings/${id}`, data.createdAt);
  return {
    id,
    trackingCode: String(data.trackingCode || ''),
    tripId: String(data.tripId || ''),
    facilityId: String(data.facilityId || ''),
    userId: String(data.userId || ''),
    recipientName: String(data.recipientName || ''),
    recipientPhone: String(data.recipientPhone || ''),
    ...(data.deliveryNotes ? { deliveryNotes: String(data.deliveryNotes) } : {}),
    currency: (data.currency as PackageBooking['currency']) || 'USD',
    mmkFxRateSnapshot: Number(data.mmkFxRateSnapshot) || 1,
    items: (Array.isArray(data.items) ? data.items : []) as PackageItem[],
    subtotal: Number(data.subtotal) || 0,
    handlingFee: Number(data.handlingFee) || 0,
    totalAmount: Number(data.totalAmount) || 0,
    totalMmkSnapshot: Number(data.totalMmkSnapshot) || 0,
    pricingConfirmed: Boolean(data.pricingConfirmed),
    ...(typeof data.confirmedWeightKg === 'number' ? { confirmedWeightKg: data.confirmedWeightKg } : {}),
    ...(data.confirmedAt ? { confirmedAt: String(data.confirmedAt) } : {}),
    ...(data.confirmedBy ? { confirmedBy: String(data.confirmedBy) } : {}),
    status: (data.status as PackageBooking['status']) || 'booked',
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    timeline: (Array.isArray(data.timeline) ? data.timeline : []) as PackageBooking['timeline'],
    ...(data.bookingSource ? { bookingSource: data.bookingSource as PackageBooking['bookingSource'] } : {}),
    ...(data.createdByAdminId ? { createdByAdminId: String(data.createdByAdminId) } : {}),
    ...(typeof data.isWalkInCustomer === 'boolean' ? { isWalkInCustomer: data.isWalkInCustomer } : {}),
    ...(data.customerEmail ? { customerEmail: String(data.customerEmail) } : {}),
    ...(data.customerAddress ? { customerAddress: String(data.customerAddress) } : {}),
    ...(typeof data.declaredValue === 'number' ? { declaredValue: data.declaredValue } : {}),
    ...(data.dimensionsCm && typeof data.dimensionsCm === 'object'
      ? { dimensionsCm: data.dimensionsCm as PackageBooking['dimensionsCm'] }
      : {}),
    ...(typeof data.volumetricWeightKg === 'number' ? { volumetricWeightKg: data.volumetricWeightKg } : {}),
    ...(Array.isArray(data.addOns) ? { addOns: data.addOns as PackageBooking['addOns'] } : {}),
    ...(data.adminNotes ? { adminNotes: String(data.adminNotes) } : {}),
    ...(data.invoiceId ? { invoiceId: String(data.invoiceId) } : {}),
    ...(data.paymentStatus ? { paymentStatus: data.paymentStatus as PackageBooking['paymentStatus'] } : {}),
    ...(data.intakeStage ? { intakeStage: data.intakeStage as PackageBooking['intakeStage'] } : {}),
    ...(typeof data.subtotalAmount === 'number' ? { subtotalAmount: data.subtotalAmount } : { subtotalAmount: Number(data.subtotal) || 0 }),
    ...(typeof data.tierDiscountPercent === 'number' ? { tierDiscountPercent: data.tierDiscountPercent } : {}),
    ...(typeof data.tierDiscountAmount === 'number' ? { tierDiscountAmount: data.tierDiscountAmount } : {}),
    ...(data.promoCodeUsed ? { promoCodeUsed: String(data.promoCodeUsed) } : {}),
    ...(typeof data.promoDiscountAmount === 'number' ? { promoDiscountAmount: data.promoDiscountAmount } : {}),
    ...(typeof data.finalTotalAmount === 'number' ? { finalTotalAmount: data.finalTotalAmount } : { finalTotalAmount: Number(data.totalAmount) || 0 }),
    ...(typeof data.pointsEarned === 'number' ? { pointsEarned: data.pointsEarned } : {}),
    ...(typeof data.pointsAwarded === 'boolean' ? { pointsAwarded: data.pointsAwarded } : {}),
  };
}

function mapUserDoc(id: string, data: Record<string, unknown>): UserAccount {
  cacheCreatedAt(`users/${id}`, data.createdAt);
  const avatarSeed = String(data.avatarSeed || id);
  return {
    id,
    name: String(data.name || 'Member'),
    email: String(data.email || ''),
    passwordHash: '',
    phone: String(data.phone || ''),
    ...(data.gender === 'male' || data.gender === 'female' || data.gender === 'other'
      ? { gender: data.gender }
      : {}),
    ...(data.country ? { country: String(data.country) } : {}),
    ...(data.city ? { city: String(data.city) } : {}),
    role: data.role === 'admin' ? 'admin' : 'user',
    authProvider: data.authProvider === 'google' ? 'google' : 'email',
    ...(data.avatarUrl ? { avatarUrl: String(data.avatarUrl) } : {}),
    avatarSeed,
    avatarPresetIndex:
      typeof data.avatarPresetIndex === 'number'
        ? data.avatarPresetIndex
        : getDeterministicAvatarIndex(avatarSeed),
    points: typeof data.points === 'number' && Number.isFinite(data.points) ? Math.max(0, Math.floor(data.points)) : 0,
    createdAt: toIsoString(data.createdAt),
  };
}

function mapPromoCodeDoc(id: string, data: Record<string, unknown>): PromoCode {
  cacheCreatedAt(`promoCodes/${id}`, data.createdAt);
  return {
    id,
    code: String(data.code || '').trim().toUpperCase(),
    description: String(data.description || ''),
    discountType: data.discountType === 'fixed_mmk' ? 'fixed_mmk' : 'percentage',
    value: Math.max(0, Number(data.value) || 0),
    facilityId: data.facilityId ? String(data.facilityId) : 'ALL',
    minOrderMmk: typeof data.minOrderMmk === 'number' ? Math.max(0, data.minOrderMmk) : 0,
    maxUses: Math.max(0, Number(data.maxUses) || 0),
    usedCount: Math.max(0, Number(data.usedCount) || 0),
    expiresAt: String(data.expiresAt || '2027-12-31T23:59:59Z'),
    isActive: data.isActive !== false,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapPointTransactionDoc(id: string, data: Record<string, unknown>): PointTransaction {
  return {
    id,
    userId: String(data.userId || ''),
    ...(data.bookingId ? { bookingId: String(data.bookingId) } : {}),
    ...(data.trackingCode ? { trackingCode: String(data.trackingCode) } : {}),
    points: Number(data.points) || 0,
    reason: String(data.reason || 'Loyalty points'),
    type: data.type === 'adjusted' ? 'adjusted' : 'earned',
    createdAt: toIsoString(data.createdAt),
  };
}

export function subscribePublicCatalog(callbacks: {
  onFacilities: (facilities: Facility[]) => void;
  onTrips: (trips: ShipmentTrip[]) => void;
  onGlobalFx: (customFx: Partial<Record<Exclude<CurrencyCode, 'MMK'>, number>>) => void;
  onLoyaltyConfig?: (config: LoyaltyConfig) => void;
  onError?: (error: unknown) => void;
}): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      query(collection(db, 'facilities'), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) =>
          mapFacilityDoc(d.id, d.data() as Record<string, unknown>),
        );
        callbacks.onFacilities(list);
      },
      (error) => {
        console.error('Facilities listener error:', error);
        callbacks.onError?.(error);
      },
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'trips'), limit(200)),
      (snap) => {
        const list = snap.docs.map((d) =>
          mapTripDoc(d.id, d.data() as Record<string, unknown>),
        );
        callbacks.onTrips(list);
      },
      (error) => {
        console.error('Trips listener error:', error);
        callbacks.onError?.(error);
      },
    ),
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'settings', 'global'),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as {
          customFxToMmk?: Record<string, unknown>;
          loyaltyConfig?: Partial<LoyaltyConfig>;
        };
        if (data.customFxToMmk && typeof data.customFxToMmk === 'object') {
          const clean: Partial<Record<Exclude<CurrencyCode, 'MMK'>, number>> = {};
          const keys: Exclude<CurrencyCode, 'MMK'>[] = [
            'USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB',
          ];
          for (const k of keys) {
            const v = Number(data.customFxToMmk[k]);
            if (Number.isFinite(v) && v > 0) clean[k] = v;
          }
          callbacks.onGlobalFx(clean);
        }
        if (data.loyaltyConfig && typeof data.loyaltyConfig === 'object') {
          callbacks.onLoyaltyConfig?.(normalizeLoyaltyConfig(data.loyaltyConfig));
        }
      },
      (error) => {
        console.error('Settings listener error:', error);
      },
    ),
  );

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export function subscribePromoCodes(
  onPromoCodes: (promos: PromoCode[]) => void,
  onPermissionDenied?: () => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'promoCodes'), limit(150)),
    (snap) => {
      const list = snap.docs
        .map((d) => mapPromoCodeDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.code.localeCompare(b.code));
      onPromoCodes(list);
    },
    (error) => {
      if (isPermissionDeniedError(error)) {
        onPermissionDenied?.();
        return;
      }
      console.error('PromoCodes listener error:', error);
    },
  );
}

export function subscribePointTransactions(
  userId: string,
  isAdmin: boolean,
  onTransactions: (txs: PointTransaction[]) => void,
  onPermissionDenied?: () => void,
): Unsubscribe {
  const q = isAdmin
    ? query(collection(db, 'pointTransactions'), limit(250))
    : query(collection(db, 'pointTransactions'), where('userId', '==', userId), limit(120));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapPointTransactionDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onTransactions(list);
    },
    (error) => {
      if (isPermissionDeniedError(error)) {
        onPermissionDenied?.();
        return;
      }
      console.error('PointTransactions listener error:', error);
    },
  );
}

export function subscribeCurrentUserDoc(
  userId: string,
  onUser: (user: UserAccount) => void,
): Unsubscribe {
  const cleanId = sanitizeId(userId);
  return onSnapshot(
    doc(db, 'users', cleanId),
    (snap) => {
      if (!snap.exists()) return;
      onUser(mapUserDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    () => {
      // ignore transient listener error on signout
    },
  );
}

export function subscribeUserBookings(
  userId: string,
  isAdmin: boolean,
  onBookings: (bookings: PackageBooking[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  const path = 'bookings';
  const q = isAdmin
    ? query(collection(db, path), limit(300))
    : query(collection(db, path), where('userId', '==', userId), limit(150));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapBookingDoc(d.id, d.data() as Record<string, unknown>),
      );
      onBookings(list);
    },
    (error) => {
      console.error('Bookings listener error:', error);
      onError?.(error);
    },
  );
}

export function subscribeAllUsersForAdmin(
  onUsers: (users: UserAccount[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'users'), limit(300)),
    (snap) => {
      const list = snap.docs.map((d) =>
        mapUserDoc(d.id, d.data() as Record<string, unknown>),
      );
      onUsers(list);
    },
    (error) => {
      console.error('Users listener error:', error);
      onError?.(error);
    },
  );
}

export async function isUidAdminInFirestore(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

const inFlightProfileRequests = new Map<string, Promise<UserAccount>>();

function sanitizePhotoUrlForFirestore(raw?: string | null): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 600) return undefined;
  try {
    const parsed = new URL(trimmed);
    const normalized = parsed.toString();
    return parsed.protocol === 'https:' && normalized.length <= 600
      ? normalized
      : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchOrCreateUserProfile(params: {
  uid: string;
  email: string;
  displayName?: string | null;
  phoneNumber?: string | null;
  photoURL?: string | null;
  emailVerified: boolean;
  provider: 'google' | 'email';
}): Promise<UserAccount> {
  const uid = sanitizeId(params.uid);
  const existingReq = inFlightProfileRequests.get(uid);
  if (existingReq) return existingReq;

  const task = (async (): Promise<UserAccount> => {
    const email = params.email.trim().toLowerCase();
    const isBootstrap = params.emailVerified && isBootstrapAdminEmail(email);
    const cleanPhotoUrl = sanitizePhotoUrlForFirestore(params.photoURL);

    const userRef = doc(db, 'users', uid);
    let snap;
    try {
      snap = await getDoc(userRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    }

    if (snap.exists()) {
      const existing = mapUserDoc(snap.id, snap.data() as Record<string, unknown>);
      const adminDocExists = await isUidAdminInFirestore(uid);
      const effectiveRole: UserRole =
        isBootstrap || adminDocExists ? 'admin' : 'user';

      const pendingUpdates: Record<string, unknown> = {};
      if (isBootstrap && existing.role !== 'admin') {
        pendingUpdates.role = 'admin';
      }
      if (cleanPhotoUrl && !existing.avatarUrl) {
        pendingUpdates.avatarUrl = cleanPhotoUrl;
      }

      if (Object.keys(pendingUpdates).length > 0) {
        try {
          await updateDoc(userRef, {
            ...pendingUpdates,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          console.warn('Could not sync user profile updates:', error);
        }
      }

      if (isBootstrap && !adminDocExists) {
        try {
          await setDoc(doc(db, 'admins', uid), {
            uid,
            email,
            grantedBy: uid,
            createdAt: serverTimestamp(),
          });
        } catch (error) {
          console.warn('Could not auto-create bootstrap admin doc:', error);
        }
      }
      return {
        ...existing,
        role: effectiveRole,
        ...(existing.avatarUrl || cleanPhotoUrl
          ? { avatarUrl: existing.avatarUrl || cleanPhotoUrl }
          : {}),
      };
    }

    const fallbackName =
      (params.displayName || email.split('@')[0] || 'Member').trim().slice(0, 120);
    const avatarSeed = generateRandomAvatarSeed(fallbackName);
    const role: UserRole = isBootstrap ? 'admin' : 'user';

    const newUserLocal: UserAccount = {
      id: uid,
      name: fallbackName,
      email,
      passwordHash: '',
      phone: (params.phoneNumber || '').trim().slice(0, 40),
      gender: 'other',
      country: 'Myanmar',
      city: 'Yangon',
      role,
      authProvider: params.provider,
      ...(cleanPhotoUrl ? { avatarUrl: cleanPhotoUrl } : {}),
      avatarSeed,
      avatarPresetIndex: getDeterministicAvatarIndex(avatarSeed),
      points: 0,
      createdAt: new Date().toISOString(),
    };

    const payload = stripUndefined({
      id: uid,
      name: newUserLocal.name,
      email: newUserLocal.email,
      phone: newUserLocal.phone,
      gender: newUserLocal.gender,
      country: newUserLocal.country,
      city: newUserLocal.city,
      role: newUserLocal.role,
      authProvider: newUserLocal.authProvider,
      avatarUrl: newUserLocal.avatarUrl,
      avatarSeed: newUserLocal.avatarSeed,
      avatarPresetIndex: newUserLocal.avatarPresetIndex,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    try {
      await setDoc(userRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
    }

    if (isBootstrap) {
      try {
        await setDoc(doc(db, 'admins', uid), {
          uid,
          email,
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      } catch (error) {
        console.warn('Could not auto-create bootstrap admin doc:', error);
      }
    }

    return newUserLocal;
  })();

  inFlightProfileRequests.set(uid, task);
  try {
    return await task;
  } finally {
    inFlightProfileRequests.delete(uid);
  }
}

export async function updateUserProfileDoc(
  uid: string,
  patch: {
    name?: string;
    phone?: string;
    gender?: UserGender;
    country?: string;
    city?: string;
  },
): Promise<void> {
  const cleanId = sanitizeId(uid);
  const path = `users/${cleanId}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name !== undefined) updatePayload.name = patch.name.trim().slice(0, 120);
  if (patch.phone !== undefined) updatePayload.phone = patch.phone.trim().slice(0, 40);
  if (patch.gender !== undefined) updatePayload.gender = patch.gender;
  if (patch.country !== undefined) updatePayload.country = patch.country.trim().slice(0, 80);
  if (patch.city !== undefined) updatePayload.city = patch.city.trim().slice(0, 80);

  try {
    await updateDoc(doc(db, 'users', cleanId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setUserRoleDocs(
  targetUser: UserAccount,
  nextRole: UserRole,
): Promise<void> {
  const uid = sanitizeId(targetUser.id);
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) throw new Error('Must be signed in as admin.');

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    role: nextRole,
    updatedAt: serverTimestamp(),
  });
  if (nextRole === 'admin') {
    batch.set(doc(db, 'admins', uid), {
      uid,
      email: targetUser.email.trim().toLowerCase().slice(0, 160),
      grantedBy: actorUid,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.delete(doc(db, 'admins', uid));
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function upsertFacilityDoc(facility: Facility): Promise<void> {
  const id = sanitizeId(facility.id);
  const path = `facilities/${id}`;
  const ref = doc(db, 'facilities', id);
  const exists = createdAtCache.has(path) || (await getDoc(ref)).exists();
  const createdAt = exists ? await resolveCreatedAt('facilities', id) : serverTimestamp();

  const regionCurrency = getCurrencyForRegion(facility.region);
  const safeFxRate =
    regionCurrency === 'MMK'
      ? 1
      : Number(facility.mmkFxRate) || DEFAULT_FX_TO_MMK[regionCurrency];
  const payload = stripUndefined({
    id,
    code: facility.code.trim().slice(0, 20),
    region: facility.region,
    name: facility.name.trim().slice(0, 120),
    city: facility.city.trim().slice(0, 80),
    country: facility.country.trim().slice(0, 80),
    currency: regionCurrency,
    mmkFxRate: safeFxRate,
    facilityAddress: facility.facilityAddress.trim().slice(0, 400),
    pickupAddress: (facility.pickupAddress || '').trim().slice(0, 400),
    phone: (facility.phone || '').trim().slice(0, 60),
    viber: (facility.viber || '').trim().slice(0, 60),
    whatsapp: (facility.whatsapp || '').trim().slice(0, 60),
    operatingHours: (facility.operatingHours || '').trim().slice(0, 120),
    addressFormatTips: (facility.addressFormatTips || '').trim().slice(0, 1200),
    createdAt,
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveGlobalFxDoc(
  customFxToMmk: Record<Exclude<CurrencyCode, 'MMK'>, number>,
): Promise<void> {
  const path = 'settings/global';
  try {
    await setDoc(
      doc(db, 'settings', 'global'),
      {
        customFxToMmk,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveLoyaltyConfigDoc(
  loyaltyConfig: LoyaltyConfig,
  fallbackFxToMmk: Record<Exclude<CurrencyCode, 'MMK'>, number>,
): Promise<void> {
  const path = 'settings/global';
  const cleanConfig = normalizeLoyaltyConfig(loyaltyConfig);
  try {
    const ref = doc(db, 'settings', 'global');
    const existingSnap = await getDoc(ref);
    const fx =
      existingSnap.exists() && existingSnap.data()?.customFxToMmk
        ? existingSnap.data().customFxToMmk
        : fallbackFxToMmk;
    await setDoc(
      ref,
      {
        customFxToMmk: fx,
        loyaltyConfig: cleanConfig,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertPromoCodeDoc(promo: PromoCode): Promise<void> {
  const id = sanitizeId(promo.id || `promo-${Date.now()}`);
  const path = `promoCodes/${id}`;
  const ref = doc(db, 'promoCodes', id);
  const exists = createdAtCache.has(path) || (await getDoc(ref)).exists();
  const createdAt = exists ? await resolveCreatedAt('promoCodes', id) : serverTimestamp();

  const cleanCode = promo.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
  const payload = stripUndefined({
    id,
    code: cleanCode,
    description: (promo.description || '').trim().slice(0, 300),
    discountType: promo.discountType === 'fixed_mmk' ? 'fixed_mmk' : 'percentage',
    value: Math.max(0, Number(promo.value) || 0),
    facilityId: (promo.facilityId || 'ALL').trim().slice(0, 64) || 'ALL',
    minOrderMmk: Math.max(0, Number(promo.minOrderMmk) || 0),
    maxUses: Math.max(0, Math.round(Number(promo.maxUses) || 0)),
    usedCount: Math.max(0, Math.round(Number(promo.usedCount) || 0)),
    expiresAt: (promo.expiresAt || '2027-12-31T23:59:59Z').slice(0, 40),
    isActive: Boolean(promo.isActive),
    createdAt,
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function togglePromoCodeActiveDoc(promoId: string, nextActive: boolean): Promise<void> {
  const id = sanitizeId(promoId);
  const path = `promoCodes/${id}`;
  try {
    await updateDoc(doc(db, 'promoCodes', id), {
      isActive: Boolean(nextActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePromoCodeDoc(promoId: string): Promise<void> {
  const id = sanitizeId(promoId);
  const path = `promoCodes/${id}`;
  try {
    await deleteDoc(doc(db, 'promoCodes', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function seedDemoPromoCodesDocs(): Promise<number> {
  const batch = writeBatch(db);
  for (const promo of SEED_PROMO_CODES) {
    const id = sanitizeId(promo.id);
    batch.set(
      doc(db, 'promoCodes', id),
      stripUndefined({
        id,
        code: promo.code,
        description: promo.description,
        discountType: promo.discountType,
        value: promo.value,
        facilityId: promo.facilityId || 'ALL',
        minOrderMmk: promo.minOrderMmk || 0,
        maxUses: promo.maxUses,
        usedCount: promo.usedCount,
        expiresAt: promo.expiresAt,
        isActive: promo.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'promoCodes');
  }
  return SEED_PROMO_CODES.length;
}

export async function upsertTripDoc(trip: ShipmentTrip): Promise<void> {
  const id = sanitizeId(trip.id);
  const path = `trips/${id}`;
  const ref = doc(db, 'trips', id);
  const exists = createdAtCache.has(path) || (await getDoc(ref)).exists();
  const createdAt = exists ? await resolveCreatedAt('trips', id) : serverTimestamp();

  const payload = stripUndefined({
    id,
    tripCode: trip.tripCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32),
    facilityId: sanitizeId(trip.facilityId),
    originCity: trip.originCity.trim().slice(0, 80),
    destinationCity: trip.destinationCity.trim().slice(0, 80),
    departureDate: trip.departureDate.slice(0, 40),
    cutoffDate: trip.cutoffDate.slice(0, 40),
    estimatedDurationDays: trip.estimatedDurationDays.trim().slice(0, 40),
    status: trip.status,
    departedAt: trip.departedAt ? trip.departedAt.slice(0, 40) : undefined,
    rateCard: trip.rateCard.slice(0, 30),
    createdAt,
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, exists ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function createBookingDoc(
  booking: PackageBooking,
  promoCodeId?: string,
): Promise<void> {
  const id = sanitizeId(booking.id);
  const path = `bookings/${id}`;

  const hasDiscountOrPromo = Boolean(
    (booking.tierDiscountPercent ?? 0) > 0 ||
      (booking.tierDiscountAmount ?? 0) > 0 ||
      booking.promoCodeUsed ||
      (booking.promoDiscountAmount ?? 0) > 0,
  );

  const payload = stripUndefined({
    id,
    trackingCode: booking.trackingCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40),
    tripId: sanitizeId(booking.tripId),
    facilityId: sanitizeId(booking.facilityId),
    userId: sanitizeId(booking.userId),
    recipientName: booking.recipientName.trim().slice(0, 120),
    recipientPhone: booking.recipientPhone.trim().slice(0, 40),
    deliveryNotes: booking.deliveryNotes?.trim() ? booking.deliveryNotes.trim().slice(0, 600) : undefined,
    currency: booking.currency,
    mmkFxRateSnapshot: booking.mmkFxRateSnapshot,
    items: booking.items.slice(0, 50),
    subtotal: booking.subtotal,
    ...(hasDiscountOrPromo ? { subtotalAmount: booking.subtotalAmount ?? booking.subtotal } : {}),
    handlingFee: booking.handlingFee,
    ...(hasDiscountOrPromo ? { tierDiscountPercent: booking.tierDiscountPercent ?? 0 } : {}),
    ...(hasDiscountOrPromo ? { tierDiscountAmount: booking.tierDiscountAmount ?? 0 } : {}),
    promoCodeUsed: booking.promoCodeUsed ? booking.promoCodeUsed.trim().toUpperCase().slice(0, 40) : undefined,
    ...(hasDiscountOrPromo ? { promoDiscountAmount: booking.promoDiscountAmount ?? 0 } : {}),
    ...(hasDiscountOrPromo ? { finalTotalAmount: booking.finalTotalAmount ?? booking.totalAmount } : {}),
    totalAmount: booking.totalAmount,
    totalMmkSnapshot: booking.totalMmkSnapshot,
    pricingConfirmed: false,
    status: 'booked',
    timeline: booking.timeline.slice(0, 50),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (!promoCodeId) {
    try {
      await setDoc(doc(db, 'bookings', id), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
    return;
  }

  const cleanPromoId = sanitizeId(promoCodeId);
  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', id);
      const promoRef = doc(db, 'promoCodes', cleanPromoId);
      const promoSnap = await tx.get(promoRef);

      tx.set(bookingRef, payload);

      if (promoSnap.exists()) {
        const promoData = promoSnap.data() as Record<string, unknown>;
        const maxUses = Math.max(0, Number(promoData.maxUses) || 0);
        const usedCount = Math.max(0, Number(promoData.usedCount) || 0);
        if (promoData.isActive === false) {
          throw new Error('Selected promo code is no longer active.');
        }
        if (maxUses > 0 && usedCount >= maxUses) {
          throw new Error('Selected promo code has reached its usage limit.');
        }
        tx.update(promoRef, {
          usedCount: usedCount + 1,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Selected promo code')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBookingDoc(
  booking: PackageBooking,
  isAdminAction: boolean,
): Promise<void> {
  const id = sanitizeId(booking.id);
  const path = `bookings/${id}`;
  const ref = doc(db, 'bookings', id);
  const safeName = booking.recipientName.trim().slice(0, 120) || 'Customer';
  const safePhone = normalizePhoneForFirestoreRule(booking.recipientPhone);
  const hasDiscountOrPromo = Boolean(
    (booking.tierDiscountPercent ?? 0) > 0 ||
      (booking.tierDiscountAmount ?? 0) > 0 ||
      booking.promoCodeUsed ||
      (booking.promoDiscountAmount ?? 0) > 0 ||
      typeof booking.subtotalAmount === 'number',
  );

  try {
    if (!isAdminAction) {
      // Strictly match owner allowed diff keys in firestore.rules
      const ownerPatch: Record<string, unknown> = {
        recipientName: safeName,
        recipientPhone: safePhone,
        deliveryNotes: booking.deliveryNotes?.trim()
          ? booking.deliveryNotes.trim().slice(0, 600)
          : deleteField(),
        items: booking.items.slice(0, 50).map((item) =>
          stripUndefined(item as unknown as Record<string, unknown>),
        ),
        subtotal: booking.subtotal,
        ...(hasDiscountOrPromo
          ? {
              subtotalAmount: booking.subtotalAmount ?? booking.subtotal,
              tierDiscountPercent: booking.tierDiscountPercent ?? 0,
              tierDiscountAmount: booking.tierDiscountAmount ?? 0,
              promoDiscountAmount: booking.promoDiscountAmount ?? 0,
              finalTotalAmount: booking.finalTotalAmount ?? booking.totalAmount,
            }
          : {}),
        handlingFee: booking.handlingFee,
        totalAmount: booking.totalAmount,
        totalMmkSnapshot: booking.totalMmkSnapshot,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(ref, ownerPatch);
      return;
    }

    const adminPatch: Record<string, unknown> = {
      recipientName: safeName,
      recipientPhone: safePhone,
      deliveryNotes: booking.deliveryNotes?.trim()
        ? booking.deliveryNotes.trim().slice(0, 600)
        : deleteField(),
      items: booking.items.slice(0, 50).map((item) =>
        stripUndefined(item as unknown as Record<string, unknown>),
      ),
      subtotal: booking.subtotal,
      ...(hasDiscountOrPromo
        ? {
            subtotalAmount: booking.subtotalAmount ?? booking.subtotal,
            tierDiscountPercent: booking.tierDiscountPercent ?? 0,
            tierDiscountAmount: booking.tierDiscountAmount ?? 0,
            ...(booking.promoCodeUsed
              ? { promoCodeUsed: booking.promoCodeUsed.trim().toUpperCase().slice(0, 40) }
              : {}),
            promoDiscountAmount: booking.promoDiscountAmount ?? 0,
            finalTotalAmount: booking.finalTotalAmount ?? booking.totalAmount,
          }
        : {}),
      handlingFee: booking.handlingFee,
      totalAmount: booking.totalAmount,
      totalMmkSnapshot: booking.totalMmkSnapshot,
      ...(typeof booking.pointsEarned === 'number' && booking.pointsEarned > 0
        ? { pointsEarned: booking.pointsEarned }
        : {}),
      ...(typeof booking.pointsAwarded === 'boolean' && booking.pointsAwarded
        ? { pointsAwarded: booking.pointsAwarded }
        : {}),
      pricingConfirmed: Boolean(booking.pricingConfirmed),
      confirmedWeightKg:
        typeof booking.confirmedWeightKg === 'number' &&
        Number.isFinite(booking.confirmedWeightKg) &&
        booking.confirmedWeightKg >= 0
          ? booking.confirmedWeightKg
          : deleteField(),
      confirmedAt: booking.confirmedAt ? booking.confirmedAt.slice(0, 40) : deleteField(),
      confirmedBy: booking.confirmedBy ? booking.confirmedBy.slice(0, 120) : deleteField(),
      status: booking.status,
      ...(booking.intakeStage ? { intakeStage: booking.intakeStage } : {}),
      timeline: clampRecentTimeline(booking.timeline, 50).map((ev) =>
        stripUndefined(ev as unknown as Record<string, unknown>),
      ),
      updatedAt: serverTimestamp(),
    };
    await updateDoc(ref, adminPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deliverBookingWithPointsTransaction(params: {
  booking: PackageBooking;
  status: PackageStatus;
  location: string;
  note: string;
  pricingConfirmation?: StatusPricingConfirmation;
  loyaltyConfig?: LoyaltyConfig;
  actorName: string;
}): Promise<{ awardedPoints: number }> {
  const id = sanitizeId(params.booking.id);
  const path = `bookings/${id}`;
  const updatedLocal = updateBookingStatusWithTimeline(
    params.booking,
    params.status,
    params.location,
    params.note,
    new Date().toISOString(),
    params.pricingConfirmation,
  );

  if (params.status !== 'delivered') {
    await updateBookingDoc(updatedLocal, true);
    return { awardedPoints: 0 };
  }

  let awardedPoints = 0;
  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', id);
      const isEligibleCustomer =
        Boolean(params.booking.userId) &&
        !params.booking.isWalkInCustomer &&
        !params.booking.userId.startsWith('walkin') &&
        !params.booking.userId.startsWith('walk-in');
      const userRef = isEligibleCustomer
        ? doc(db, 'users', sanitizeId(params.booking.userId))
        : null;
      const settingsRef = doc(db, 'settings', 'global');

      // ALL reads first
      const bookingSnap = await tx.get(bookingRef);
      if (!bookingSnap.exists()) {
        throw new Error('Booking not found.');
      }
      const userSnap = userRef ? await tx.get(userRef) : null;
      const settingsSnap = await tx.get(settingsRef);

      const liveData = bookingSnap.data() as Record<string, unknown>;
      const livePointsAwarded = liveData.pointsAwarded === true;
      const liveConfig = settingsSnap.exists() && settingsSnap.data()?.loyaltyConfig
        ? normalizeLoyaltyConfig(settingsSnap.data().loyaltyConfig as Partial<LoyaltyConfig>)
        : normalizeLoyaltyConfig(params.loyaltyConfig);

      awardedPoints =
        !livePointsAwarded && userSnap?.exists()
          ? calculateNextBookingPointsAward(
              {
                userId: params.booking.userId,
                pointsAwarded: livePointsAwarded,
                isWalkInCustomer: params.booking.isWalkInCustomer,
              },
              liveConfig,
            )
          : 0;

      const hasDiscountOrPromo = Boolean(
        (updatedLocal.tierDiscountPercent ?? 0) > 0 ||
          (updatedLocal.tierDiscountAmount ?? 0) > 0 ||
          updatedLocal.promoCodeUsed ||
          (updatedLocal.promoDiscountAmount ?? 0) > 0 ||
          typeof liveData.subtotalAmount === 'number',
      );

      const bookingPatch: Record<string, unknown> = {
        recipientName: updatedLocal.recipientName.trim().slice(0, 120) || 'Customer',
        recipientPhone: normalizePhoneForFirestoreRule(updatedLocal.recipientPhone),
        items: updatedLocal.items.slice(0, 50).map((item) =>
          stripUndefined(item as unknown as Record<string, unknown>),
        ),
        subtotal: updatedLocal.subtotal,
        ...(hasDiscountOrPromo
          ? {
              subtotalAmount: updatedLocal.subtotalAmount ?? updatedLocal.subtotal,
              tierDiscountPercent: updatedLocal.tierDiscountPercent ?? 0,
              tierDiscountAmount: updatedLocal.tierDiscountAmount ?? 0,
              ...(updatedLocal.promoCodeUsed
                ? { promoCodeUsed: updatedLocal.promoCodeUsed.trim().toUpperCase().slice(0, 40) }
                : {}),
              promoDiscountAmount: updatedLocal.promoDiscountAmount ?? 0,
              finalTotalAmount: updatedLocal.finalTotalAmount ?? updatedLocal.totalAmount,
            }
          : {}),
        handlingFee: updatedLocal.handlingFee,
        totalAmount: updatedLocal.totalAmount,
        totalMmkSnapshot: updatedLocal.totalMmkSnapshot,
        pricingConfirmed: Boolean(updatedLocal.pricingConfirmed),
        confirmedWeightKg:
          typeof updatedLocal.confirmedWeightKg === 'number' &&
          Number.isFinite(updatedLocal.confirmedWeightKg) &&
          updatedLocal.confirmedWeightKg >= 0
            ? updatedLocal.confirmedWeightKg
            : deleteField(),
        confirmedAt: updatedLocal.confirmedAt ? updatedLocal.confirmedAt.slice(0, 40) : deleteField(),
        confirmedBy: updatedLocal.confirmedBy ? updatedLocal.confirmedBy.slice(0, 120) : deleteField(),
        status: updatedLocal.status,
        ...(updatedLocal.intakeStage ? { intakeStage: updatedLocal.intakeStage } : {}),
        timeline: clampRecentTimeline(updatedLocal.timeline, 50).map((ev) =>
          stripUndefined(ev as unknown as Record<string, unknown>),
        ),
        updatedAt: serverTimestamp(),
      };

      if (awardedPoints > 0 && userRef && userSnap?.exists()) {
        const currentPts = Math.max(0, Math.floor(Number(userSnap.data().points) || 0));
        bookingPatch.pointsAwarded = true;
        bookingPatch.pointsEarned = awardedPoints;

        tx.update(userRef, {
          points: currentPts + awardedPoints,
          updatedAt: serverTimestamp(),
        });

        const txId = sanitizeId(
          `ptx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        );
        tx.set(
          doc(db, 'pointTransactions', txId),
          stripUndefined({
            id: txId,
            userId: sanitizeId(params.booking.userId),
            bookingId: id,
            trackingCode: params.booking.trackingCode.trim().toUpperCase().slice(0, 40),
            points: awardedPoints,
            reason: `Shipment delivered (${params.booking.trackingCode}) · Confirmed by ${params.actorName}`.slice(0, 300),
            type: 'earned',
            createdAt: serverTimestamp(),
          }),
        );
      }

      tx.update(bookingRef, bookingPatch);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return { awardedPoints };
}

export async function deleteBookingDoc(bookingId: string): Promise<void> {
  const id = sanitizeId(bookingId);
  const path = `bookings/${id}`;
  try {
    await deleteDoc(doc(db, 'bookings', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function commitBulkDispatchDocs(
  updatedTrip: ShipmentTrip,
  updatedBookings: PackageBooking[],
): Promise<void> {
  const batch = writeBatch(db);
  const tripId = sanitizeId(updatedTrip.id);
  const tripPatch: Record<string, unknown> = {
    status: updatedTrip.status,
    updatedAt: serverTimestamp(),
  };
  if (updatedTrip.departedAt) {
    tripPatch.departedAt = updatedTrip.departedAt.slice(0, 40);
  }
  batch.update(doc(db, 'trips', tripId), tripPatch);

  for (const b of updatedBookings) {
    const bId = sanitizeId(b.id);
    batch.update(doc(db, 'bookings', bId), {
      status: b.status,
      timeline: clampRecentTimeline(b.timeline, 50).map((ev) =>
        stripUndefined(ev as unknown as Record<string, unknown>),
      ),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `trips/${tripId}`);
  }
}

export async function seedDefaultCatalogDocs(): Promise<{
  facilitiesCount: number;
  tripsCount: number;
}> {
  const seed = createSeedState();
  const batch = writeBatch(db);

  for (const fac of seed.facilities) {
    const id = sanitizeId(fac.id);
    batch.set(
      doc(db, 'facilities', id),
      stripUndefined({
        id,
        code: fac.code.trim().slice(0, 20),
        region: fac.region,
        name: fac.name.trim().slice(0, 120),
        city: fac.city.trim().slice(0, 80),
        country: fac.country.trim().slice(0, 80),
        currency: fac.currency,
        mmkFxRate: fac.mmkFxRate,
        facilityAddress: fac.facilityAddress.trim().slice(0, 400),
        pickupAddress: (fac.pickupAddress || '').trim().slice(0, 400),
        phone: (fac.phone || '').trim().slice(0, 60),
        viber: (fac.viber || '').trim().slice(0, 60),
        whatsapp: (fac.whatsapp || '').trim().slice(0, 60),
        operatingHours: (fac.operatingHours || '').trim().slice(0, 120),
        addressFormatTips: (fac.addressFormatTips || '').trim().slice(0, 1200),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  }

  // Keep seeded trips compact (up to 10 most recent upcoming/active)
  const initialTrips = seed.trips.slice(0, 10);
  for (const trip of initialTrips) {
    const id = sanitizeId(trip.id);
    batch.set(
      doc(db, 'trips', id),
      stripUndefined({
        id,
        tripCode: trip.tripCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32),
        facilityId: sanitizeId(trip.facilityId),
        originCity: trip.originCity.trim().slice(0, 80),
        destinationCity: trip.destinationCity.trim().slice(0, 80),
        departureDate: trip.departureDate.slice(0, 40),
        cutoffDate: trip.cutoffDate.slice(0, 40),
        estimatedDurationDays: trip.estimatedDurationDays.trim().slice(0, 40),
        status: trip.status,
        departedAt: trip.departedAt ? trip.departedAt.slice(0, 40) : undefined,
        rateCard: trip.rateCard.slice(0, 30),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  }

  batch.set(
    doc(db, 'settings', 'global'),
    {
      customFxToMmk: seed.settings.customFxToMmk,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'facilities');
  }

  return { facilitiesCount: seed.facilities.length, tripsCount: initialTrips.length };
}

const VALID_REGION_SET = new Set<RegionCode>(['US', 'EU', 'JP', 'KR', 'SG', 'CN', 'TH', 'MM']);
const VALID_TRIP_STATUS_SET = new Set<ShipmentTrip['status']>(['scheduled', 'boarding', 'departed', 'arrived']);
const VALID_PACKAGE_STATUS_SET = new Set<PackageStatus>([
  'booked',
  'received',
  'in_transit',
  'ready_for_pickup',
  'delivered',
  'cancelled',
]);
const VALID_BOOKING_SOURCE_SET = new Set<BookingSource>(['app', 'walk_in', 'phone', 'social_media']);
const VALID_INVOICE_STATUS_SET = new Set<InvoiceStatus>(['unpaid', 'partial', 'paid', 'refunded', 'void']);
const VALID_POS_STAGE_SET = new Set<PosIntakeStage>([
  'booked',
  'received_warehouse',
  'weighed_invoiced',
  'paid',
  'in_transit',
  'arrived',
  'ready_for_pickup',
  'delivered',
  'cancelled',
]);
const VALID_EXPENSE_CATEGORY_SET = new Set<ExpenseCategory>([
  'air_sea_linehaul',
  'customs',
  'packaging',
  'fuel',
  'staff',
  'rent',
  'misc',
]);
const VALID_CURRENCY_SET = new Set<CurrencyCode>(['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB', 'MMK']);
const FX_KEYS_IMPORT: Exclude<CurrencyCode, 'MMK'>[] = ['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB'];

async function commitBatchedOps(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
  resourceLabel: string,
): Promise<void> {
  const CHUNK_SIZE = 200;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const apply of chunk) apply(batch);
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, resourceLabel);
    }
  }
}

export async function importBackupToFirestore(payload: DropSwiftBackupPayload): Promise<{
  facilitiesCount: number;
  tripsCount: number;
  bookingsCount: number;
  expensesCount: number;
  fxUpdated: boolean;
}> {
  const actorUid = sanitizeId(auth.currentUser?.uid || '');
  if (!actorUid) {
    throw new Error('Admin authentication required.');
  }
  const actorName = (auth.currentUser?.displayName || auth.currentUser?.email || 'Admin Staff')
    .trim()
    .slice(0, 120);

  // 1. Settings/global + Facilities (root documents required before trips/bookings)
  const fxRates: Record<Exclude<CurrencyCode, 'MMK'>, number> = { ...DEFAULT_FX_TO_MMK };
  let fxUpdated = false;
  if (payload.data.settings?.customFxToMmk) {
    for (const key of FX_KEYS_IMPORT) {
      const val = Number(payload.data.settings.customFxToMmk[key]);
      if (Number.isFinite(val) && val > 0) {
        fxRates[key] = val;
        fxUpdated = true;
      }
    }
  }

  const rootOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  if (fxUpdated) {
    rootOps.push((batch) =>
      batch.set(
        doc(db, 'settings', 'global'),
        {
          customFxToMmk: fxRates,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      ),
    );
  }

  const importedFacilityIds = new Set<string>();
  let facilitiesCount = 0;
  for (const fac of payload.data.facilities) {
    const id = sanitizeId(fac.id);
    if (!id) continue;
    const region: RegionCode = VALID_REGION_SET.has(fac.region) ? fac.region : 'TH';
    const regionCurrency = getCurrencyForRegion(region);
    const safeFx =
      regionCurrency === 'MMK'
        ? 1
        : Number(fac.mmkFxRate) > 0 && Number(fac.mmkFxRate) <= 1000000
          ? Number(fac.mmkFxRate)
          : fxRates[regionCurrency] || DEFAULT_FX_TO_MMK[regionCurrency];
    const ref = doc(db, 'facilities', id);
    const snap = await getDoc(ref);
    const createdAt =
      snap.exists() && snap.data().createdAt instanceof Timestamp
        ? (snap.data().createdAt as Timestamp)
        : serverTimestamp();
    const docPayload = stripUndefined({
      id,
      code: (fac.code || id).trim().slice(0, 20) || id.slice(0, 20),
      region,
      name: (fac.name || 'Facility').trim().slice(0, 120),
      city: (fac.city || 'Origin').trim().slice(0, 80),
      country: (fac.country || 'Origin').trim().slice(0, 80),
      currency: regionCurrency,
      mmkFxRate: safeFx,
      facilityAddress:
        (fac.facilityAddress || '').trim().length >= 4
          ? fac.facilityAddress.trim().slice(0, 400)
          : `${(fac.city || 'Hub').trim()} Warehouse Address`,
      pickupAddress: (fac.pickupAddress || '').trim().slice(0, 400),
      phone: (fac.phone || '').trim().slice(0, 60),
      viber: (fac.viber || '').trim().slice(0, 60),
      whatsapp: (fac.whatsapp || '').trim().slice(0, 60),
      operatingHours: (fac.operatingHours || '').trim().slice(0, 120),
      addressFormatTips: (fac.addressFormatTips || '').trim().slice(0, 1200),
      createdAt,
      updatedAt: serverTimestamp(),
    });
    importedFacilityIds.add(id);
    facilitiesCount += 1;
    rootOps.push((batch) => batch.set(ref, docPayload));
  }
  await commitBatchedOps(rootOps, 'facilities');

  // 2. Shipment Trips (rules require facility doc to exist)
  const tripOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const importedTripIds = new Set<string>();
  const facilityExistsCache = new Map<string, boolean>();
  const ensureFacilityExists = async (facilityId: string): Promise<boolean> => {
    if (importedFacilityIds.has(facilityId)) return true;
    const cached = facilityExistsCache.get(facilityId);
    if (cached !== undefined) return cached;
    const snap = await getDoc(doc(db, 'facilities', facilityId));
    facilityExistsCache.set(facilityId, snap.exists());
    return snap.exists();
  };

  let tripsCount = 0;
  for (const trip of payload.data.trips) {
    const id = sanitizeId(trip.id);
    const facilityId = sanitizeId(trip.facilityId);
    if (!id || !facilityId) continue;
    if (!(await ensureFacilityExists(facilityId))) continue;

    const ref = doc(db, 'trips', id);
    const snap = await getDoc(ref);
    const createdAt =
      snap.exists() && snap.data().createdAt instanceof Timestamp
        ? (snap.data().createdAt as Timestamp)
        : serverTimestamp();
    const cleanedTripCode = (trip.tripCode || id)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 32);
    if (cleanedTripCode.length < 4) continue;

    const docPayload = stripUndefined({
      id,
      tripCode: cleanedTripCode,
      facilityId,
      originCity: (trip.originCity || 'Origin').trim().slice(0, 80),
      destinationCity: (trip.destinationCity || 'Yangon').trim().slice(0, 80),
      departureDate: (trip.departureDate || '').slice(0, 40),
      cutoffDate: ((trip.cutoffDate && trip.cutoffDate.length >= 10 ? trip.cutoffDate : trip.departureDate) || '').slice(0, 40),
      estimatedDurationDays: (trip.estimatedDurationDays || '3-5 days').trim().slice(0, 40),
      status: VALID_TRIP_STATUS_SET.has(trip.status) ? trip.status : 'scheduled',
      departedAt: trip.departedAt ? String(trip.departedAt).slice(0, 40) : undefined,
      rateCard: Array.isArray(trip.rateCard)
        ? trip.rateCard.slice(0, 30).map((item) =>
            stripUndefined(item as unknown as Record<string, unknown>),
          )
        : [],
      createdAt,
      updatedAt: serverTimestamp(),
    });
    importedTripIds.add(id);
    tripsCount += 1;
    tripOps.push((batch) => batch.set(ref, docPayload));
  }
  await commitBatchedOps(tripOps, 'trips');

  // 3. Bookings (rules require trip + facility docs to exist; preserve userId & createdAt on existing docs)
  const bookingOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const tripExistsCache = new Map<string, boolean>();
  const ensureTripExists = async (tripId: string): Promise<boolean> => {
    if (importedTripIds.has(tripId)) return true;
    const cached = tripExistsCache.get(tripId);
    if (cached !== undefined) return cached;
    const snap = await getDoc(doc(db, 'trips', tripId));
    tripExistsCache.set(tripId, snap.exists());
    return snap.exists();
  };

  let bookingsCount = 0;
  for (const b of payload.data.bookings) {
    const id = sanitizeId(b.id);
    const tripId = sanitizeId(b.tripId);
    const facilityId = sanitizeId(b.facilityId);
    if (!id || !tripId || !facilityId) continue;
    if (!(await ensureFacilityExists(facilityId)) || !(await ensureTripExists(tripId))) continue;

    const cleanedTracking = (b.trackingCode || id)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '')
      .slice(0, 40);
    if (cleanedTracking.length < 4) continue;
    if (!Array.isArray(b.items) || b.items.length === 0) continue;

    const ref = doc(db, 'bookings', id);
    const snap = await getDoc(ref);
    const exists = snap.exists();
    const existingData = exists ? snap.data() : null;

    const createdAt =
      exists && existingData?.createdAt instanceof Timestamp
        ? (existingData.createdAt as Timestamp)
        : serverTimestamp();
    const preservedUserId =
      exists && typeof existingData?.userId === 'string' && sanitizeId(existingData.userId)
        ? sanitizeId(existingData.userId)
        : sanitizeId(b.userId) || actorUid;

    const currency: CurrencyCode = VALID_CURRENCY_SET.has(b.currency) ? b.currency : 'USD';
    const fxSnapshot = Number(b.mmkFxRateSnapshot) > 0 ? Number(b.mmkFxRateSnapshot) : 1;
    const phoneTrimmed = (b.recipientPhone || '').trim().slice(0, 40);
    const safePhone = phoneTrimmed.length >= 3 ? phoneTrimmed : 'N/A';
    const safeStatus: PackageStatus = VALID_PACKAGE_STATUS_SET.has(b.status) ? b.status : 'booked';
    const safeTimeline =
      Array.isArray(b.timeline) && b.timeline.length > 0
        ? b.timeline.slice(0, 50).map((ev) => stripUndefined(ev as unknown as Record<string, unknown>))
        : [
            {
              status: safeStatus,
              timestamp: b.createdAt || new Date().toISOString(),
              location: 'Origin Hub',
              note: 'Restored from backup',
            },
          ];

    const docPayload = stripUndefined({
      id,
      trackingCode: cleanedTracking,
      tripId,
      facilityId,
      userId: preservedUserId,
      recipientName: (b.recipientName || 'Customer').trim().slice(0, 120) || 'Customer',
      recipientPhone: safePhone,
      deliveryNotes: b.deliveryNotes?.trim() ? b.deliveryNotes.trim().slice(0, 600) : undefined,
      currency,
      mmkFxRateSnapshot: fxSnapshot,
      items: b.items.slice(0, 50).map((it) => stripUndefined(it as unknown as Record<string, unknown>)),
      subtotal: Math.max(0, Number(b.subtotal) || 0),
      handlingFee: Math.max(0, Number(b.handlingFee) || 0),
      totalAmount: Math.max(0, Number(b.totalAmount) || 0),
      totalMmkSnapshot: Math.max(0, Number(b.totalMmkSnapshot) || 0),
      pricingConfirmed: Boolean(b.pricingConfirmed),
      confirmedWeightKg:
        typeof b.confirmedWeightKg === 'number' && b.confirmedWeightKg >= 0
          ? b.confirmedWeightKg
          : undefined,
      confirmedAt: b.confirmedAt ? String(b.confirmedAt).slice(0, 40) : undefined,
      confirmedBy: b.confirmedBy ? String(b.confirmedBy).slice(0, 120) : undefined,
      status: safeStatus,
      timeline: safeTimeline,
      bookingSource:
        b.bookingSource && VALID_BOOKING_SOURCE_SET.has(b.bookingSource) ? b.bookingSource : undefined,
      createdByAdminId: exists
        ? typeof existingData?.createdByAdminId === 'string' && existingData.createdByAdminId
          ? existingData.createdByAdminId
          : b.createdByAdminId
            ? sanitizeId(b.createdByAdminId)
            : undefined
        : actorUid,
      isWalkInCustomer: typeof b.isWalkInCustomer === 'boolean' ? b.isWalkInCustomer : undefined,
      customerEmail: b.customerEmail?.trim() ? b.customerEmail.trim().slice(0, 160) : undefined,
      customerAddress: b.customerAddress?.trim() ? b.customerAddress.trim().slice(0, 400) : undefined,
      declaredValue:
        typeof b.declaredValue === 'number' && b.declaredValue >= 0 ? b.declaredValue : undefined,
      dimensionsCm:
        b.dimensionsCm && typeof b.dimensionsCm === 'object'
          ? stripUndefined(b.dimensionsCm as unknown as Record<string, unknown>)
          : undefined,
      volumetricWeightKg:
        typeof b.volumetricWeightKg === 'number' && b.volumetricWeightKg >= 0
          ? b.volumetricWeightKg
          : undefined,
      addOns: Array.isArray(b.addOns)
        ? b.addOns.slice(0, 20).map((a) => stripUndefined(a as unknown as Record<string, unknown>))
        : undefined,
      adminNotes: b.adminNotes?.trim() ? b.adminNotes.trim().slice(0, 800) : undefined,
      invoiceId: b.invoiceId ? sanitizeId(b.invoiceId) : undefined,
      paymentStatus:
        b.paymentStatus && VALID_INVOICE_STATUS_SET.has(b.paymentStatus) ? b.paymentStatus : undefined,
      intakeStage:
        b.intakeStage && VALID_POS_STAGE_SET.has(b.intakeStage) ? b.intakeStage : undefined,
      createdAt,
      updatedAt: serverTimestamp(),
    });

    bookingsCount += 1;
    bookingOps.push((batch) => batch.set(ref, docPayload));
  }
  await commitBatchedOps(bookingOps, 'bookings');

  // 4. Operational Expenses (preserve createdAt + createdByAdminId on existing docs)
  const expenseOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  let expensesCount = 0;
  for (const exp of payload.data.expenses) {
    const id = sanitizeId(exp.id);
    if (!id) continue;
    const amount = Number(exp.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const currency: CurrencyCode = VALID_CURRENCY_SET.has(exp.currency) ? exp.currency : 'USD';
    const fx =
      currency === 'MMK'
        ? 1
        : Number(exp.mmkFxRateSnapshot) > 0
          ? Number(exp.mmkFxRateSnapshot)
          : fxRates[currency] || DEFAULT_FX_TO_MMK[currency];

    const ref = doc(db, 'expenses', id);
    const snap = await getDoc(ref);
    const exists = snap.exists();
    const existingData = exists ? snap.data() : null;
    const createdAt =
      exists && existingData?.createdAt instanceof Timestamp
        ? (existingData.createdAt as Timestamp)
        : serverTimestamp();
    const createdByAdminId =
      exists && typeof existingData?.createdByAdminId === 'string' && existingData.createdByAdminId
        ? existingData.createdByAdminId
        : actorUid;

    const docPayload = stripUndefined({
      id,
      category: VALID_EXPENSE_CATEGORY_SET.has(exp.category) ? exp.category : 'misc',
      description: (exp.description || 'Expense').trim().slice(0, 300),
      amount,
      currency,
      mmkFxRateSnapshot: fx,
      amountMmkSnapshot:
        Number(exp.amountMmkSnapshot) >= 0 ? Number(exp.amountMmkSnapshot) : convertToMmk(amount, currency, fx),
      tripId: exp.tripId ? sanitizeId(exp.tripId) : undefined,
      tripCode: exp.tripCode ? String(exp.tripCode).slice(0, 40) : undefined,
      shiftId: exp.shiftId ? sanitizeId(exp.shiftId) : undefined,
      vendor: exp.vendor ? String(exp.vendor).trim().slice(0, 120) : undefined,
      referenceNumber: exp.referenceNumber ? String(exp.referenceNumber).trim().slice(0, 120) : undefined,
      incurredAt:
        typeof exp.incurredAt === 'string' && exp.incurredAt.length >= 8
          ? exp.incurredAt.slice(0, 40)
          : new Date().toISOString().slice(0, 10),
      createdByAdminId,
      createdByAdminName: (exp.createdByAdminName || actorName).trim().slice(0, 120) || actorName,
      createdAt,
      updatedAt: serverTimestamp(),
    });

    expensesCount += 1;
    expenseOps.push((batch) => batch.set(ref, docPayload));
  }
  await commitBatchedOps(expenseOps, 'expenses');

  return {
    facilitiesCount,
    tripsCount,
    bookingsCount,
    expensesCount,
    fxUpdated,
  };
}

export async function clearDemoDataFromFirestore(targets: DemoDataBreakdown): Promise<{
  deletedBookings: number;
  deletedExpenses: number;
  deletedTrips: number;
  deletedFacilities: number;
}> {
  const deleteIdsFromCollection = async (colName: string, ids: string[]): Promise<number> => {
    const cleanIds = ids.map((id) => sanitizeId(id)).filter(Boolean);
    if (cleanIds.length === 0) return 0;
    const ops = cleanIds.map((id) => (batch: ReturnType<typeof writeBatch>) => {
      batch.delete(doc(db, colName, id));
    });
    await commitBatchedOps(ops, colName);
    return cleanIds.length;
  };

  // Strict dependency delete order: bookings -> expenses -> trips -> facilities
  const deletedBookings = await deleteIdsFromCollection('bookings', targets.demoBookingIds);
  const deletedExpenses = await deleteIdsFromCollection('expenses', targets.demoExpenseIds);
  const deletedTrips = await deleteIdsFromCollection('trips', targets.demoTripIds);
  const deletedFacilities = await deleteIdsFromCollection('facilities', targets.demoFacilityIds);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem('dropswift_cargo_state_v1');
    } catch {
      // ignore localStorage restrictions
    }
  }

  return {
    deletedBookings,
    deletedExpenses,
    deletedTrips,
    deletedFacilities,
  };
}
