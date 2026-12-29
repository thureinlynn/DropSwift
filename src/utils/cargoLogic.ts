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
  cancelled: 'Cancelled',
};

export const TRIP_STATUS_LABELS: Record<ShipmentTrip['status'], string> = {
  scheduled: 'Open for Booking',
  boarding: 'Closing Soon',
  departed: 'Departed',
  arrived: 'Arrived',
};

export const CLOSING_SOON_WINDOW_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isTripClosed(status: ShipmentTrip['status']): boolean {
  return status === 'departed' || status === 'arrived';
}

/**
 * Single source of truth for trip status:
 * - 'departed' and 'arrived' are authoritative persisted lifecycle milestones.
 * - Pre-dispatch trips automatically switch between 'scheduled' (Open for Booking)
 *   and 'boarding' (Closing Soon) when within 7 days of departureDate.
 */
export function resolveEffectiveTripStatus(
  trip: Pick<ShipmentTrip, 'status' | 'departureDate'>,
  referenceNow: number = Date.now(),
): ShipmentTrip['status'] {
  if (trip.status === 'departed' || trip.status === 'arrived') {
    return trip.status;
  }
  const departureMs = new Date(trip.departureDate).getTime();
  if (Number.isNaN(departureMs)) {
    return 'scheduled';
  }
  const msUntilDeparture = departureMs - referenceNow;
  if (msUntilDeparture <= CLOSING_SOON_WINDOW_DAYS * MS_PER_DAY) {
    return 'boarding';
  }
  return 'scheduled';
}

export function applyAutoTripStatus(
  trip: ShipmentTrip,
  referenceNow: number = Date.now(),
): ShipmentTrip {
  const effectiveStatus = resolveEffectiveTripStatus(trip, referenceNow);
  if (effectiveStatus === trip.status) return trip;
  return { ...trip, status: effectiveStatus };
}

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
  _subtotal: number,
  _currency: Facility['currency'],
): number {
  return 0;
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
  const rawSubtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const zeroDecimal =
    currency === 'JPY' || currency === 'KRW' || currency === 'THB' || currency === 'MMK';
  const subtotal = zeroDecimal ? Math.round(rawSubtotal) : Number(rawSubtotal.toFixed(2));
  const handlingFee = 0;
  const totalAmount = subtotal;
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
  remainingBookedCount: number;
}

