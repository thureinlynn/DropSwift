import { createSeedState } from '../data/seed';
import type {
  AppSettings,
  CashShift,
  CurrencyCode,
  ExpenseRecord,
  Facility,
  Invoice,
  PackageBooking,
  PaymentRecord,
  ShipmentTrip,
} from '../types/domain';

export interface DropSwiftBackupPayload {
  format: 'dropswift-backup';
  schemaVersion: 1;
  exportedAt: string;
  exportedBy: string;
  counts: {
    facilities: number;
    trips: number;
    bookings: number;
    expenses: number;
    invoices: number;
    payments: number;
    shifts: number;
  };
  data: {
    facilities: Facility[];
    trips: ShipmentTrip[];
    bookings: PackageBooking[];
    expenses: ExpenseRecord[];
    settings: {
      customFxToMmk: Record<Exclude<CurrencyCode, 'MMK'>, number>;
    };
    invoices?: Invoice[];
    payments?: PaymentRecord[];
    shifts?: CashShift[];
  };
}

export interface BackupImportValidationResult {
  ok: boolean;
  error?: string;
  payload?: DropSwiftBackupPayload;
  preview?: {
    exportedAt: string;
    exportedBy: string;
    facilitiesCount: number;
    tripsCount: number;
    bookingsCount: number;
    expensesCount: number;
    hasFxSettings: boolean;
  };
}

export interface DemoDataBreakdown {
  demoBookingIds: string[];
  demoTripIds: string[];
  demoFacilityIds: string[];
  demoExpenseIds: string[];
  protectedTripIds: string[];
  protectedFacilityIds: string[];
  totalClearableCount: number;
}

const VALID_CURRENCIES = new Set<CurrencyCode>(['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB', 'MMK']);
const FX_KEYS: Exclude<CurrencyCode, 'MMK'>[] = ['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB'];

export function buildBackupPayload(params: {
  exportedBy: string;
  facilities: Facility[];
  trips: ShipmentTrip[];
  bookings: PackageBooking[];
  expenses: ExpenseRecord[];
  settings: AppSettings;
  invoices?: Invoice[];
  payments?: PaymentRecord[];
  shifts?: CashShift[];
  nowIso?: string;
}): DropSwiftBackupPayload {
  const facilities = params.facilities.map((f) => ({ ...f }));
  const trips = params.trips.map((t) => ({
    ...t,
    rateCard: Array.isArray(t.rateCard) ? t.rateCard.map((r) => ({ ...r })) : [],
  }));
  const bookings = params.bookings.map((b) => ({
    ...b,
    items: Array.isArray(b.items) ? b.items.map((i) => ({ ...i })) : [],
    timeline: Array.isArray(b.timeline) ? b.timeline.map((e) => ({ ...e })) : [],
  }));
  const expenses = params.expenses.map((e) => ({ ...e }));
  const invoices = (params.invoices || []).map((inv) => ({ ...inv }));
  const payments = (params.payments || []).map((p) => ({ ...p }));
  const shifts = (params.shifts || []).map((s) => ({ ...s }));

  return {
    format: 'dropswift-backup',
    schemaVersion: 1,
    exportedAt: params.nowIso || new Date().toISOString(),
    exportedBy: (params.exportedBy || 'admin').trim(),
    counts: {
      facilities: facilities.length,
      trips: trips.length,
      bookings: bookings.length,
      expenses: expenses.length,
      invoices: invoices.length,
      payments: payments.length,
      shifts: shifts.length,
    },
    data: {
      facilities,
      trips,
      bookings,
      expenses,
      settings: {
        customFxToMmk: { ...params.settings.customFxToMmk },
      },
      invoices,
      payments,
      shifts,
    },
  };
}

