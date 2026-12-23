import type {
  Facility,
  PackageBooking,
  PackageItem,
  PackageStatus,
  RateCardItem,
  ShipmentTrip,
} from '../types/domain';
import { convertToMmk } from './currency';

export const STATUS_SEQUENCE: PackageStatus[] = [
  'booked',
  'received',
  'in_transit',
  'ready_for_pickup',
  'delivered',
];

export const STATUS_LABELS: Record<PackageStatus, string> = {
  booked: 'Booked',
  received: 'Received at Hub',
  in_transit: 'In Transit',
  ready_for_pickup: 'Ready for Pickup',
  delivered: 'Delivered',
};

export const TRIP_STATUS_LABELS: Record<ShipmentTrip['status'], string> = {
  scheduled: 'Open for Booking',
  boarding: 'Closing Soon',
  departed: 'Departed',
  arrived: 'Arrived',
};

export function getHubIata(
  facility?: Pick<Facility, 'code' | 'id' | 'region'> | null,
  tripCode?: string,
): string {
  if (facility?.code) {
    const letters = facility.code.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
    if (letters.length === 3) return letters;
  }
  if (tripCode) {
    const letters = tripCode.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
    if (letters.length === 3) return letters;
  }
  if (facility?.region) return facility.region.slice(0, 3).toUpperCase();
  return 'HUB';
}

export function computeDefaultCutoffDate(departureDateIso: string): string {
  const d = new Date(departureDateIso);
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return fallback.toISOString();
  }
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString();
}

