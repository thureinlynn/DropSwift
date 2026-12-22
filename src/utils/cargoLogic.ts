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
      note: `Bulk dispatched on flight ${trip.tripCode} (${trip.airline}).`,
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

export function updateBookingStatusWithTimeline(
  booking: PackageBooking,
  newStatus: PackageStatus,
  location: string,
  note: string,
  timestamp: string = new Date().toISOString(),
): PackageBooking {
  const nextEvent = {
    status: newStatus,
    timestamp,
    location: location.trim() || 'Operations Desk',
    note: note.trim() || `Status updated to ${STATUS_LABELS[newStatus]}.`,
  };
  return {
    ...booking,
    status: newStatus,
    updatedAt: timestamp,
    timeline: [...booking.timeline, nextEvent],
  };
}

export function generateTrackingCode(tripCode: string, existingCount: number): string {
  const prefix = tripCode.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'DS';
  const seq = String(existingCount + 101).padStart(4, '0');
  return `DS-${prefix}-${seq}`;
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