export function formatBackupFilename(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp =
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`;
  return `dropswift-backup-${stamp}.json`;
}

export function parseAndValidateBackupJson(rawText: string): BackupImportValidationResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: 'Backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Please select a valid DropSwift backup.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== 'dropswift-backup' || obj.schemaVersion !== 1) {
    return { ok: false, error: 'Unsupported backup format. Expected dropswift-backup schema v1.' };
  }

  const data = obj.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'Backup is missing the data section.' };
  }

  const dataObj = data as Record<string, unknown>;
  const rawFacilities = Array.isArray(dataObj.facilities) ? dataObj.facilities : [];
  const rawTrips = Array.isArray(dataObj.trips) ? dataObj.trips : [];
  const rawBookings = Array.isArray(dataObj.bookings) ? dataObj.bookings : [];
  const rawExpenses = Array.isArray(dataObj.expenses) ? dataObj.expenses : [];

  const validFacilities = rawFacilities.filter((item): item is Facility => {
    if (!item || typeof item !== 'object') return false;
    const f = item as Record<string, unknown>;
    return (
      typeof f.id === 'string' &&
      f.id.trim().length > 0 &&
      typeof f.code === 'string' &&
      f.code.trim().length >= 2 &&
      typeof f.name === 'string' &&
      f.name.trim().length >= 2 &&
      typeof f.facilityAddress === 'string' &&
      f.facilityAddress.trim().length >= 4 &&
      typeof f.currency === 'string' &&
      VALID_CURRENCIES.has(f.currency as CurrencyCode)
    );
  });

  const validTrips = rawTrips.filter((item): item is ShipmentTrip => {
    if (!item || typeof item !== 'object') return false;
    const t = item as Record<string, unknown>;
    return (
      typeof t.id === 'string' &&
      t.id.trim().length > 0 &&
      typeof t.tripCode === 'string' &&
      t.tripCode.trim().length >= 4 &&
      typeof t.facilityId === 'string' &&
      t.facilityId.trim().length > 0 &&
      typeof t.departureDate === 'string' &&
      t.departureDate.length >= 10
    );
  });

  const validBookings = rawBookings.filter((item): item is PackageBooking => {
    if (!item || typeof item !== 'object') return false;
    const b = item as Record<string, unknown>;
    return (
      typeof b.id === 'string' &&
      b.id.trim().length > 0 &&
      typeof b.trackingCode === 'string' &&
      b.trackingCode.trim().length >= 4 &&
      typeof b.tripId === 'string' &&
      b.tripId.trim().length > 0 &&
      typeof b.facilityId === 'string' &&
      b.facilityId.trim().length > 0 &&
      typeof b.recipientName === 'string' &&
      b.recipientName.trim().length >= 1 &&
      Array.isArray(b.items) &&
      b.items.length >= 1
    );
  });

  const validExpenses = rawExpenses.filter((item): item is ExpenseRecord => {
    if (!item || typeof item !== 'object') return false;
    const e = item as Record<string, unknown>;
    return (
      typeof e.id === 'string' &&
      e.id.trim().length > 0 &&
      typeof e.description === 'string' &&
      e.description.trim().length >= 1 &&
      typeof e.amount === 'number' &&
      e.amount > 0 &&
      typeof e.currency === 'string' &&
      VALID_CURRENCIES.has(e.currency as CurrencyCode)
    );
  });

  const seed = createSeedState();
  const rawFx =
    dataObj.settings &&
    typeof dataObj.settings === 'object' &&
    (dataObj.settings as Record<string, unknown>).customFxToMmk &&
    typeof (dataObj.settings as Record<string, unknown>).customFxToMmk === 'object'
      ? ((dataObj.settings as Record<string, unknown>).customFxToMmk as Record<string, unknown>)
      : null;

  const customFxToMmk = { ...seed.settings.customFxToMmk };
  let hasFxSettings = false;
  if (rawFx) {
    for (const code of FX_KEYS) {
      const val = Number(rawFx[code]);
      if (Number.isFinite(val) && val > 0) {
        customFxToMmk[code] = val;
        hasFxSettings = true;
      }
    }
  }

  if (
    validFacilities.length === 0 &&
    validTrips.length === 0 &&
    validBookings.length === 0 &&
    validExpenses.length === 0 &&
    !hasFxSettings
  ) {
    return {
      ok: false,
      error: 'Backup contains no valid facilities, trips, bookings, expenses, or FX rates.',
    };
  }

  const normalizedPayload: DropSwiftBackupPayload = {
    format: 'dropswift-backup',
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    exportedBy: typeof obj.exportedBy === 'string' ? obj.exportedBy : 'unknown',
    counts: {
      facilities: validFacilities.length,
      trips: validTrips.length,
      bookings: validBookings.length,
      expenses: validExpenses.length,
      invoices: Array.isArray(dataObj.invoices) ? dataObj.invoices.length : 0,
      payments: Array.isArray(dataObj.payments) ? dataObj.payments.length : 0,
      shifts: Array.isArray(dataObj.shifts) ? dataObj.shifts.length : 0,
    },
    data: {
      facilities: validFacilities,
      trips: validTrips,
      bookings: validBookings,
      expenses: validExpenses,
      settings: { customFxToMmk },
    },
  };

  return {
    ok: true,
    payload: normalizedPayload,
    preview: {
      exportedAt: normalizedPayload.exportedAt,
      exportedBy: normalizedPayload.exportedBy,
      facilitiesCount: validFacilities.length,
      tripsCount: validTrips.length,
      bookingsCount: validBookings.length,
      expensesCount: validExpenses.length,
      hasFxSettings,
    },
  };
}

/**
 * Identifies seeded demo items in live state while protecting any seeded
 * trip/facility still referenced by real (non-demo) bookings or trips so
 * deleting demo data never orphans production customer records.
 */
export function getDemoDataBreakdown(params: {
  facilities: Facility[];
  trips: ShipmentTrip[];
  bookings: PackageBooking[];
  expenses?: ExpenseRecord[];
}): DemoDataBreakdown {
  const seed = createSeedState();
  const seedFacilityIds = new Set(seed.facilities.map((f) => f.id));
  const seedTripIds = new Set(seed.trips.map((t) => t.id));
  const seedBookingIds = new Set(seed.bookings.map((b) => b.id));
  const seedTrackingCodes = new Set(seed.bookings.map((b) => b.trackingCode));
  const seedUserIds = new Set(seed.users.map((u) => u.id));

  const isDemoBooking = (b: PackageBooking) =>
    seedBookingIds.has(b.id) ||
    seedTrackingCodes.has(b.trackingCode) ||
    seedUserIds.has(b.userId);

  const demoBookingIds = params.bookings.filter(isDemoBooking).map((b) => b.id);
  const demoBookingIdSet = new Set(demoBookingIds);

  const realBookings = params.bookings.filter((b) => !demoBookingIdSet.has(b.id));
  const protectedTripIdSet = new Set(realBookings.map((b) => b.tripId));

  const demoTripIds = params.trips
    .filter((t) => seedTripIds.has(t.id) && !protectedTripIdSet.has(t.id))
    .map((t) => t.id);
  const deletedTripIdSet = new Set(demoTripIds);

  const remainingTrips = params.trips.filter((t) => !deletedTripIdSet.has(t.id));
  const protectedFacilityIdSet = new Set<string>([
    ...realBookings.map((b) => b.facilityId),
    ...remainingTrips.map((t) => t.facilityId),
  ]);

  const demoFacilityIds = params.facilities
    .filter((f) => seedFacilityIds.has(f.id) && !protectedFacilityIdSet.has(f.id))
    .map((f) => f.id);

  const demoExpenseIds = (params.expenses || [])
    .filter((e) => e.id.startsWith('exp-demo-') || (e.tripId ? deletedTripIdSet.has(e.tripId) && seedTripIds.has(e.tripId) : false))
    .map((e) => e.id);

  const protectedTripIds = params.trips
    .filter((t) => seedTripIds.has(t.id) && protectedTripIdSet.has(t.id))
    .map((t) => t.id);
  const protectedFacilityIds = params.facilities
    .filter((f) => seedFacilityIds.has(f.id) && protectedFacilityIdSet.has(f.id))
    .map((f) => f.id);

  return {
    demoBookingIds,
    demoTripIds,
    demoFacilityIds,
    demoExpenseIds,
    protectedTripIds,
    protectedFacilityIds,
    totalClearableCount:
      demoBookingIds.length +
      demoTripIds.length +
      demoFacilityIds.length +
      demoExpenseIds.length,
  };
}