export function generateUniqueTripCode(
  facilityOrIata: Pick<Facility, 'code' | 'id' | 'region'> | string | undefined,
  departureDateIso: string,
  existingTrips: Pick<ShipmentTrip, 'id' | 'tripCode'>[],
  excludeTripId?: string,
): string {
  const iata =
    typeof facilityOrIata === 'string'
      ? facilityOrIata.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'HUB'
      : getHubIata(facilityOrIata);

  const d = new Date(departureDateIso);
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const yy = String(validDate.getUTCFullYear()).slice(-2);
  const mm = String(validDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(validDate.getUTCDate()).padStart(2, '0');
  const datePart = `${yy}${mm}${dd}`;
  const prefix = `${iata}-${datePart}-`;

  const used = new Set(
    existingTrips
      .filter((t) => !excludeTripId || t.id !== excludeTripId)
      .map((t) => t.tripCode.trim().toUpperCase()),
  );

  let seq = 1;
  let candidate = `${prefix}${String(seq).padStart(2, '0')}`;
  while (used.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `${prefix}${String(seq).padStart(2, '0')}`;
  }
  return candidate;
}

export function isTripCodeUnique(
  tripCode: string,
  existingTrips: Pick<ShipmentTrip, 'id' | 'tripCode'>[],
  excludeTripId?: string,
): boolean {
  const normalized = tripCode.trim().toUpperCase();
  if (!normalized) return false;
  return !existingTrips.some(
    (t) => t.id !== excludeTripId && t.tripCode.trim().toUpperCase() === normalized,
  );
}

export function isPricingConfirmed(
  booking: Pick<PackageBooking, 'status' | 'pricingConfirmed'>,
): boolean {
  if (typeof booking.pricingConfirmed === 'boolean') {
    return booking.pricingConfirmed;
  }
  return booking.status !== 'booked';
}

export function calculateTotalWeightKg(items: Pick<PackageItem, 'unit' | 'quantity'>[]): number {
  const total = items.reduce(
    (sum, item) => (item.unit === 'kg' ? sum + (Number(item.quantity) || 0) : sum),
    0,
  );
  return Number(total.toFixed(2));
}

export function sortTripsByNearestDeparture(trips: ShipmentTrip[]): ShipmentTrip[] {
  return [...trips].sort((a, b) => {
    const timeA = new Date(a.departureDate).getTime();
    const timeB = new Date(b.departureDate).getTime();
    if (timeA !== timeB) return timeA - timeB;
    return a.tripCode.localeCompare(b.tripCode);
  });
}

export function filterActiveUpcomingTrips(
  trips: ShipmentTrip[],
  referenceNow: number = Date.now(),
): ShipmentTrip[] {
  return trips.filter((trip) => {
    if (trip.status === 'departed' || trip.status === 'arrived') return false;
    const departureMs = new Date(trip.departureDate).getTime();
    if (Number.isNaN(departureMs)) return false;
    return departureMs > referenceNow;
  });
}

export function calculatePackageItemLineTotal(
  rateItem: RateCardItem,
  quantity: number,
): number {
  const safeQty = Math.max(0, Number(quantity) || 0);
  if (safeQty === 0) return 0;
  const raw = safeQty * rateItem.rate;
  const withMin = rateItem.minCharge ? Math.max(raw, rateItem.minCharge) : raw;
  return Number(withMin.toFixed(2));
}

export function calculateHandlingFee(
  subtotal: number,
  currency: Facility['currency'],
): number {
  if (subtotal <= 0) return 0;
  const basePercent = subtotal * 0.04;
  const minByCurrency: Record<Facility['currency'], number> = {
    USD: 3,
    EUR: 3,
    JPY: 400,
    KRW: 4000,
    SGD: 4,
    CNY: 20,
    THB: 100,
  };
  const fee = Math.max(basePercent, minByCurrency[currency]);
  const zeroDecimal = currency === 'JPY' || currency === 'KRW' || currency === 'THB';
  return zeroDecimal ? Math.round(fee) : Number(fee.toFixed(2));
}

export function calculateBookingTotals(
  items: PackageItem[],
  currency: Facility['currency'],
  mmkFxRate: number,
): {
  subtotal: number;
  handlingFee: number;
  totalAmount: number;
  totalMmkSnapshot: number;
} {
  const subtotal = Number(items.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2));
  const handlingFee = calculateHandlingFee(subtotal, currency);
  const zeroDecimal = currency === 'JPY' || currency === 'KRW' || currency === 'THB';
  const rawTotal = subtotal + handlingFee;
  const totalAmount = zeroDecimal ? Math.round(rawTotal) : Number(rawTotal.toFixed(2));
  const totalMmkSnapshot = convertToMmk(totalAmount, currency, mmkFxRate);
  return {
    subtotal,
    handlingFee,
    totalAmount,
    totalMmkSnapshot,
  };
}

export interface BulkDispatchResult {
  updatedTrip: ShipmentTrip;
  updatedBookings: PackageBooking[];
  dispatchedCount: number;
}

export function performBulkDispatch(
  trip: ShipmentTrip,
  bookings: PackageBooking[],
  facilityCity: string,
  timestamp: string = new Date().toISOString(),
): BulkDispatchResult {
  const updatedTrip: ShipmentTrip = {
    ...trip,
    status: 'departed',
    departedAt: trip.departedAt ?? timestamp,
  };

  let dispatchedCount = 0;

  const updatedBookings = bookings.map((booking) => {
    if (booking.tripId !== trip.id || booking.status !== 'received') {
      return booking;
    }
    dispatchedCount += 1;
    const nextEvent = {
      status: 'in_transit' as const,
      timestamp,
      location: `${facilityCity} → ${trip.destinationCity}`,
      note: `Bulk dispatched on trip ${trip.tripCode}.`,
    };
    return {
      ...booking,
      status: 'in_transit' as const,
      updatedAt: timestamp,
      timeline: [...booking.timeline, nextEvent],
    };
  });

  return {
    updatedTrip,
    updatedBookings,
    dispatchedCount,
  };
}

export interface StatusPricingConfirmation {
  items?: PackageItem[];
  subtotal?: number;
  handlingFee?: number;
  totalAmount?: number;
  totalMmkSnapshot?: number;
  pricingConfirmed?: boolean;
  confirmedWeightKg?: number;
  confirmedBy?: string;
}