export function performBulkDispatch(
  trip: ShipmentTrip,
  bookings: PackageBooking[],
  facilityCity: string,
  timestamp: string = new Date().toISOString(),
): BulkDispatchResult {
  // Prevent regressing an already-arrived trip back to departed.
  if (trip.status === 'arrived') {
    return {
      updatedTrip: trip,
      updatedBookings: bookings,
      dispatchedCount: 0,
      remainingBookedCount: bookings.filter(
        (b) => b.tripId === trip.id && b.status === 'booked',
      ).length,
    };
  }

  const updatedTrip: ShipmentTrip = {
    ...trip,
    status: 'departed',
    departedAt: trip.departedAt ?? timestamp,
  };

  let dispatchedCount = 0;
  let remainingBookedCount = 0;

  const updatedBookings = bookings.map((booking) => {
    if (booking.tripId !== trip.id) {
      return booking;
    }
    if (booking.status === 'booked') {
      remainingBookedCount += 1;
      return booking;
    }
    if (booking.status !== 'received') {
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
    remainingBookedCount,
  };
}

export type TripLifecycleAction = 'dispatch' | 'arrive' | 'completed';

export function getTripLifecycleAction(
  status: ShipmentTrip['status'],
): TripLifecycleAction {
  if (status === 'arrived') return 'completed';
  if (status === 'departed') return 'arrive';
  return 'dispatch';
}

export interface BulkArriveResult {
  updatedTrip: ShipmentTrip;
  updatedBookings: PackageBooking[];
  arrivedCount: number;
  unmovedCount: number;
}

export function performBulkArrive(
  trip: ShipmentTrip,
  bookings: PackageBooking[],
  timestamp: string = new Date().toISOString(),
): BulkArriveResult {
  // Note: Do not attach an arrivedAt field — Firestore rules validate trip keys with hasOnly.
  const updatedTrip: ShipmentTrip = {
    ...trip,
    status: 'arrived',
  };

  let arrivedCount = 0;
  let unmovedCount = 0;
  const destinationLocation = trip.destinationCity?.trim() || 'Destination Hub';

  const updatedBookings = bookings.map((booking) => {
    if (booking.tripId !== trip.id) {
      return booking;
    }
    if (booking.status === 'booked' || booking.status === 'received') {
      unmovedCount += 1;
      return booking;
    }
    if (booking.status !== 'in_transit') {
      return booking;
    }
    arrivedCount += 1;
    const nextEvent = {
      status: 'ready_for_pickup' as const,
      timestamp,
      location: destinationLocation,
      note: `Shipment arrived on trip ${trip.tripCode}. Ready for pickup.`,
    };
    return {
      ...booking,
      status: 'ready_for_pickup' as const,
      updatedAt: timestamp,
      timeline: [...booking.timeline, nextEvent],
    };
  });

  return {
    updatedTrip,
    updatedBookings,
    arrivedCount,
    unmovedCount,
  };
}

export interface StatusPricingConfirmation {
  items?: PackageItem[];
  subtotal?: number;
  subtotalAmount?: number;
  handlingFee?: number;
  tierDiscountPercent?: number;
  tierDiscountAmount?: number;
  promoDiscountAmount?: number;
  finalTotalAmount?: number;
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
    ...(pricingConfirmation?.subtotalAmount !== undefined
      ? { subtotalAmount: pricingConfirmation.subtotalAmount }
      : pricingConfirmation?.subtotal !== undefined
        ? { subtotalAmount: pricingConfirmation.subtotal }
        : {}),
    ...(pricingConfirmation?.handlingFee !== undefined ? { handlingFee: pricingConfirmation.handlingFee } : {}),
    ...(pricingConfirmation?.tierDiscountPercent !== undefined
      ? { tierDiscountPercent: pricingConfirmation.tierDiscountPercent }
      : {}),
    ...(pricingConfirmation?.tierDiscountAmount !== undefined
      ? { tierDiscountAmount: pricingConfirmation.tierDiscountAmount }
      : {}),
    ...(pricingConfirmation?.promoDiscountAmount !== undefined
      ? { promoDiscountAmount: pricingConfirmation.promoDiscountAmount }
      : {}),
    ...(pricingConfirmation?.finalTotalAmount !== undefined
      ? { finalTotalAmount: pricingConfirmation.finalTotalAmount }
      : pricingConfirmation?.totalAmount !== undefined
        ? { finalTotalAmount: pricingConfirmation.totalAmount }
        : {}),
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
  return `https://api.dicebear.com/11.x/miniavs/svg?seed=${encodeURIComponent(seed || 'DropSwift')}`;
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

export function splitAddressLines(raw?: string | null): { line1: string; line2: string } {
  const cleaned = (raw || '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) return { line1: '', line2: '' };
  const firstBreak = cleaned.indexOf('\n');
  if (firstBreak === -1) return { line1: cleaned, line2: '' };
  const line1 = cleaned.slice(0, firstBreak).trim();
  const line2 = cleaned
    .slice(firstBreak + 1)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  return { line1, line2 };
}

export function joinAddressLines(line1: string, line2?: string | null): string {
  const a = line1.trim();
  const b = (line2 || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  if (!a) return b.slice(0, 400);
  if (!b) return a.slice(0, 400);
  return `${a}\n${b}`.slice(0, 400);
}

export function buildStandardAddressFormat(params: {
  line1: string;
  line2?: string;
  city?: string;
  country?: string;
  phone?: string;
}): string {
  const lines: string[] = ['Recipient: DropSwift c/o [Your Name]'];
  if (params.line1.trim()) {
    lines.push(`Address Line 1: ${params.line1.trim()}`);
  }
  if (params.line2?.trim()) {
    lines.push(`Address Line 2: ${params.line2.trim()}`);
  }
  const location = [params.city?.trim(), params.country?.trim()].filter(Boolean).join(', ');
  if (location) {
    lines.push(`Location: ${location}`);
  }
  lines.push('Tracking Code: [Tracking Code]');
  if (params.phone?.trim()) {
    lines.push(`Phone: ${params.phone.trim()}`);
  }
  lines.push('Note: Write tracking code clearly on 2 sides of your parcel.');
  return lines.join('\n').slice(0, 1200);
}

/**
 * Returns the custom addressFormatTips if saved, otherwise automatically builds
 * a clean structured drop-off guide from the facility's address fields.
 */
export function resolveAddressFormatGuide(
  facility: Pick<Facility, 'facilityAddress' | 'city' | 'country' | 'phone' | 'addressFormatTips'>,
): string {
  const custom = (facility.addressFormatTips || '').trim();
  if (custom) return custom;
  const { line1, line2 } = splitAddressLines(facility.facilityAddress);
  if (!line1.trim()) return '';
  return buildStandardAddressFormat({
    line1,
    line2,
    city: facility.city,
    country: facility.country,
    phone: facility.phone,
  });
}

export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  year: number;
  monthIndex: number;
  inCurrentMonth: boolean;
}

export function formatDateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function toDateKey(input: string | Date): string {
  if (typeof input === 'string') {
    const plainMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
    if (plainMatch) return input.trim();
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return formatDateKey(d.getFullYear(), d.getMonth(), d.getDate());
}

export function parseDateKey(dateKey: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, monthIndex, day);
  if (d.getFullYear() !== year || d.getMonth() !== monthIndex || d.getDate() !== day) {
    return null;
  }
  return d;
}

export function shiftCalendarMonth(
  year: number,
  monthIndex: number,
  delta: number,
): { year: number; monthIndex: number } {
  const total = year * 12 + monthIndex + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12;
  return { year: nextYear, monthIndex: nextMonth };
}

export function buildCalendarMonthGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const firstDayOfMonth = new Date(year, monthIndex, 1);
  const leadingOffset = firstDayOfMonth.getDay(); // 0 = Sunday
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((leadingOffset + daysInMonth) / 7) * 7;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const cellDate = new Date(year, monthIndex, 1 - leadingOffset + i);
    const cellYear = cellDate.getFullYear();
    const cellMonth = cellDate.getMonth();
    const dayNumber = cellDate.getDate();
    cells.push({
      dateKey: formatDateKey(cellYear, cellMonth, dayNumber),
      dayNumber,
      year: cellYear,
      monthIndex: cellMonth,
      inCurrentMonth: cellYear === year && cellMonth === monthIndex,
    });
  }
  return cells;
}

export function groupTripsByDateKey(trips: ShipmentTrip[]): Record<string, ShipmentTrip[]> {
  const grouped: Record<string, ShipmentTrip[]> = {};
  for (const trip of sortTripsByNearestDeparture(trips)) {
    const key = toDateKey(trip.departureDate);
    if (!key) continue;
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(trip);
  }
  return grouped;
}

export function getMonthTripSummary(
  tripsByDate: Record<string, ShipmentTrip[]>,
  year: number,
  monthIndex: number,
): {
  tripCount: number;
  activeDays: number;
  upcomingCount: number;
  closingSoonCount: number;
  nextTripInMonth: ShipmentTrip | null;
} {
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  let tripCount = 0;
  let activeDays = 0;
  let upcomingCount = 0;
  let closingSoonCount = 0;
  let nextTripInMonth: ShipmentTrip | null = null;

  const keys = Object.keys(tripsByDate)
    .filter((k) => k.startsWith(prefix))
    .sort();

  for (const key of keys) {
    const list = tripsByDate[key];
    if (!list || list.length === 0) continue;
    activeDays += 1;
    tripCount += list.length;
    for (const trip of list) {
      if (trip.status === 'boarding') {
        closingSoonCount += 1;
        upcomingCount += 1;
      } else if (trip.status === 'scheduled') {
        upcomingCount += 1;
      }
      if (!nextTripInMonth && trip.status !== 'departed' && trip.status !== 'arrived') {
        nextTripInMonth = trip;
      }
    }
  }

  return { tripCount, activeDays, upcomingCount, closingSoonCount, nextTripInMonth };
}

export function getIsoForDateKey(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) {
    const fallback = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    fallback.setUTCHours(6, 0, 0, 0);
    return fallback.toISOString();
  }
  const year = Number(m[1]);
  const monthIndex = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, monthIndex, day, 6, 0, 0, 0));
  return d.toISOString();
}

