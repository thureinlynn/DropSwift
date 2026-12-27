import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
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
  OperationType,
} from '../lib/firebase';
import { createSeedState } from './seed';
import type {
  CurrencyCode,
  Facility,
  PackageBooking,
  PackageItem,
  ShipmentTrip,
  UserAccount,
  UserGender,
  UserRole,
} from '../types/domain';
import {
  generateRandomAvatarSeed,
  getDeterministicAvatarIndex,
} from '../utils/cargoLogic';
import { DEFAULT_FX_TO_MMK, getCurrencyForRegion } from '../utils/currency';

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
    createdAt: toIsoString(data.createdAt),
  };
}

export function subscribePublicCatalog(callbacks: {
  onFacilities: (facilities: Facility[]) => void;
  onTrips: (trips: ShipmentTrip[]) => void;
  onGlobalFx: (customFx: Partial<Record<Exclude<CurrencyCode, 'MMK'>, number>>) => void;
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
        const data = snap.data() as { customFxToMmk?: Record<string, unknown> };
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
    await setDoc(doc(db, 'settings', 'global'), {
      customFxToMmk,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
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

export async function createBookingDoc(booking: PackageBooking): Promise<void> {
  const id = sanitizeId(booking.id);
  const path = `bookings/${id}`;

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
    handlingFee: booking.handlingFee,
    totalAmount: booking.totalAmount,
    totalMmkSnapshot: booking.totalMmkSnapshot,
    pricingConfirmed: false,
    status: 'booked',
    timeline: booking.timeline.slice(0, 50),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'bookings', id), payload);
  } catch (error) {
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

  try {
    if (!isAdminAction) {
      // Strictly match owner allowed diff keys in firestore.rules
      const ownerPatch: Record<string, unknown> = {
        recipientName: booking.recipientName.trim().slice(0, 120),
        recipientPhone: booking.recipientPhone.trim().slice(0, 40),
        deliveryNotes: booking.deliveryNotes?.trim()
          ? booking.deliveryNotes.trim().slice(0, 600)
          : deleteField(),
        items: booking.items.slice(0, 50).map((item) =>
          stripUndefined(item as unknown as Record<string, unknown>),
        ),
        subtotal: booking.subtotal,
        handlingFee: booking.handlingFee,
        totalAmount: booking.totalAmount,
        totalMmkSnapshot: booking.totalMmkSnapshot,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(ref, ownerPatch);
      return;
    }

    const adminPatch: Record<string, unknown> = {
      recipientName: booking.recipientName.trim().slice(0, 120),
      recipientPhone: booking.recipientPhone.trim().slice(0, 40),
      deliveryNotes: booking.deliveryNotes?.trim()
        ? booking.deliveryNotes.trim().slice(0, 600)
        : deleteField(),
      items: booking.items.slice(0, 50).map((item) =>
        stripUndefined(item as unknown as Record<string, unknown>),
      ),
      subtotal: booking.subtotal,
      handlingFee: booking.handlingFee,
      totalAmount: booking.totalAmount,
      totalMmkSnapshot: booking.totalMmkSnapshot,
      pricingConfirmed: Boolean(booking.pricingConfirmed),
      confirmedWeightKg:
        typeof booking.confirmedWeightKg === 'number'
          ? booking.confirmedWeightKg
          : deleteField(),
      confirmedAt: booking.confirmedAt ? booking.confirmedAt.slice(0, 40) : deleteField(),
      confirmedBy: booking.confirmedBy ? booking.confirmedBy.slice(0, 120) : deleteField(),
      status: booking.status,
      ...(booking.intakeStage ? { intakeStage: booking.intakeStage } : {}),
      timeline: booking.timeline.slice(0, 50).map((ev) =>
        stripUndefined(ev as unknown as Record<string, unknown>),
      ),
      updatedAt: serverTimestamp(),
    };
    await updateDoc(ref, adminPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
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
      timeline: b.timeline.slice(0, 50).map((ev) =>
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

  batch.set(doc(db, 'settings', 'global'), {
    customFxToMmk: seed.settings.customFxToMmk,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'facilities');
  }

  return { facilitiesCount: seed.facilities.length, tripsCount: initialTrips.length };
}