export function updateBookingStatusWithTimeline(
  booking: PackageBooking,
  newStatus: PackageStatus,
  location: string,
  note: string,
  timestamp: string = new Date().toISOString(),
  pricingConfirmation?: StatusPricingConfirmation,
): PackageBooking {
  const nextEvent = {
    status: newStatus,
    timestamp,
    location: location.trim() || 'Operations Desk',
    note: note.trim() || `Status updated to ${STATUS_LABELS[newStatus]}.`,
  };
  const nextConfirmed =
    pricingConfirmation?.pricingConfirmed !== undefined
      ? pricingConfirmation.pricingConfirmed
      : newStatus === 'booked'
        ? false
        : booking.pricingConfirmed;

  return {
    ...booking,
    status: newStatus,
    ...(pricingConfirmation?.items ? { items: pricingConfirmation.items } : {}),
    ...(pricingConfirmation?.subtotal !== undefined ? { subtotal: pricingConfirmation.subtotal } : {}),
    ...(pricingConfirmation?.handlingFee !== undefined ? { handlingFee: pricingConfirmation.handlingFee } : {}),
    ...(pricingConfirmation?.totalAmount !== undefined ? { totalAmount: pricingConfirmation.totalAmount } : {}),
    ...(pricingConfirmation?.totalMmkSnapshot !== undefined
      ? { totalMmkSnapshot: pricingConfirmation.totalMmkSnapshot }
      : {}),
    pricingConfirmed: nextConfirmed,
    ...(pricingConfirmation?.confirmedWeightKg !== undefined
      ? { confirmedWeightKg: pricingConfirmation.confirmedWeightKg }
      : newStatus === 'booked'
        ? { confirmedWeightKg: undefined }
        : {}),
    ...(nextConfirmed && (pricingConfirmation?.pricingConfirmed || !booking.confirmedAt)
      ? { confirmedAt: timestamp }
      : newStatus === 'booked'
        ? { confirmedAt: undefined }
        : {}),
    ...(pricingConfirmation?.confirmedBy
      ? { confirmedBy: pricingConfirmation.confirmedBy }
      : newStatus === 'booked'
        ? { confirmedBy: undefined }
        : {}),
    updatedAt: timestamp,
    timeline: [...booking.timeline, nextEvent],
  };
}

export function generateTrackingCode(
  tripCode: string,
  existingCount: number,
  existingCodes: string[] = [],
): string {
  const prefix = tripCode.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'DS';
  const used = new Set(existingCodes.map((c) => c.toUpperCase()));
  let seqNum = existingCount + 101;
  for (const code of existingCodes) {
    const parts = code.split('-');
    const tail = Number.parseInt(parts[parts.length - 1] || '', 10);
    if (Number.isFinite(tail) && tail >= seqNum) {
      seqNum = tail + 1;
    }
  }
  let candidate = `DS-${prefix}-${String(seqNum).padStart(4, '0')}`;
  while (used.has(candidate.toUpperCase())) {
    seqNum += 1;
    candidate = `DS-${prefix}-${String(seqNum).padStart(4, '0')}`;
  }
  return candidate;
}

export function canUserManageBooking(status: PackageStatus): boolean {
  return status === 'booked';
}

export function validateBookingItems(items: PackageItem[]): {
  ok: boolean;
  error?: string;
} {
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Add at least one item.' };
  }
  for (const item of items) {
    if (!item.itemType.trim()) {
      return { ok: false, error: 'Every item needs a category or name.' };
    }
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      return { ok: false, error: 'Every item quantity must be greater than 0.' };
    }
    if (!Number.isFinite(item.unitRate) || item.unitRate < 0) {
      return { ok: false, error: 'Unit rate cannot be negative.' };
    }
  }
  return { ok: true };
}

export function splitAccountsByRole<
  T extends { role: 'user' | 'admin'; name: string; email: string; phone?: string; city?: string },