export interface TripBookingCounts {
  total: number;
  booked: number;
  received: number;
  inTransit: number;
  readyForPickup: number;
  delivered: number;
  pendingWeighIn: number;
}

export function getTripBookingCounts(
  bookings: Pick<PackageBooking, 'tripId' | 'status' | 'pricingConfirmed'>[],
  tripId: string,
): TripBookingCounts {
  const counts: TripBookingCounts = {
    total: 0,
    booked: 0,
    received: 0,
    inTransit: 0,
    readyForPickup: 0,
    delivered: 0,
    pendingWeighIn: 0,
  };
  for (const b of bookings) {
    if (b.tripId !== tripId) continue;
    counts.total += 1;
    if (b.status === 'booked') counts.booked += 1;
    else if (b.status === 'received') counts.received += 1;
    else if (b.status === 'in_transit') counts.inTransit += 1;
    else if (b.status === 'ready_for_pickup') counts.readyForPickup += 1;
    else if (b.status === 'delivered') counts.delivered += 1;
    if (!isPricingConfirmed(b)) counts.pendingWeighIn += 1;
  }
  return counts;
}

export interface FacilityCompletenessIssues {
  missingAddress: boolean;
  missingPickup: boolean;
  missingFormatGuide: boolean;
  missingPhone: boolean;
  issueCount: number;
}

export function getFacilityCompletenessIssues(
  facility: Pick<Facility, 'facilityAddress' | 'pickupAddress' | 'addressFormatTips' | 'phone'>,
): FacilityCompletenessIssues {
  const missingAddress = !(facility.facilityAddress || '').trim();
  const missingPickup = !(facility.pickupAddress || '').trim();
  const missingFormatGuide = !(facility.addressFormatTips || '').trim();
  const missingPhone = !(facility.phone || '').trim();
  const issueCount =
    Number(missingAddress) +
    Number(missingPickup) +
    Number(missingFormatGuide) +
    Number(missingPhone);
  return { missingAddress, missingPickup, missingFormatGuide, missingPhone, issueCount };
}

export function buildDuplicatedTripDraft(
  sourceTrip: ShipmentTrip,
  existingTrips: Pick<ShipmentTrip, 'id' | 'tripCode'>[],
  facility?: Pick<Facility, 'code' | 'id' | 'region'> | null,
  daysAhead: number = 7,
): ShipmentTrip {
  const baseMs = new Date(sourceTrip.departureDate).getTime();
  const validBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
  const nextDeparture = new Date(validBase + daysAhead * 24 * 60 * 60 * 1000);
  const departureIso = nextDeparture.toISOString();
  const stamp = Date.now();
  return {
    ...sourceTrip,
    id: `trip-${stamp}`,
    tripCode: generateUniqueTripCode(facility ?? sourceTrip.tripCode, departureIso, existingTrips),
    departureDate: departureIso,
    cutoffDate: computeDefaultCutoffDate(departureIso),
    status: resolveEffectiveTripStatus({ status: 'scheduled', departureDate: departureIso }),
    departedAt: undefined,
    rateCard: sourceTrip.rateCard.map((r, idx) => ({
      ...r,
      id: `r-${stamp}-${idx}`,
    })),
  };
}

export interface PackageStatusNotification {
  id: string;
  bookingId: string;
  trackingCode: string;
  status: PackageStatus;
  timestamp: string;
  location: string;
  note: string;
}

/**
 * Extracts package status updates (all timeline progressions after initial booking,
 * or any non-'booked' event) for a user's bookings, sorted newest first.
 */
export function buildPackageStatusNotifications(
  bookings: PackageBooking[],
  userId?: string | null,
): PackageStatusNotification[] {
  if (!userId) return [];
  const list: PackageStatusNotification[] = [];

  for (const booking of bookings) {
    if (booking.userId !== userId) continue;
    const timeline = Array.isArray(booking.timeline) ? booking.timeline : [];
    timeline.forEach((event, idx) => {
      if (idx === 0 && event.status === 'booked') {
        return;
      }
      list.push({
        id: `${booking.id}::${idx}::${event.status}::${event.timestamp}`,
        bookingId: booking.id,
        trackingCode: booking.trackingCode,
        status: event.status,
        timestamp: event.timestamp,
        location: event.location,
        note: event.note,
      });
    });
  }

  return list.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
}