>(users: T[], query: string = ''): { admins: T[]; customers: T[] } {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? users.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q) ||
          (u.city || '').toLowerCase().includes(q),
      )
    : users;

  const admins = filtered.filter((u) => u.role === 'admin');
  const customers = filtered.filter((u) => u.role === 'user');
  return { admins, customers };
}

export function canChangeAccountRole<T extends { id: string; role: 'user' | 'admin' }>(
  users: T[],
  actingAdminId: string,
  targetUserId: string,
  nextRole: 'user' | 'admin',
): { ok: boolean; error?: string } {
  const target = users.find((u) => u.id === targetUserId);
  if (!target) return { ok: false, error: 'Account not found.' };
  if (target.role === nextRole) return { ok: true };
  if (target.id === actingAdminId && nextRole === 'user') {
    return { ok: false, error: 'You cannot demote your own active admin session.' };
  }
  if (target.role === 'admin' && nextRole === 'user') {
    const adminCount = users.filter((u) => u.role === 'admin').length;
    if (adminCount <= 1) {
      return { ok: false, error: 'At least one administrator account must remain active.' };
    }
  }
  return { ok: true };
}

export interface PaginationResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function paginateItems<T>(
  items: T[],
  requestedPage: number,
  pageSize: number = 20,
): PaginationResult<T> {
  const safePageSize = Math.max(1, Math.floor(pageSize) || 20);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const safePage = Math.min(Math.max(1, Math.floor(requestedPage) || 1), totalPages);
  const start = (safePage - 1) * safePageSize;
  const slice = items.slice(start, start + safePageSize);
  return {
    items: slice,
    page: safePage,
    pageSize: safePageSize,
    totalItems,
    totalPages,
    startIndex: totalItems === 0 ? 0 : start + 1,
    endIndex: totalItems === 0 ? 0 : start + slice.length,
    hasPrev: safePage > 1,
    hasNext: safePage < totalPages,
  };
}

export interface TripBookingGroup {
  tripId: string;
  trip: ShipmentTrip | null;
  bookings: PackageBooking[];
  totalItemsCount: number;
}

export function groupBookingsByTrip(
  bookings: PackageBooking[],
  orderedTrips: ShipmentTrip[],
): TripBookingGroup[] {
  const byTrip = new Map<string, PackageBooking[]>();
  for (const b of bookings) {
    const list = byTrip.get(b.tripId);
    if (list) {
      list.push(b);
    } else {
      byTrip.set(b.tripId, [b]);
    }
  }

  const groups: TripBookingGroup[] = [];
  const seen = new Set<string>();

  for (const trip of orderedTrips) {
    const list = byTrip.get(trip.id);
    if (!list || list.length === 0) continue;
    seen.add(trip.id);
    groups.push({
      tripId: trip.id,
      trip,
      bookings: list,
      totalItemsCount: list.reduce((sum, b) => sum + b.items.length, 0),
    });
  }

  for (const [tripId, list] of byTrip.entries()) {
    if (seen.has(tripId)) continue;
    groups.push({
      tripId,
      trip: null,
      bookings: list,
      totalItemsCount: list.reduce((sum, b) => sum + b.items.length, 0),
    });
  }

  return groups;
}


export function hashString(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getDeterministicAvatarIndex(seed: string, presetCount: number = 6): number {
  const normalized = (seed || 'guest').trim().toLowerCase();
  return hashString(normalized) % presetCount;
}

export function generateRandomAvatarSeed(salt?: string): string {
  const randomPart =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const prefix = (salt || 'ds').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'ds';
  return `${prefix}-${randomPart}`;
}

export function getDiceBearAvatarUrl(seed: string): string {
  return `https://api.dicebear.com/11.x/lorelei/svg?seed=${encodeURIComponent(seed || 'DropSwift')}`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function getDaysUntil(iso: string, referenceNow: number = Date.now()): string {
  const diffMs = new Date(iso).getTime() - referenceNow;
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (days < 0) return 'Departed';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}
