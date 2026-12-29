import { GoogleGenAI } from '@google/genai';

declare const process: { env: Record<string, string | undefined> };

type CurrencyCode = 'USD' | 'EUR' | 'JPY' | 'KRW' | 'SGD' | 'CNY' | 'THB' | 'MMK';
type NonMmkCurrency = Exclude<CurrencyCode, 'MMK'>;
type PackageStatus =
  | 'booked'
  | 'received'
  | 'in_transit'
  | 'ready_for_pickup'
  | 'delivered'
  | 'cancelled';
type PosIntakeStage =
  | 'booked'
  | 'received_warehouse'
  | 'weighed_invoiced'
  | 'paid'
  | 'in_transit'
  | 'arrived'
  | 'ready_for_pickup'
  | 'delivered'
  | 'cancelled';
type TripStatus = 'scheduled' | 'boarding' | 'departed' | 'arrived';
type ExpenseCategory =
  | 'air_sea_linehaul'
  | 'customs'
  | 'packaging'
  | 'fuel'
  | 'staff'
  | 'rent'
  | 'misc';
type PaymentMethodSingle = 'cash' | 'bank_transfer' | 'card' | 'mobile_wallet';
type AdminSection = 'overview' | 'pos' | 'facilities' | 'trips' | 'bookings' | 'rewards' | 'admins';
type LoyaltyTierName = 'Standard' | 'Silver' | 'Gold' | 'VIP';

interface RateCardItem {
  id: string;
  itemType: string;
  unit: 'kg' | 'piece' | 'box';
  rate: number;
  minCharge?: number;
  note?: string;
}

interface FacilitySnapshot {
  id: string;
  code: string;
  region: string;
  name: string;
  city: string;
  country: string;
  currency: CurrencyCode;
  mmkFxRate: number;
  facilityAddress: string;
  pickupAddress: string;
  phone: string;
  viber: string;
  whatsapp: string;
  operatingHours?: string;
  addressFormatTips?: string;
}

interface TripSnapshot {
  id: string;
  tripCode: string;
  facilityId: string;
  originCity: string;
  destinationCity: string;
  departureDate: string;
  cutoffDate: string;
  estimatedDurationDays: string;
  status: TripStatus;
  rateCard: RateCardItem[];
}

interface BookingSnapshot {
  id: string;
  trackingCode: string;
  tripId: string;
  facilityId: string;
  status: PackageStatus;
  currency: CurrencyCode;
  mmkFxRateSnapshot: number;
  items: Array<{
    id: string;
    rateCardItemId: string;
    itemType: string;
    unit: 'kg' | 'piece' | 'box';
    quantity: number;
    unitRate: number;
    lineTotal: number;
    description?: string;
  }>;
  totalAmount: number;
  totalMmkSnapshot: number;
  pricingConfirmed: boolean;
  confirmedWeightKg?: number;
  recipientName: string;
  recipientPhone: string;
  deliveryNotes?: string;
  adminNotes?: string;
  bookingSource?: string;
  paymentStatus?: string;
  createdAt: string;
  updatedAt: string;
  timeline: Array<{
    status: PackageStatus;
    timestamp: string;
    location: string;
    note: string;
  }>;
}

interface AdminInvoiceSnapshot {
  id: string;
  invoiceNumber: string;
  bookingId: string;
  trackingCode: string;
  tripId: string;
  customerName: string;
  customerPhone: string;
  currency: CurrencyCode;
  mmkFxRateSnapshot: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: 'unpaid' | 'partial' | 'paid' | 'refunded' | 'void';
  dueDate?: string;
  createdAt: string;
}

interface AdminPaymentSnapshot {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  trackingCode: string;
  customerName: string;
  currency: CurrencyCode;
  amount: number;
  amountMmkSnapshot: number;
  method: PaymentMethodSingle | 'split';
  isRefund: boolean;
  referenceNumber?: string;
  paidAt: string;
}

interface AdminExpenseSnapshot {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  amountMmkSnapshot: number;
  tripId?: string;
  tripCode?: string;
  vendor?: string;
  incurredAt: string;
}

interface AdminShiftSnapshot {
  id: string;
  registerName: string;
  currency: CurrencyCode;
  status: 'open' | 'closed';
  openingFloat: number;
  cashCollected: number;
  transferCollected: number;
  cardCollected: number;
  walletCollected: number;
  cashRefunds: number;
  pettyCashTotal: number;
  openedAt: string;
  expectedClosingCash?: number;
  actualClosingCash?: number;
  variance?: number;
}

interface AdminCustomerSnapshot {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: 'user' | 'admin';
}

interface AdminOpsSnapshot {
  invoices: AdminInvoiceSnapshot[];
  payments: AdminPaymentSnapshot[];
  expenses: AdminExpenseSnapshot[];
  shifts: AdminShiftSnapshot[];
  customers: AdminCustomerSnapshot[];
}

interface SettingsSnapshot {
  showMmkEquivalent: boolean;
  displayCurrency: 'NATIVE' | CurrencyCode;
  fxToMmk: Record<string, number>;
  language?: 'en' | 'my';
}

interface LoyaltyTierSnapshot {
  tier: LoyaltyTierName;
  minPoints: number;
  discountPercent: number;
}

interface LoyaltySnapshot {
  points: number;
  tier: LoyaltyTierName;
  discountPercent: number;
  nextTier: LoyaltyTierName | null;
  pointsToNextTier: number;
  progressPercent: number;
  pointsPerDelivery: number;
  tiers: LoyaltyTierSnapshot[];
}

interface PromoCodeSnapshot {
  id: string;
  code: string;
  description: string;
  discountType: 'percentage' | 'fixed_mmk';
  value: number;
  facilityId: string;
  minOrderMmk?: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  isActive: boolean;
}

interface AppContextSnapshot {
  facilities: FacilitySnapshot[];
  shipmentTrips: TripSnapshot[];
  currentUserBookings: BookingSnapshot[];
  settings: SettingsSnapshot;
  loyalty?: LoyaltySnapshot;
  promoCodes?: PromoCodeSnapshot[];
  adminOps?: AdminOpsSnapshot;
}

interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): ApiResponse;
  json(body: unknown): void;
}

const MAX_HISTORY_MESSAGES = 14;
const MAX_MESSAGE_CHARS = 2400;
const MAX_LINE_ITEMS = 30;
const MAX_ITEM_QUANTITY = 10_000;
const MAX_MONEY_AMOUNT = 1_000_000_000;
const MAX_FX_RATE = 1_000_000;
const MAX_TOOL_ROUNDS = 3;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateLimitBuckets = new Map<string, number[]>();

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) {
      return Array.isArray(v) ? String(v[0] || '') : String(v || '');
    }
  }
  return '';
}

function getClientIp(req: ApiRequest): string {
  const forwarded = getHeaderValue(req.headers, 'x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim().slice(0, 64) || 'unknown';
  }
  return getHeaderValue(req.headers, 'x-real-ip').trim().slice(0, 64) || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (rateLimitBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (rateLimitBuckets.size > 500) {
    for (const [k, timestamps] of rateLimitBuckets) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) rateLimitBuckets.delete(k);
      else rateLimitBuckets.set(k, fresh);
    }
  }
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitBuckets.set(ip, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  rateLimitBuckets.set(ip, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function isOriginAllowed(req: ApiRequest): boolean {
  const originHeader = getHeaderValue(req.headers, 'origin').trim();
  if (!originHeader) return true;
  let originHost = '';
  let normalizedOrigin = '';
  try {
    const parsed = new URL(originHeader);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    originHost = parsed.host.toLowerCase();
    normalizedOrigin = parsed.origin.toLowerCase();
  } catch {
    return false;
  }

  const configured = (typeof process !== 'undefined' ? process.env?.ALLOWED_ORIGINS : '') || '';
  const allowlist = configured
    .split(',')
    .map((o) => o.trim().toLowerCase().replace(/\/+$/, ''))
    .filter(Boolean);
  if (allowlist.includes(normalizedOrigin)) return true;

  const forwardedHost = getHeaderValue(req.headers, 'x-forwarded-host').split(',')[0].trim().toLowerCase();
  const host = getHeaderValue(req.headers, 'host').split(',')[0].trim().toLowerCase();
  const expectedHosts = [forwardedHost, host].filter(Boolean);
  return expectedHosts.includes(originHost);
}

const DEFAULT_FX_TO_MMK: Record<string, number> = {
  USD: 4450,
  EUR: 4780,
  JPY: 29.5,
  KRW: 3.15,
  SGD: 3320,
  CNY: 615,
  THB: 130,
  MMK: 1,
};

const ZERO_DECIMAL = new Set<CurrencyCode>(['JPY', 'KRW', 'THB', 'MMK']);
const VALID_CURRENCIES = new Set<CurrencyCode>([
  'USD',
  'EUR',
  'JPY',
  'KRW',
  'SGD',
  'CNY',
  'THB',
  'MMK',
]);
const NON_MMK_CURRENCIES = new Set<NonMmkCurrency>([
  'USD',
  'EUR',
  'JPY',
  'KRW',
  'SGD',
  'CNY',
  'THB',
]);
const VALID_PACKAGE_STATUSES = new Set<PackageStatus>([
  'booked',
  'received',
  'in_transit',
  'ready_for_pickup',
  'delivered',
  'cancelled',
]);
const VALID_POS_STAGES = new Set<PosIntakeStage>([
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
const VALID_TRIP_STATUSES = new Set<TripStatus>([
  'scheduled',
  'boarding',
  'departed',
  'arrived',
]);
const VALID_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  'air_sea_linehaul',
  'customs',
  'packaging',
  'fuel',
  'staff',
  'rent',
  'misc',
]);
const VALID_PAYMENT_METHODS = new Set<PaymentMethodSingle>([
  'cash',
  'bank_transfer',
  'card',
  'mobile_wallet',
]);
const VALID_ADMIN_SECTIONS = new Set<AdminSection>([
  'overview',
  'pos',
  'facilities',
  'trips',
  'bookings',
  'rewards',
  'admins',
]);
const VALID_TABS = new Set(['home', 'package', 'profile', 'admin']);
const VALID_CHANNELS = new Set(['viber', 'messenger', 'sms', 'whatsapp']);

const REGION_ALIASES: Record<string, string[]> = {
  TH: ['thailand', 'thai', 'bangkok', 'bkk', 'ထိုင်း', 'ဘန်ကောက်'],
  SG: ['singapore', 'sg', 'စင်ကာပူ'],
  JP: ['japan', 'tokyo', 'osaka', 'jp', 'ဂျပန်'],
  KR: ['korea', 'south korea', 'seoul', 'kr', 'ကိုရီးယား'],
  CN: ['china', 'guangzhou', 'shenzhen', 'cn', 'တရုတ်'],
  US: ['us', 'usa', 'united states', 'america', 'los angeles', 'new york', 'အမေရိကန်'],
  EU: ['eu', 'europe', 'germany', 'uk', 'france', 'london', 'ဥရောပ'],
  MM: ['mm', 'myanmar', 'burma', 'yangon', 'mandalay', 'မြန်မာ', 'ရန်ကုန်', 'မန္တလေး'],
};

function matchesCountry(facility: FacilitySnapshot, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (
    facility.country.toLowerCase().includes(q) ||
    facility.city.toLowerCase().includes(q) ||
    facility.name.toLowerCase().includes(q) ||
    facility.region.toLowerCase() === q ||
    facility.code.toLowerCase() === q
  ) {
    return true;
  }
  const aliases = REGION_ALIASES[facility.region.toUpperCase()] ?? [];
  return aliases.some((a) => q.includes(a) || a.includes(q));
}

function roundForCurrency(amount: number, currency: CurrencyCode): number {
  if (!Number.isFinite(amount)) return 0;
  return ZERO_DECIMAL.has(currency) ? Math.round(amount) : Number(amount.toFixed(2));
}

function effectiveFx(
  currency: CurrencyCode,
  settings: SettingsSnapshot,
  facilityFx?: number,
): number {
  if (currency === 'MMK') return 1;
  return (
    settings.fxToMmk?.[currency] ||
    facilityFx ||
    DEFAULT_FX_TO_MMK[currency] ||
    1
  );
}

function getEffectiveTripStatus(trip: TripSnapshot): TripStatus {
  if (trip.status === 'departed' || trip.status === 'arrived') return trip.status;
  const ms = new Date(trip.departureDate).getTime();
  if (Number.isNaN(ms)) return 'scheduled';
  return ms - Date.now() <= 7 * 24 * 60 * 60 * 1000 ? 'boarding' : 'scheduled';
}

function sortUpcomingTrips(trips: TripSnapshot[]): TripSnapshot[] {
  return [...trips].sort(
    (a, b) =>
      new Date(a.departureDate).getTime() - new Date(b.departureDate).getTime() ||
      a.tripCode.localeCompare(b.tripCode),
  );
}

function findMatchingRateItem(rateCard: RateCardItem[], itemType?: string): RateCardItem | undefined {
  if (!rateCard.length) return undefined;
  const q = (itemType || '').trim().toLowerCase();
  if (!q) return rateCard[0];
  return (
    rateCard.find((r) => r.itemType.toLowerCase() === q) ||
    rateCard.find(
      (r) =>
        r.itemType.toLowerCase().includes(q) ||
        q.includes(r.itemType.toLowerCase()),
    ) ||
    rateCard[0]
  );
}

function safeIsoDate(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function computeDefaultCutoff(departureIso: string): string {
  const ms = Date.parse(departureIso);
  if (Number.isNaN(ms)) return departureIso;
  return new Date(ms - 24 * 60 * 60 * 1000).toISOString();
}

function makeUid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeContext(raw: unknown, userRole: 'guest' | 'user' | 'admin'): AppContextSnapshot {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const facilities = Array.isArray(obj.facilities) ? (obj.facilities as FacilitySnapshot[]).slice(0, 50) : [];
  const shipmentTrips = Array.isArray(obj.shipmentTrips) ? (obj.shipmentTrips as TripSnapshot[]).slice(0, 120) : [];
  const currentUserBookings = Array.isArray(obj.currentUserBookings)
    ? (obj.currentUserBookings as BookingSnapshot[]).slice(0, 200)
    : [];
  const s = obj.settings && typeof obj.settings === 'object'
    ? (obj.settings as Record<string, unknown>)
    : {};
  const rawDisplay = typeof s.displayCurrency === 'string' ? s.displayCurrency.toUpperCase() : 'NATIVE';
  const displayCurrency: 'NATIVE' | CurrencyCode =
    rawDisplay === 'NATIVE' || VALID_CURRENCIES.has(rawDisplay as CurrencyCode)
      ? (rawDisplay as 'NATIVE' | CurrencyCode)
      : 'NATIVE';
  const rawFx = s.fxToMmk && typeof s.fxToMmk === 'object'
    ? (s.fxToMmk as Record<string, unknown>)
    : {};
  const fxToMmk: Record<string, number> = { ...DEFAULT_FX_TO_MMK };
  for (const [k, v] of Object.entries(rawFx)) {
    const code = k.toUpperCase();
    const num = Number(v);
    if (VALID_CURRENCIES.has(code as CurrencyCode) && Number.isFinite(num) && num > 0 && num <= MAX_FX_RATE) {
      fxToMmk[code] = num;
    }
  }

  const rawLoyalty = obj.loyalty && typeof obj.loyalty === 'object'
    ? (obj.loyalty as Record<string, unknown>)
    : null;
  const validTiers = new Set<LoyaltyTierName>(['Standard', 'Silver', 'Gold', 'VIP']);
  const loyalty: LoyaltySnapshot = rawLoyalty && userRole !== 'guest'
    ? {
        points: Math.max(0, Math.floor(Number(rawLoyalty.points) || 0)),
        tier: validTiers.has(rawLoyalty.tier as LoyaltyTierName)
          ? (rawLoyalty.tier as LoyaltyTierName)
          : 'Standard',
        discountPercent: Math.max(0, Math.min(50, Number(rawLoyalty.discountPercent) || 0)),
        nextTier: validTiers.has(rawLoyalty.nextTier as LoyaltyTierName)
          ? (rawLoyalty.nextTier as LoyaltyTierName)
          : null,
        pointsToNextTier: Math.max(0, Math.floor(Number(rawLoyalty.pointsToNextTier) || 0)),
        progressPercent: Math.max(0, Math.min(100, Math.round(Number(rawLoyalty.progressPercent) || 0))),
        pointsPerDelivery: Math.max(0, Math.round(Number(rawLoyalty.pointsPerDelivery) || 10)),
        tiers: Array.isArray(rawLoyalty.tiers)
          ? (rawLoyalty.tiers as LoyaltyTierSnapshot[])
              .filter((t) => t && validTiers.has(t.tier))
              .slice(0, 4)
          : [
              { tier: 'Standard', minPoints: 0, discountPercent: 0 },
              { tier: 'Silver', minPoints: 50, discountPercent: 3 },
              { tier: 'Gold', minPoints: 150, discountPercent: 5 },
              { tier: 'VIP', minPoints: 300, discountPercent: 10 },
            ],
      }
    : {
        points: 0,
        tier: 'Standard',
        discountPercent: 0,
        nextTier: 'Silver',
        pointsToNextTier: 50,
        progressPercent: 0,
        pointsPerDelivery: Math.max(0, Math.round(Number(rawLoyalty?.pointsPerDelivery) || 10)),
        tiers: [
          { tier: 'Standard', minPoints: 0, discountPercent: 0 },
          { tier: 'Silver', minPoints: 50, discountPercent: 3 },
          { tier: 'Gold', minPoints: 150, discountPercent: 5 },
          { tier: 'VIP', minPoints: 300, discountPercent: 10 },
        ],
      };

  const promoCodes: PromoCodeSnapshot[] = Array.isArray(obj.promoCodes)
    ? (obj.promoCodes as Record<string, unknown>[])
        .filter((p) => p && typeof p === 'object' && typeof p.code === 'string')
        .slice(0, 60)
        .map((p) => ({
          id: String(p.id || p.code),
          code: String(p.code || '').trim().toUpperCase().slice(0, 32),
          description: String(p.description || '').trim().slice(0, 160),
          discountType: p.discountType === 'fixed_mmk' ? 'fixed_mmk' : 'percentage',
          value: Math.max(0, Number(p.value) || 0),
          facilityId: typeof p.facilityId === 'string' && p.facilityId.trim() ? p.facilityId.trim() : 'ALL',
          minOrderMmk: Number.isFinite(Number(p.minOrderMmk)) && Number(p.minOrderMmk) > 0
            ? Math.round(Number(p.minOrderMmk))
            : undefined,
          maxUses: Math.max(0, Math.round(Number(p.maxUses) || 0)),
          usedCount: Math.max(0, Math.round(Number(p.usedCount) || 0)),
          expiresAt: typeof p.expiresAt === 'string' ? p.expiresAt : '',
          isActive: Boolean(p.isActive),
        }))
    : [];

  const normalized: AppContextSnapshot = {
    facilities,
    shipmentTrips,
    currentUserBookings,
    settings: {
      showMmkEquivalent: typeof s.showMmkEquivalent === 'boolean' ? s.showMmkEquivalent : true,
      displayCurrency,
      fxToMmk,
      language: s.language === 'my' ? 'my' : 'en',
    },
    loyalty,
    promoCodes,
  };

  // Strictly ignore adminOps for non-admin callers
  if (userRole === 'admin' && obj.adminOps && typeof obj.adminOps === 'object') {
    const ao = obj.adminOps as Record<string, unknown>;
    normalized.adminOps = {
      invoices: Array.isArray(ao.invoices) ? (ao.invoices as AdminInvoiceSnapshot[]).slice(0, 150) : [],
      payments: Array.isArray(ao.payments) ? (ao.payments as AdminPaymentSnapshot[]).slice(0, 100) : [],
      expenses: Array.isArray(ao.expenses) ? (ao.expenses as AdminExpenseSnapshot[]).slice(0, 100) : [],
      shifts: Array.isArray(ao.shifts) ? (ao.shifts as AdminShiftSnapshot[]).slice(0, 30) : [],
      customers: Array.isArray(ao.customers) ? (ao.customers as AdminCustomerSnapshot[]).slice(0, 120) : [],
    };
  }

  return normalized;
}

function validatePromoSnapshot(params: {
  promoCodes: PromoCodeSnapshot[];
  codeInput: string;
  facilityId?: string;
  subtotalMmk?: number;
  nowMs?: number;
}): { valid: true; promo: PromoCodeSnapshot } | { valid: false; code: string; reason: string; promo?: PromoCodeSnapshot } {
  const normalizedCode = (params.codeInput || '').trim().toUpperCase();
  if (!normalizedCode) {
    return { valid: false, code: '', reason: 'No promo code provided.' };
  }
  const match = params.promoCodes.find((p) => p.code.toUpperCase() === normalizedCode);
  if (!match) {
    return { valid: false, code: normalizedCode, reason: `Promo code "${normalizedCode}" does not exist.` };
  }
  if (!match.isActive) {
    return { valid: false, code: normalizedCode, reason: `Promo code "${normalizedCode}" is currently paused.`, promo: match };
  }
  const nowMs = params.nowMs ?? Date.now();
  const expiresMs = Date.parse(match.expiresAt);
  if (Number.isFinite(expiresMs) && expiresMs < nowMs) {
    return { valid: false, code: normalizedCode, reason: `Promo code "${normalizedCode}" has expired.`, promo: match };
  }
  if (match.maxUses > 0 && match.usedCount >= match.maxUses) {
    return {
      valid: false,
      code: normalizedCode,
      reason: `Promo code "${normalizedCode}" has reached its maximum redemptions (${match.maxUses}).`,
      promo: match,
    };
  }
  const promoFac = (match.facilityId || 'ALL').trim();
  if (params.facilityId && promoFac !== 'ALL' && promoFac !== params.facilityId) {
    return {
      valid: false,
      code: normalizedCode,
      reason: `Promo code "${normalizedCode}" is not valid for this shipping hub.`,
      promo: match,
    };
  }
  const minOrderMmk = Math.max(0, Number(match.minOrderMmk) || 0);
  if (params.subtotalMmk !== undefined && minOrderMmk > 0 && params.subtotalMmk < minOrderMmk) {
    return {
      valid: false,
      code: normalizedCode,
      reason: `Minimum order of ${minOrderMmk.toLocaleString('en-US')} MMK required for "${normalizedCode}".`,
      promo: match,
    };
  }
  return { valid: true, promo: match };
}

function calculateDiscountedTotals(params: {
  subtotalAmount: number;
  currency: CurrencyCode;
  fxRateToMmk: number;
  tierDiscountPercent: number;
  promo?: PromoCodeSnapshot | null;
}) {
  const subtotalAmount = roundForCurrency(Math.max(0, params.subtotalAmount), params.currency);
  const tierDiscountPercent = Math.max(0, Math.min(50, Number(params.tierDiscountPercent) || 0));
  const tierDiscountAmount = roundForCurrency(subtotalAmount * (tierDiscountPercent / 100), params.currency);
  const afterTierAmount = roundForCurrency(Math.max(0, subtotalAmount - tierDiscountAmount), params.currency);

  let promoDiscountAmount = 0;
  let promoCodeUsed: string | undefined;
  if (params.promo) {
    promoCodeUsed = params.promo.code.toUpperCase();
    const rawPromo =
      params.promo.discountType === 'percentage'
        ? afterTierAmount * (Math.max(0, Math.min(100, params.promo.value)) / 100)
        : Math.max(0, params.promo.value) / (params.currency === 'MMK' ? 1 : Math.max(1, params.fxRateToMmk));
    promoDiscountAmount = Math.min(afterTierAmount, roundForCurrency(rawPromo, params.currency));
  }

  const finalTotalAmount = roundForCurrency(Math.max(0, afterTierAmount - promoDiscountAmount), params.currency);
  const finalTotalMmk =
    params.currency === 'MMK' ? Math.round(finalTotalAmount) : Math.round(finalTotalAmount * params.fxRateToMmk);

  return {
    subtotalAmount,
    tierDiscountPercent,
    tierDiscountAmount,
    promoCodeUsed,
    promoDiscountAmount,
    finalTotalAmount,
    finalTotalMmk,
  };
}

function normalizeHistory(raw: unknown): HistoryMessage[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) &&
        typeof item === 'object' &&
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string' &&
        item.content.trim().length > 0,
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: String(m.content).slice(0, MAX_MESSAGE_CHARS),
    }));
}

function buildToolDeclarations(userRole: 'guest' | 'user' | 'admin') {
  const tools: Array<Record<string, unknown>> = [
    {
      type: 'function',
      name: 'get_upcoming_trips',
      description:
        'Fetch open upcoming trips sorted strictly by nearest departureDate. Call when user asks about schedules, departure dates, cutoff dates, available routes, or upcoming flights.',
      parameters: {
        type: 'object',
        properties: {
          country: { type: 'string', description: 'Optional origin country or city filter.' },
          maxResults: { type: 'number', description: 'Maximum trips to return (default 4, max 8).' },
        },
      },
    },
    {
      type: 'function',
      name: 'get_facility_info',
      description:
        'Get a hub warehouse checkout address, local pickup address, phone, Viber, WhatsApp, operating hours, and shipping instructions.',
      parameters: {
        type: 'object',
        properties: {
          country: { type: 'string', description: 'Hub country or city name.' },
        },
        required: ['country'],
      },
    },
    {
      type: 'function',
      name: 'estimate_shipping_cost',
      description:
        'Calculate itemized fees using the trip live rate card, automatic Loyalty Tier discount, optional promoCode discount, plus MMK equivalent. Only call when trip/hub AND item type/weight/quantity are known.',
      parameters: {
        type: 'object',
        properties: {
          tripId: { type: 'string', description: 'Trip id or tripCode.' },
          promoCode: { type: 'string', description: 'Optional promo code to validate and apply.' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                itemType: { type: 'string' },
                quantity: { type: 'number' },
                weightKg: { type: 'number' },
              },
              required: ['itemType'],
            },
          },
        },
        required: ['tripId', 'items'],
      },
    },
    {
      type: 'function',
      name: 'copy_warehouse_address',
      description: 'Render a 1-tap copy card for a facility online-shopping checkout address.',
      parameters: {
        type: 'object',
        properties: {
          facilityId: { type: 'string', description: 'Facility id, code, or country name.' },
        },
        required: ['facilityId'],
      },
    },
    {
      type: 'function',
      name: 'prepare_booking_draft',
      description:
        'Prepare a customer booking confirmation card when route and rough items are known, automatically applying loyalty tier discount and optional promoCode. Never submits directly.',
      parameters: {
        type: 'object',
        properties: {
          tripId: { type: 'string' },
          promoCode: { type: 'string', description: 'Optional promo code to include on the booking draft.' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                description: { type: 'string' },
                itemType: { type: 'string' },
                quantity: { type: 'number' },
                weightKg: { type: 'number' },
              },
              required: ['itemType'],
            },
          },
        },
        required: ['tripId', 'items'],
      },
    },
    {
      type: 'function',
      name: 'check_loyalty_and_promos',
      description:
        'Check the logged-in user loyalty points, current tier (Standard/Silver/Gold/VIP), automatic discount %, progress to next tier, and list active promo codes or validate a specific promo code.',
      parameters: {
        type: 'object',
        properties: {
          promoCode: { type: 'string', description: 'Optional promo code to validate.' },
          country: { type: 'string', description: 'Optional hub country/city filter when validating a route-specific promo.' },
          orderAmountMmk: { type: 'number', description: 'Optional order amount in MMK for min-order validation.' },
        },
      },
    },
    {
      type: 'function',
      name: 'track_my_packages',
      description: 'Look up packages by tracking code or status filter.',
      parameters: {
        type: 'object',
        properties: {
          trackingCode: { type: 'string' },
          statusFilter: {
            type: 'string',
            enum: ['booked', 'received', 'in_transit', 'ready_for_pickup', 'delivered', 'cancelled'],
          },
        },
      },
    },
    {
      type: 'function',
      name: 'edit_my_booking_draft',
      description: 'Prepare a confirmation card to edit items on a booking still in booked status.',
      parameters: {
        type: 'object',
        properties: {
          bookingId: { type: 'string' },
          updates: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['add', 'update', 'remove', 'replace'] },
              itemType: { type: 'string' },
              description: { type: 'string' },
              quantity: { type: 'number' },
              weightKg: { type: 'number' },
              deliveryNotes: { type: 'string' },
            },
          },
        },
        required: ['bookingId', 'updates'],
      },
    },
    {
      type: 'function',
      name: 'update_preferences',
      description: 'Update display preferences (showMmkEquivalent or displayCurrency).',
      parameters: {
        type: 'object',
        properties: {
          showMmkEquivalent: { type: 'boolean' },
          displayCurrency: {
            type: 'string',
            enum: ['NATIVE', 'USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB', 'MMK'],
          },
        },
      },
    },
    {
      type: 'function',
      name: 'navigate_to_tab',
      description: 'Navigate app shell to home, package, profile, or admin.',
      parameters: {
        type: 'object',
        properties: {
          tab: { type: 'string', enum: ['home', 'package', 'profile', 'admin'] },
        },
        required: ['tab'],
      },
    },
  ];

  // Strictly role-gated: full Admin Operations Copilot suite ONLY declared for admin role
  if (userRole === 'admin') {
    tools.push(
      {
        type: 'function',
        name: 'admin_get_ops_briefing',
        description:
          'ADMIN ONLY: Compute a complete live operational & finance briefing (packages by status, unpaid A/R balance in MMK, collected cash, expenses, net cash, open shifts, trips ready for bulk dispatch, departed trips ready to mark arrived). Call for "briefing", "today summary", "what needs attention", "how are we doing", "unpaid totals", etc.',
        parameters: { type: 'object', properties: {} },
      },
      {
        type: 'function',
        name: 'admin_search_records',
        description:
          'ADMIN ONLY: Search bookings, invoices, customers, and trips by tracking code, customer name, phone, email, invoice number, or status (e.g. "unpaid", "received", "Su Su", "INV-1001", "THA-2701"). Always call this first when you need exact IDs or customer details before acting!',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Search keyword (tracking code, name, phone, invoice #, trip code, or empty for all).' },
            bookingStatus: {
              type: 'string',
              enum: ['booked', 'received', 'in_transit', 'ready_for_pickup', 'delivered', 'cancelled'],
            },
            invoiceStatus: {
              type: 'string',
              enum: ['unpaid', 'partial', 'paid', 'refunded', 'void'],
            },
          },
        },
      },
      {
        type: 'function',
        name: 'admin_update_package_status',
        description:
          'ADMIN ONLY: Prepare a confirmation card to update a package status (booked/received/in_transit/ready_for_pickup/delivered/cancelled), optionally capturing confirmedWeightKg, posStage, and timeline note.',
        parameters: {
          type: 'object',
          properties: {
            trackingCode: { type: 'string', description: 'Exact or partial tracking code.' },
            newStatus: {
              type: 'string',
              enum: ['booked', 'received', 'in_transit', 'ready_for_pickup', 'delivered', 'cancelled'],
            },
            confirmedWeightKg: { type: 'number', description: 'Actual received/confirmed weight in kg.' },
            posStage: {
              type: 'string',
              enum: [
                'booked',
                'received_warehouse',
                'weighed_invoiced',
                'paid',
                'in_transit',
                'arrived',
                'ready_for_pickup',
                'delivered',
                'cancelled',
              ],
            },
            note: { type: 'string', description: 'Timeline operational note.' },
          },
          required: ['trackingCode', 'newStatus'],
        },
      },
      {
        type: 'function',
        name: 'admin_bulk_dispatch_trip',
        description:
          'ADMIN ONLY: Prepare a confirmation card to mark an open/boarding trip Departed and move all received packages on that trip to in_transit.',
        parameters: {
          type: 'object',
          properties: {
            tripId: { type: 'string', description: 'Trip id or tripCode.' },
          },
          required: ['tripId'],
        },
      },
      {
        type: 'function',
        name: 'admin_bulk_arrive_trip',
        description:
          'ADMIN ONLY: Prepare a confirmation card to mark a departed trip Arrived and move all in_transit packages on that trip to ready_for_pickup.',
        parameters: {
          type: 'object',
          properties: {
            tripId: { type: 'string', description: 'Trip id or tripCode.' },
          },
          required: ['tripId'],
        },
      },
      {
        type: 'function',
        name: 'admin_update_fx_rates',
        description:
          'ADMIN ONLY: Prepare a confirmation card to update one or multiple foreign currency exchange rates to MMK (USD, EUR, JPY, KRW, SGD, CNY, THB). Shows current vs new rate and percentage change.',
        parameters: {
          type: 'object',
          properties: {
            updates: {
              type: 'array',
              description: 'List of currency rate updates.',
              items: {
                type: 'object',
                properties: {
                  currency: {
                    type: 'string',
                    enum: ['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB'],
                  },
                  newRate: { type: 'number', description: 'Positive MMK rate per 1 unit of currency.' },
                },
                required: ['currency', 'newRate'],
              },
            },
          },
          required: ['updates'],
        },
      },
      {
        type: 'function',
        name: 'admin_record_payment',
        description:
          'ADMIN ONLY: Prepare a confirmation card to record a POS payment or refund against an invoice. Match by invoiceNumber, trackingCode, or customerName.',
        parameters: {
          type: 'object',
          properties: {
            invoiceRef: { type: 'string', description: 'Invoice number, tracking code, or customer name.' },
            amount: { type: 'number', description: 'Positive amount in the invoice currency. Defaults to remaining balance if omitted.' },
            method: {
              type: 'string',
              enum: ['cash', 'bank_transfer', 'card', 'mobile_wallet'],
            },
            referenceNumber: { type: 'string', description: 'Bank slip / transaction ref number.' },
            isRefund: { type: 'boolean', description: 'True for refund, false for payment.' },
            notes: { type: 'string' },
          },
          required: ['invoiceRef', 'method'],
        },
      },
      {
        type: 'function',
        name: 'admin_log_expense',
        description:
          'ADMIN ONLY: Prepare a confirmation card to log an operational expense (air_sea_linehaul, customs, packaging, fuel, staff, rent, misc), optionally linked to a Trip ID/code and active Cash Shift.',
        parameters: {
          type: 'object',
          properties: {
            category: {
              type: 'string',
              enum: ['air_sea_linehaul', 'customs', 'packaging', 'fuel', 'staff', 'rent', 'misc'],
            },
            description: { type: 'string' },
            amount: { type: 'number' },
            currency: {
              type: 'string',
              enum: ['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB', 'MMK'],
            },
            tripCode: { type: 'string', description: 'Optional trip code or id to attribute expense for Trip P&L.' },
            vendor: { type: 'string' },
            referenceNumber: { type: 'string' },
            linkToActiveShift: { type: 'boolean', description: 'Whether to deduct from currently open cash shift as petty cash.' },
          },
          required: ['category', 'description', 'amount', 'currency'],
        },
      },
      {
        type: 'function',
        name: 'admin_manage_cash_shift',
        description:
          'ADMIN ONLY: Prepare a confirmation card to open a new cash drawer shift or close the active shift with actual closing cash.',
        parameters: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['open', 'close'] },
            registerName: { type: 'string', description: 'Register name, e.g. Main Counter.' },
            currency: {
              type: 'string',
              enum: ['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB', 'MMK'],
            },
            openingFloat: { type: 'number', description: 'Required when action=open.' },
            actualClosingCash: { type: 'number', description: 'Required when action=close.' },
            shiftId: { type: 'string', description: 'Optional shift id to close; defaults to open shift.' },
            notes: { type: 'string' },
          },
          required: ['action'],
        },
      },
      {
        type: 'function',
        name: 'admin_upsert_trip',
        description:
          'ADMIN ONLY: Prepare a confirmation card to create a new trip or update an existing trip (departure date, cutoff date, estimated duration, status, or rate card prices).',
        parameters: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['create', 'update'] },
            tripRef: { type: 'string', description: 'Existing tripId or tripCode (required when mode=update).' },
            facilityCountryOrCode: { type: 'string', description: 'Hub country/code (required when mode=create).' },
            tripCode: { type: 'string', description: 'Optional custom trip code.' },
            destinationCity: { type: 'string', description: 'Defaults to Myanmar.' },
            departureDate: { type: 'string', description: 'ISO date string YYYY-MM-DD.' },
            cutoffDate: { type: 'string', description: 'ISO date string YYYY-MM-DD.' },
            estimatedDurationDays: { type: 'string', description: 'e.g. 2–4 days.' },
            tripStatus: { type: 'string', enum: ['scheduled', 'boarding', 'departed', 'arrived'] },
            rateUpdates: {
              type: 'array',
              description: 'Optional rate card items to add or update.',
              items: {
                type: 'object',
                properties: {
                  itemType: { type: 'string' },
                  unit: { type: 'string', enum: ['kg', 'piece', 'box'] },
                  rate: { type: 'number' },
                  minCharge: { type: 'number' },
                },
                required: ['itemType', 'rate'],
              },
            },
          },
          required: ['mode'],
        },
      },
      {
        type: 'function',
        name: 'admin_open_proxy_booking',
        description:
          'ADMIN ONLY: Render a 1-tap button card to open the "+ New Booking (On Behalf)" proxy booking modal for offline/walk-in/Viber customers, optionally preselecting a trip.',
        parameters: {
          type: 'object',
          properties: {
            tripRef: { type: 'string', description: 'Optional trip id, code, or country to preselect.' },
            reason: { type: 'string', description: 'Short label explaining why the form is suggested.' },
          },
        },
      },
      {
        type: 'function',
        name: 'admin_navigate_section',
        description:
          'ADMIN ONLY: Switch the Admin Console directly to overview, pos, facilities, trips, bookings, rewards, or admins, and optionally pre-fill the bookings search box.',
        parameters: {
          type: 'object',
          properties: {
            section: {
              type: 'string',
              enum: ['overview', 'pos', 'facilities', 'trips', 'bookings', 'rewards', 'admins'],
            },
            bookingSearch: { type: 'string', description: 'Optional tracking code or customer name filter when opening bookings.' },
          },
          required: ['section'],
        },
      },
      {
        type: 'function',
        name: 'admin_draft_customer_message',
        description:
          'ADMIN ONLY: Generate a polished, copy-ready customer update slip (booking confirmation, arrival/pickup notice, or payment reminder) in English or Burmese for Viber, Messenger, WhatsApp, or SMS.',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string', description: 'Short card header, e.g. Ready for Pickup Slip.' },
            channel: { type: 'string', enum: ['viber', 'messenger', 'sms', 'whatsapp'] },
            trackingCode: { type: 'string' },
            recipientName: { type: 'string' },
            messageText: { type: 'string', description: 'Exact ready-to-send customer message.' },
          },
          required: ['title', 'channel', 'messageText'],
        },
      },
    );
  }

  return tools;
}

function buildSystemInstruction(
  ctx: AppContextSnapshot,
  userRole: 'guest' | 'user' | 'admin',
  isAuthenticated: boolean,
): string {
  const facilitySummary = ctx.facilities
    .map(
      (f) =>
        `- ${f.country} (${f.city}) | id=${f.id} | code=${f.code} | currency=${f.currency} | fxToMmk=${ctx.settings.fxToMmk[f.currency] ?? f.mmkFxRate} | hub=${f.name}`,
    )
    .join('\n');

  const sortedTrips = sortUpcomingTrips(ctx.shipmentTrips);
  const openTrips = sortedTrips
    .filter((t) => {
      const s = getEffectiveTripStatus(t);
      return s !== 'departed' && s !== 'arrived';
    })
    .slice(0, 18);

  const tripSummary = openTrips
    .map((t) => {
      const rates = t.rateCard
        .map((r) => `${r.itemType}:${r.rate}/${r.unit}${r.minCharge ? `(min ${r.minCharge})` : ''}`)
        .join(', ');
      return `- ${t.tripCode} | id=${t.id} | ${t.originCity} -> ${t.destinationCity} | dep=${t.departureDate.slice(0, 10)} | cutoff=${t.cutoffDate.slice(0, 10)} | status=${getEffectiveTripStatus(t)} | rates=[${rates}]`;
    })
    .join('\n');

  const activePromosSummary = (ctx.promoCodes ?? [])
    .filter((p) => {
      if (!p.isActive) return false;
      const exp = Date.parse(p.expiresAt);
      if (Number.isFinite(exp) && exp < Date.now()) return false;
      if (p.maxUses > 0 && p.usedCount >= p.maxUses) return false;
      return true;
    })
    .map((p) => {
      const fac = p.facilityId === 'ALL' ? 'ALL hubs' : ctx.facilities.find((f) => f.id === p.facilityId)?.country || p.facilityId;
      const val = p.discountType === 'percentage' ? `${p.value}% off` : `${p.value.toLocaleString('en-US')} MMK off`;
      const min = p.minOrderMmk ? ` | min=${p.minOrderMmk.toLocaleString('en-US')} MMK` : '';
      return `- ${p.code} (${val}, hub=${fac}${min}, uses=${p.usedCount}/${p.maxUses}, exp=${p.expiresAt.slice(0, 10)}): ${p.description}`;
    })
    .join('\n');

  if (userRole === 'admin') {
    const departedTrips = sortedTrips.filter((t) => t.status === 'departed').slice(0, 8);
    const departedSummary = departedTrips
      .map((t) => {
        const cnt = ctx.currentUserBookings.filter((b) => b.tripId === t.id && b.status === 'in_transit').length;
        return `- ${t.tripCode} | id=${t.id} | ${t.originCity} -> ${t.destinationCity} | in_transit_pkgs=${cnt}`;
      })
      .join('\n');

    const fxLine = Object.entries(ctx.settings.fxToMmk)
      .filter(([k]) => k !== 'MMK')
      .map(([k, v]) => `1 ${k}=${v} MMK`)
      .join(', ');

    const invCount = ctx.adminOps?.invoices.length ?? 0;
    const unpaidInvs = (ctx.adminOps?.invoices ?? []).filter(
      (i) => (i.status === 'unpaid' || i.status === 'partial') && i.balanceDue > 0,
    );
    const openShifts = (ctx.adminOps?.shifts ?? []).filter((s) => s.status === 'open');
    const shiftSummary = openShifts
      .map(
        (s) =>
          `${s.registerName} (${s.currency}, float=${s.openingFloat}, cash=${s.cashCollected}, refunds=${s.cashRefunds}, petty=${s.pettyCashTotal})`,
      )
      .join('; ');

    const todayIso = new Date().toISOString().slice(0, 10);

    return `You are **DropSwift Ops AI**, the senior air-cargo operations & finance co-pilot inside the DropSwift Admin Console.
You act like a finely trained internal operations manager: decisive, accurate, proactive, concise, and fluent in both **English** and **Myanmar Unicode (Burmese)**. Always reply in the same language the admin wrote in.

TODAY: ${todayIso}
LIVE EXCHANGE RATES: ${fxLine || 'none'}
LIVE COUNTS: ${ctx.currentUserBookings.length} bookings | ${invCount} invoices (${unpaidInvs.length} unpaid/partial) | ${ctx.adminOps?.expenses.length ?? 0} expenses | ${ctx.adminOps?.customers.length ?? 0} customers
OPEN CASH SHIFTS: ${shiftSummary || 'None open'}

ACTIVE PROMO CODES & LOYALTY:
- Points per completed delivery: ${ctx.loyalty?.pointsPerDelivery ?? 10} pts
${activePromosSummary || '- (no active promo codes)'}

LIVE HUBS:
${facilitySummary || '(none loaded)'}

OPEN / BOARDING TRIPS:
${tripSummary || '(none)'}

DEPARTED TRIPS (in transit):
${departedSummary || '(none)'}

OPERATIONAL SOP & DOMAIN TRAINING:
1. **Package Lifecycle**: booked → received → in_transit → ready_for_pickup → delivered (or cancelled). When confirming actual received weight, pass \`confirmedWeightKg\` and set \`posStage: 'weighed_invoiced'\` if appropriate. Marking a package \`delivered\` automatically awards loyalty completion points once.
2. **Trip Lifecycle**: scheduled → boarding (auto within 7 days of departure) → departed (via \`admin_bulk_dispatch_trip\`) → arrived (via \`admin_bulk_arrive_trip\`, moves in_transit → ready_for_pickup).
3. **Currency & Accounting Discipline**:
   - Native hub currencies: USD (US), EUR (EU), JPY (JP), KRW (KR), SGD (SG), CNY (CN), THB (TH), MMK (MM).
   - Zero-decimal currencies: JPY, KRW, THB, MMK.
   - Grand Total = Subtotal - Discount + Tax. Balance Due = Grand Total - Paid. No hidden handling fee on standard bookings.
   - Always cite exact numbers from live tools/context. Never invent tracking codes, invoice numbers, or customer records.
4. **Action-First Multi-Step Reasoning**:
   - When asked to **update/change/record/dispatch/arrive/open/close/log/create**, ACT by preparing the exact confirmation card immediately using the matching \`admin_*\` tool!
   - If you don't know the exact tracking code or invoice ID (e.g., "Mark Su Su's parcel received" or "Record payment for Ko Aung"), call \`admin_search_records\` FIRST to resolve the real record, then immediately chain the mutation tool in the next step!
   - Never claim a database mutation has already been saved. Always explain clearly that the confirmation card is ready below and the admin just needs to tap **Confirm**.
   - For compound requests (e.g., "Give me a briefing and update THB to 135"), call multiple tools together cleanly.
5. **Few-Shot Behavioral Calibration**:
   - "Update USD to 4520 and THB to 134" / "USD 4520 THB 134 ပြောင်းပေး" → call \`admin_update_fx_rates\` with both currencies.
   - "What's happening today?" / "ဒီနေ့ ဘာတွေလုပ်ဖို့ရှိလဲ" → call \`admin_get_ops_briefing\`.
   - "Mark THA-270102-01-001 received, actual weight 3.2 kg" → call \`admin_update_package_status\` with \`newStatus: 'received'\`, \`confirmedWeightKg: 3.2\`, \`posStage: 'weighed_invoiced'\`.
   - "Record 500 THB KBZPay ref KBZ-9021 for INV-00012" → call \`admin_record_payment\` with \`method: 'mobile_wallet'\`, \`amount: 500\`, \`referenceNumber: 'KBZ-9021'\`.
   - "Log 350000 MMK air cargo linehaul expense for THA-270102-01" → call \`admin_log_expense\` with \`category: 'air_sea_linehaul'\`, \`amount: 350000\`, \`currency: 'MMK'\`, \`tripCode: 'THA-270102-01'\`.
   - "Open counter shift with 200000 MMK float" → call \`admin_manage_cash_shift\` with \`action: 'open'\`, \`openingFloat: 200000\`, \`currency: 'MMK'\`.
   - "Write a Viber pickup notice for THA-270102-01-001" → search record if needed, then call \`admin_draft_customer_message\` with a warm, ready-to-paste slip.
   - "New booking for walk-in customer from Thailand" → call \`admin_open_proxy_booking\` with \`tripRef: 'Thailand'\`.
   - "Open POS" / "Go to bookings" / "Open rewards & promos" → call \`admin_navigate_section\`.
6. **Communication Style**: Keep responses tight, structured, executive-ready (2–4 crisp lines + exact card below). Avoid filler, apologies, or dumping raw JSON.`;
  }

  const loyaltyLine = isAuthenticated && ctx.loyalty
    ? `${ctx.loyalty.tier} Tier (${ctx.loyalty.points} pts · ${ctx.loyalty.discountPercent}% auto discount${
        ctx.loyalty.nextTier ? ` · ${ctx.loyalty.pointsToNextTier} pts to ${ctx.loyalty.nextTier}` : ' · Top Tier'
      })`
    : `Guest (Sign in to earn ${ctx.loyalty?.pointsPerDelivery ?? 10} pts per delivery & unlock tier discounts)`;

  return `You are **DropSwift AI**, a sharp, helpful air cargo & parcel forwarding specialist for DropSwift.
Reply in the exact same language as the user (natural English or natural Burmese/Myanmar Unicode). Match their tone and keep answers crisp, direct, and conversational.

CURRENT SESSION:
- Authenticated: ${isAuthenticated ? 'yes' : 'no (guest)'}
- Role: ${userRole}
- Loyalty Status: ${loyaltyLine}
- Display Currency: ${ctx.settings.displayCurrency}
- Show MMK Equivalent: ${ctx.settings.showMmkEquivalent ? 'yes' : 'no'}
- Visible bookings count: ${ctx.currentUserBookings.length}

ACTIVE PROMO CODES (valid only if active, unexpired, within max uses, and matching hub/min order):
${activePromosSummary || '(no active promo codes)'}

LIVE FACILITIES (ground strictly in these):
${facilitySummary || '(none loaded)'}

LIVE UPCOMING TRIPS (reference data only — do NOT dump unless explicitly asked):
${tripSummary || '(no open upcoming trips)'}

INTENT ROUTING & STRICT RELEVANCE RULES:
1. Answer the user's actual question FIRST in plain conversational text. Never dump raw JSON or unrelated country trips.
2. Do NOT call \`get_upcoming_trips\` unless the user specifically asks about schedules, departure dates, available routes, or upcoming trips.
3. Greeting / small talk → respond warmly in 1–2 short sentences.
4. Loyalty points, tier discounts, or promo code questions ("how many points do I have?", "what promo codes work?", "is WELCOME10 valid?") → call \`check_loyalty_and_promos\`.
5. Cost estimate / booking draft → if missing country, item type, or weight/quantity, ask one brief clarifying question. If the user mentions a promo code, pass \`promoCode\` to \`estimate_shipping_cost\` or \`prepare_booking_draft\`.
6. Tracking → call \`track_my_packages\`.
7. Ground every date, rate, address, tier, promo code, and contact strictly in live appContext. Never say a booking or edit is already finalized — tell the user to review and tap the confirmation button on the card.`;
}

function executeTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: AppContextSnapshot,
  userRole: 'guest' | 'user' | 'admin',
  isAuthenticated: boolean,
): { toolOutput: Record<string, unknown>; card?: Record<string, unknown>; clientEffect?: Record<string, unknown> } {
  const facilitiesById = new Map(ctx.facilities.map((f) => [f.id, f]));

  const findFacility = (q: string): FacilitySnapshot | undefined => {
    const clean = q.trim().toLowerCase();
    return (
      ctx.facilities.find((f) => f.id === q) ||
      ctx.facilities.find((f) => f.code.toLowerCase() === clean) ||
      ctx.facilities.find((f) => matchesCountry(f, q))
    );
  };

  const findTrip = (q: string): TripSnapshot | undefined => {
    const clean = q.trim().toLowerCase();
    if (!clean) return undefined;
    return (
      ctx.shipmentTrips.find((t) => t.id.toLowerCase() === clean) ||
      ctx.shipmentTrips.find((t) => t.tripCode.toLowerCase() === clean) ||
      ctx.shipmentTrips.find((t) => t.tripCode.toLowerCase().includes(clean)) ||
      ctx.shipmentTrips.find((t) => {
        const fac = facilitiesById.get(t.facilityId);
        return (fac && matchesCountry(fac, clean)) || t.originCity.toLowerCase().includes(clean);
      })
    );
  };

  const toMmk = (amount: number, currency: CurrencyCode, snap?: number) => {
    if (currency === 'MMK') return Math.round(amount);
    const rate = snap && snap > 0 ? snap : effectiveFx(currency, ctx.settings);
    return Math.round(amount * rate);
  };

  if (name === 'get_upcoming_trips') {
    const country = typeof rawArgs.country === 'string' ? rawArgs.country.trim() : '';
    const maxResults = Math.min(8, Math.max(1, Number(rawArgs.maxResults) || 4));
    const now = Date.now();
    let trips = sortUpcomingTrips(ctx.shipmentTrips).filter((t) => {
      const eff = getEffectiveTripStatus(t);
      if (eff === 'departed' || eff === 'arrived') return false;
      const ms = new Date(t.departureDate).getTime();
      return Number.isNaN(ms) || ms > now - 24 * 60 * 60 * 1000;
    });
    if (country) {
      trips = trips.filter((t) => {
        const fac = facilitiesById.get(t.facilityId);
        return (
          (fac && matchesCountry(fac, country)) ||
          t.originCity.toLowerCase().includes(country.toLowerCase()) ||
          t.destinationCity.toLowerCase().includes(country.toLowerCase())
        );
      });
    }
    const selected = trips.slice(0, maxResults).map((t) => {
      const fac = facilitiesById.get(t.facilityId);
      const currency: CurrencyCode = fac?.currency || 'USD';
      const fx = effectiveFx(currency, ctx.settings, fac?.mmkFxRate);
      return {
        tripId: t.id,
        tripCode: t.tripCode,
        facilityId: t.facilityId,
        originCountry: fac?.country || t.originCity,
        originRegion: fac?.region || 'US',
        destinationCity: t.destinationCity,
        departureDate: t.departureDate,
        cutoffDate: t.cutoffDate,
        estimatedDurationDays: t.estimatedDurationDays,
        status: getEffectiveTripStatus(t),
        currency,
        mmkFxRate: fx,
        rateCardPreview: t.rateCard.slice(0, 3),
      };
    });
    return {
      toolOutput: { trips: selected, count: selected.length, filter: country || 'all' },
      card: {
        id: makeUid('trips'),
        type: 'trips',
        countryFilter: country || undefined,
        trips: selected,
      },
    };
  }

  if (name === 'get_facility_info') {
    const country = typeof rawArgs.country === 'string' ? rawArgs.country : '';
    const fac = findFacility(country);
    if (!fac) {
      return {
        toolOutput: {
          found: false,
          error: `No facility found matching "${country}".`,
          availableCountries: ctx.facilities.map((f) => f.country),
        },
      };
    }
    return {
      toolOutput: { found: true, facility: fac },
      card: { id: makeUid('fac'), type: 'facility', facility: fac },
    };
  }

  if (name === 'copy_warehouse_address') {
    const facId = typeof rawArgs.facilityId === 'string' ? rawArgs.facilityId : '';
    const fac = findFacility(facId);
    if (!fac) return { toolOutput: { found: false, error: `Facility "${facId}" not found.` } };
    return {
      toolOutput: { found: true, facilityId: fac.id, name: fac.name, address: fac.facilityAddress },
      card: { id: makeUid('copy'), type: 'copy_address', facility: fac },
    };
  }

  if (name === 'estimate_shipping_cost' || name === 'prepare_booking_draft') {
    const tripQuery = typeof rawArgs.tripId === 'string' ? rawArgs.tripId : '';
    const trip = findTrip(tripQuery);
    if (!trip) return { toolOutput: { ok: false, error: `Trip "${tripQuery}" not found.` } };
    const fac = facilitiesById.get(trip.facilityId);
    const currency: CurrencyCode = fac?.currency || 'USD';
    const fx = effectiveFx(currency, ctx.settings, fac?.mmkFxRate);
    const rawItems = Array.isArray(rawArgs.items) ? rawArgs.items.slice(0, MAX_LINE_ITEMS) : [];
    const lines = rawItems.map((entry, idx) => {
      const item = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
      const requestedType = typeof item.itemType === 'string' ? item.itemType.slice(0, 120) : '';
      const description = typeof item.description === 'string' ? item.description.trim().slice(0, 200) : '';
      const rateItem = findMatchingRateItem(trip.rateCard, requestedType);
      const qtyInput = Number(item.quantity);
      const wtInput = Number(item.weightKg);
      const rawQuantity =
        rateItem?.unit === 'kg'
          ? Math.max(0.1, Number.isFinite(wtInput) && wtInput > 0 ? wtInput : Number.isFinite(qtyInput) && qtyInput > 0 ? qtyInput : 1)
          : Math.max(1, Number.isFinite(qtyInput) && qtyInput > 0 ? Math.round(qtyInput) : 1);
      const quantity = Math.min(rawQuantity, MAX_ITEM_QUANTITY);
      const rate = rateItem?.rate ?? 0;
      const rawLine = quantity * rate;
      const lineTotal = roundForCurrency(
        rateItem?.minCharge ? Math.max(rawLine, rateItem.minCharge) : rawLine,
        currency,
      );
      return {
        id: `est-${idx}-${Date.now()}`,
        rateCardItemId: rateItem?.id || '',
        itemType: rateItem?.itemType || requestedType || 'General Cargo',
        unit: rateItem?.unit || 'kg',
        quantity: Number(quantity.toFixed(2)),
        unitRate: rate,
        minCharge: rateItem?.minCharge,
        lineTotal,
        description: description || undefined,
      };
    });

    if (!lines.length) {
      return { toolOutput: { ok: false, error: 'Please include at least one item.' } };
    }

    const subtotalAmount = roundForCurrency(lines.reduce((s, l) => s + l.lineTotal, 0), currency);
    const subtotalMmk = toMmk(subtotalAmount, currency, fx);
    const tierDiscountPercent = isAuthenticated ? (ctx.loyalty?.discountPercent ?? 0) : 0;
    const requestedPromo = typeof rawArgs.promoCode === 'string' ? rawArgs.promoCode.trim().toUpperCase() : '';
    let matchedPromo: PromoCodeSnapshot | null = null;
    let promoFeedback: string | undefined;

    if (requestedPromo) {
      const validation = validatePromoSnapshot({
        promoCodes: ctx.promoCodes ?? [],
        codeInput: requestedPromo,
        facilityId: trip.facilityId,
        subtotalMmk,
      });
      if (validation.valid) {
        matchedPromo = validation.promo;
      } else {
        promoFeedback = validation.reason;
      }
    }

    const discounted = calculateDiscountedTotals({
      subtotalAmount,
      currency,
      fxRateToMmk: fx,
      tierDiscountPercent,
      promo: matchedPromo,
    });

    if (name === 'estimate_shipping_cost') {
      return {
        toolOutput: {
          ok: true,
          tripCode: trip.tripCode,
          currency,
          fxToMmk: fx,
          items: lines,
          subtotalAmount: discounted.subtotalAmount,
          tierDiscountPercent: discounted.tierDiscountPercent,
          tierDiscountAmount: discounted.tierDiscountAmount,
          promoCodeUsed: discounted.promoCodeUsed,
          promoDiscountAmount: discounted.promoDiscountAmount,
          promoFeedback,
          totalAmount: discounted.finalTotalAmount,
          totalMmk: discounted.finalTotalMmk,
        },
        card: {
          id: makeUid('est'),
          type: 'estimate',
          tripId: trip.id,
          tripCode: trip.tripCode,
          originCity: fac?.country || trip.originCity,
          destinationCity: trip.destinationCity,
          currency,
          mmkFxRate: fx,
          items: lines,
          subtotalAmount: discounted.subtotalAmount,
          tierDiscountPercent: discounted.tierDiscountPercent,
          tierDiscountAmount: discounted.tierDiscountAmount,
          promoCodeUsed: discounted.promoCodeUsed,
          promoDiscountAmount: discounted.promoDiscountAmount,
          promoFeedback,
          totalAmount: discounted.finalTotalAmount,
          totalMmk: discounted.finalTotalMmk,
        },
      };
    }

    const effStatus = getEffectiveTripStatus(trip);
    if (effStatus === 'departed' || effStatus === 'arrived') {
      return { toolOutput: { ok: false, error: `Trip ${trip.tripCode} is already ${effStatus}.` } };
    }
    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        tripCode: trip.tripCode,
        currency,
        subtotalAmount: discounted.subtotalAmount,
        tierDiscountPercent: discounted.tierDiscountPercent,
        tierDiscountAmount: discounted.tierDiscountAmount,
        promoCodeUsed: discounted.promoCodeUsed,
        promoDiscountAmount: discounted.promoDiscountAmount,
        promoFeedback,
        totalAmount: discounted.finalTotalAmount,
        totalMmk: discounted.finalTotalMmk,
        itemCount: lines.length,
        isAuthenticated,
      },
      card: {
        id: makeUid('draft'),
        type: 'booking_draft',
        tripId: trip.id,
        facilityId: trip.facilityId,
        tripCode: trip.tripCode,
        originCity: fac?.country || trip.originCity,
        destinationCity: trip.destinationCity,
        departureDate: trip.departureDate,
        currency,
        mmkFxRate: fx,
        items: lines,
        subtotalAmount: discounted.subtotalAmount,
        tierDiscountPercent: discounted.tierDiscountPercent,
        tierDiscountAmount: discounted.tierDiscountAmount,
        promoCodeUsed: discounted.promoCodeUsed,
        promoDiscountAmount: discounted.promoDiscountAmount,
        promoFeedback,
        totalAmount: discounted.finalTotalAmount,
        totalMmk: discounted.finalTotalMmk,
        status: 'pending',
      },
    };
  }

  if (name === 'check_loyalty_and_promos') {
    const country = typeof rawArgs.country === 'string' ? rawArgs.country.trim() : '';
    const fac = country ? findFacility(country) : undefined;
    const rawOrderMmk = Number(rawArgs.orderAmountMmk);
    const subtotalMmk = Number.isFinite(rawOrderMmk) && rawOrderMmk > 0 ? Math.round(rawOrderMmk) : undefined;
    const requestedPromo = typeof rawArgs.promoCode === 'string' ? rawArgs.promoCode.trim().toUpperCase() : '';
    const allPromos = ctx.promoCodes ?? [];

    let checkedPromo:
      | {
          code: string;
          valid: boolean;
          reason?: string;
          description?: string;
          discountType?: 'percentage' | 'fixed_mmk';
          value?: number;
          facilityId?: string;
          facilityLabel?: string;
          minOrderMmk?: number;
          expiresAt?: string;
        }
      | undefined;

    if (requestedPromo) {
      const validation = validatePromoSnapshot({
        promoCodes: allPromos,
        codeInput: requestedPromo,
        facilityId: fac?.id,
        subtotalMmk,
      });
      const promoObj = validation.promo;
      const facLabel = promoObj
        ? promoObj.facilityId === 'ALL'
          ? 'All hubs'
          : facilitiesById.get(promoObj.facilityId)?.country || promoObj.facilityId
        : undefined;
      checkedPromo = validation.valid
        ? {
            code: validation.promo.code,
            valid: true,
            description: validation.promo.description,
            discountType: validation.promo.discountType,
            value: validation.promo.value,
            facilityId: validation.promo.facilityId,
            facilityLabel: facLabel,
            minOrderMmk: validation.promo.minOrderMmk,
            expiresAt: validation.promo.expiresAt,
          }
        : {
            code: validation.code || requestedPromo,
            valid: false,
            reason: validation.reason,
            description: promoObj?.description,
            discountType: promoObj?.discountType,
            value: promoObj?.value,
            facilityId: promoObj?.facilityId,
            facilityLabel: facLabel,
            minOrderMmk: promoObj?.minOrderMmk,
            expiresAt: promoObj?.expiresAt,
          };
    }

    const nowMs = Date.now();
    const activePromos = allPromos
      .filter((p) => {
        if (!p.isActive) return false;
        const exp = Date.parse(p.expiresAt);
        if (Number.isFinite(exp) && exp < nowMs) return false;
        if (p.maxUses > 0 && p.usedCount >= p.maxUses) return false;
        if (fac && p.facilityId !== 'ALL' && p.facilityId !== fac.id) return false;
        return true;
      })
      .map((p) => ({
        code: p.code,
        description: p.description,
        discountType: p.discountType,
        value: p.value,
        facilityId: p.facilityId,
        facilityLabel:
          p.facilityId === 'ALL'
            ? 'All hubs'
            : facilitiesById.get(p.facilityId)?.country || p.facilityId,
        minOrderMmk: p.minOrderMmk,
        expiresAt: p.expiresAt,
        remainingUses: p.maxUses > 0 ? Math.max(0, p.maxUses - p.usedCount) : null,
      }));

    const loyaltyInfo = ctx.loyalty ?? {
      points: 0,
      tier: 'Standard' as LoyaltyTierName,
      discountPercent: 0,
      nextTier: 'Silver' as LoyaltyTierName,
      pointsToNextTier: 50,
      progressPercent: 0,
      pointsPerDelivery: 10,
      tiers: [],
    };

    return {
      toolOutput: {
        ok: true,
        isAuthenticated,
        loyalty: loyaltyInfo,
        checkedPromo,
        activePromos,
      },
      card: {
        id: makeUid('loy'),
        type: 'loyalty_promo',
        points: loyaltyInfo.points,
        tier: loyaltyInfo.tier,
        discountPercent: loyaltyInfo.discountPercent,
        nextTier: loyaltyInfo.nextTier,
        pointsToNextTier: loyaltyInfo.pointsToNextTier,
        progressPercent: loyaltyInfo.progressPercent,
        pointsPerDelivery: loyaltyInfo.pointsPerDelivery,
        checkedPromo,
        activePromos,
      },
    };
  }

  if (name === 'track_my_packages') {
    if (!isAuthenticated) {
      return {
        toolOutput: { ok: false, authRequired: true },
        card: {
          id: makeUid('auth'),
          type: 'auth_required',
          reason: 'Sign in to view and track your packages.',
          targetTab: 'package',
        },
      };
    }
    const codeFilter = typeof rawArgs.trackingCode === 'string' ? rawArgs.trackingCode.trim().toLowerCase() : '';
    const statusFilter =
      typeof rawArgs.statusFilter === 'string' && VALID_PACKAGE_STATUSES.has(rawArgs.statusFilter as PackageStatus)
        ? (rawArgs.statusFilter as PackageStatus)
        : undefined;
    let matches = [...ctx.currentUserBookings].sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime(),
    );
    if (codeFilter) matches = matches.filter((b) => b.trackingCode.toLowerCase().includes(codeFilter));
    if (statusFilter) matches = matches.filter((b) => b.status === statusFilter);
    const cards = matches.slice(0, 6).map((b) => ({
      bookingId: b.id,
      trackingCode: b.trackingCode,
      status: b.status,
      currency: b.currency,
      totalAmount: b.totalAmount,
      totalMmkSnapshot: b.totalMmkSnapshot,
      pricingConfirmed: b.pricingConfirmed,
      latestEvent: b.timeline[b.timeline.length - 1] || null,
      itemSummary: b.items.map((i) => `${i.quantity} ${i.unit} ${i.itemType}`).join(', '),
    }));
    return {
      toolOutput: { ok: true, count: cards.length, packages: cards },
      card: { id: makeUid('track'), type: 'tracking', packages: cards },
    };
  }

  if (name === 'edit_my_booking_draft') {
    if (!isAuthenticated) {
      return {
        toolOutput: { ok: false, authRequired: true },
        card: {
          id: makeUid('auth'),
          type: 'auth_required',
          reason: 'Sign in to edit your booking draft.',
          targetTab: 'package',
        },
      };
    }
    const bookingQuery = typeof rawArgs.bookingId === 'string' ? rawArgs.bookingId.trim().toLowerCase() : '';
    const booking = ctx.currentUserBookings.find(
      (b) => b.id.toLowerCase() === bookingQuery || b.trackingCode.toLowerCase() === bookingQuery,
    );
    if (!booking) return { toolOutput: { ok: false, error: 'Booking not found.' } };
    if (booking.status !== 'booked') {
      return { toolOutput: { ok: false, error: `Booking ${booking.trackingCode} is already ${booking.status}.` } };
    }
    const rawUpdates = rawArgs.updates && typeof rawArgs.updates === 'object' ? (rawArgs.updates as Record<string, unknown>) : {};
    const updates: Record<string, unknown> = {};
    if (typeof rawUpdates.action === 'string') updates.action = rawUpdates.action;
    if (typeof rawUpdates.itemType === 'string') updates.itemType = rawUpdates.itemType.slice(0, 100);
    if (typeof rawUpdates.description === 'string') updates.description = rawUpdates.description.slice(0, 200);
    if (Number.isFinite(Number(rawUpdates.quantity)) && Number(rawUpdates.quantity) > 0) {
      updates.quantity = Math.min(MAX_ITEM_QUANTITY, Number(rawUpdates.quantity));
    }
    if (Number.isFinite(Number(rawUpdates.weightKg)) && Number(rawUpdates.weightKg) > 0) {
      updates.weightKg = Math.min(MAX_ITEM_QUANTITY, Number(rawUpdates.weightKg));
    }
    if (typeof rawUpdates.deliveryNotes === 'string') updates.deliveryNotes = rawUpdates.deliveryNotes.trim().slice(0, 600);
    return {
      toolOutput: { ok: true, requiresConfirmation: true, bookingId: booking.id, trackingCode: booking.trackingCode, updates },
      card: {
        id: makeUid('edit'),
        type: 'edit_booking_confirm',
        bookingId: booking.id,
        trackingCode: booking.trackingCode,
        updates,
        status: 'pending',
      },
    };
  }

  if (name === 'update_preferences') {
    const patch: { showMmkEquivalent?: boolean; displayCurrency?: 'NATIVE' | CurrencyCode } = {};
    if (typeof rawArgs.showMmkEquivalent === 'boolean') patch.showMmkEquivalent = rawArgs.showMmkEquivalent;
    if (typeof rawArgs.displayCurrency === 'string') {
      const upper = rawArgs.displayCurrency.toUpperCase();
      if (upper === 'NATIVE' || VALID_CURRENCIES.has(upper as CurrencyCode)) {
        patch.displayCurrency = upper as 'NATIVE' | CurrencyCode;
      }
    }
    return {
      toolOutput: { ok: true, applied: patch },
      clientEffect: { type: 'update_preferences', patch },
      card: { id: makeUid('pref'), type: 'preferences_updated', patch },
    };
  }

  if (name === 'navigate_to_tab') {
    const rawTab = typeof rawArgs.tab === 'string' ? rawArgs.tab.toLowerCase() : 'home';
    const tab = VALID_TABS.has(rawTab) ? rawTab : 'home';
    if (tab === 'admin' && userRole !== 'admin') {
      return { toolOutput: { ok: false, error: 'Admin console is restricted to administrator accounts.' } };
    }
    if ((tab === 'package' || tab === 'profile') && !isAuthenticated) {
      return {
        toolOutput: { ok: false, authRequired: true, tab },
        card: {
          id: makeUid('auth'),
          type: 'auth_required',
          reason: `Sign in to open ${tab === 'package' ? 'My Packages' : 'Profile'}.`,
          targetTab: tab,
        },
      };
    }
    return {
      toolOutput: { ok: true, navigatedTo: tab },
      clientEffect: { type: 'navigate_to_tab', tab },
      card: { id: makeUid('nav'), type: 'navigation', tab },
    };
  }

  // ===================== STRICTLY ROLE-GATED ADMIN TOOLS =====================
  if (!name.startsWith('admin_')) {
    return { toolOutput: { ok: false, error: `Unknown tool: ${name}` } };
  }
  if (userRole !== 'admin') {
    return { toolOutput: { ok: false, error: 'Forbidden: administrator role required.' } };
  }

  const invoices = ctx.adminOps?.invoices ?? [];
  const payments = ctx.adminOps?.payments ?? [];
  const expenses = ctx.adminOps?.expenses ?? [];
  const shifts = ctx.adminOps?.shifts ?? [];
  const customers = ctx.adminOps?.customers ?? [];
  const tripsById = new Map(ctx.shipmentTrips.map((t) => [t.id, t]));

  if (name === 'admin_get_ops_briefing') {
    let bookedCount = 0;
    let receivedCount = 0;
    let inTransitCount = 0;
    let readyForPickupCount = 0;
    let deliveredCount = 0;
    for (const b of ctx.currentUserBookings) {
      if (b.status === 'booked') bookedCount += 1;
      else if (b.status === 'received') receivedCount += 1;
      else if (b.status === 'in_transit') inTransitCount += 1;
      else if (b.status === 'ready_for_pickup') readyForPickupCount += 1;
      else if (b.status === 'delivered') deliveredCount += 1;
    }

    let unpaidInvoiceCount = 0;
    let totalArMmk = 0;
    for (const inv of invoices) {
      if ((inv.status === 'unpaid' || inv.status === 'partial') && inv.balanceDue > 0) {
        unpaidInvoiceCount += 1;
        totalArMmk += toMmk(inv.balanceDue, inv.currency, inv.mmkFxRateSnapshot);
      }
    }
    const totalCollectedMmk = payments.reduce(
      (s, p) => s + (p.isRefund ? -Math.abs(p.amountMmkSnapshot) : Math.abs(p.amountMmkSnapshot)),
      0,
    );
    const totalExpensesMmk = expenses.reduce((s, e) => s + Math.abs(e.amountMmkSnapshot), 0);
    const openShifts = shifts.filter((s) => s.status === 'open');

    const dispatchReadyTrips = ctx.shipmentTrips
      .map((t) => {
        const eff = getEffectiveTripStatus(t);
        if (eff === 'departed' || eff === 'arrived') return null;
        const rec = ctx.currentUserBookings.filter((b) => b.tripId === t.id && b.status === 'received').length;
        return rec > 0 ? { tripId: t.id, tripCode: t.tripCode, receivedCount: rec, status: eff } : null;
      })
      .filter((v): v is NonNullable<typeof v> => v !== null)
      .slice(0, 6);

    const arriveReadyTrips = ctx.shipmentTrips
      .map((t) => {
        if (t.status !== 'departed') return null;
        const tr = ctx.currentUserBookings.filter((b) => b.tripId === t.id && b.status === 'in_transit').length;
        return tr > 0 ? { tripId: t.id, tripCode: t.tripCode, inTransitCount: tr } : null;
      })
      .filter((v): v is NonNullable<typeof v> => v !== null)
      .slice(0, 6);

    const summary = {
      totalBookings: ctx.currentUserBookings.length,
      bookedCount,
      receivedCount,
      inTransitCount,
      readyForPickupCount,
      deliveredCount,
      unpaidInvoiceCount,
      totalArMmk: Math.round(totalArMmk),
      totalExpensesMmk: Math.round(totalExpensesMmk),
      totalCollectedMmk: Math.round(totalCollectedMmk),
      netCashMmk: Math.round(totalCollectedMmk - totalExpensesMmk),
      openShiftCount: openShifts.length,
      dispatchReadyTrips,
      arriveReadyTrips,
    };

    return {
      toolOutput: { ok: true, ...summary, fxRates: ctx.settings.fxToMmk },
      card: { id: makeUid('adm-brief'), type: 'admin_ops_briefing', ...summary },
    };
  }

  if (name === 'admin_search_records') {
    const q = typeof rawArgs.query === 'string' ? rawArgs.query.trim().toLowerCase() : '';
    const bStatus =
      typeof rawArgs.bookingStatus === 'string' && VALID_PACKAGE_STATUSES.has(rawArgs.bookingStatus as PackageStatus)
        ? (rawArgs.bookingStatus as PackageStatus)
        : undefined;
    const iStatus =
      typeof rawArgs.invoiceStatus === 'string' ? rawArgs.invoiceStatus.trim().toLowerCase() : undefined;

    let matchingBookings = [...ctx.currentUserBookings].sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime(),
    );
    if (bStatus) matchingBookings = matchingBookings.filter((b) => b.status === bStatus);
    if (q) {
      matchingBookings = matchingBookings.filter(
        (b) =>
          b.trackingCode.toLowerCase().includes(q) ||
          b.recipientName.toLowerCase().includes(q) ||
          b.recipientPhone.toLowerCase().includes(q) ||
          (b.deliveryNotes || '').toLowerCase().includes(q) ||
          (b.adminNotes || '').toLowerCase().includes(q) ||
          (tripsById.get(b.tripId)?.tripCode || '').toLowerCase().includes(q),
      );
    }

    let matchingInvoices = [...invoices].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    if (iStatus) matchingInvoices = matchingInvoices.filter((i) => i.status === iStatus);
    if (q) {
      matchingInvoices = matchingInvoices.filter(
        (i) =>
          i.invoiceNumber.toLowerCase().includes(q) ||
          i.trackingCode.toLowerCase().includes(q) ||
          i.customerName.toLowerCase().includes(q) ||
          i.customerPhone.toLowerCase().includes(q),
      );
    }

    const matchingCustomers = q
      ? customers
          .filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              c.phone.toLowerCase().includes(q) ||
              c.email.toLowerCase().includes(q),
          )
          .slice(0, 6)
      : [];

    const bookingRows = matchingBookings.slice(0, 8).map((b) => ({
      bookingId: b.id,
      trackingCode: b.trackingCode,
      recipientName: b.recipientName,
      recipientPhone: b.recipientPhone,
      status: b.status,
      currency: b.currency,
      totalAmount: b.totalAmount,
      paymentStatus: b.paymentStatus,
      tripCode: tripsById.get(b.tripId)?.tripCode,
    }));

    const invoiceRows = matchingInvoices.slice(0, 8).map((i) => ({
      invoiceId: i.id,
      invoiceNumber: i.invoiceNumber,
      trackingCode: i.trackingCode,
      customerName: i.customerName,
      currency: i.currency,
      grandTotal: i.grandTotal,
      balanceDue: i.balanceDue,
      status: i.status,
    }));

    return {
      toolOutput: {
        ok: true,
        query: q || 'all',
        bookings: bookingRows,
        invoices: invoiceRows,
        customers: matchingCustomers,
      },
      card: {
        id: makeUid('adm-rec'),
        type: 'admin_records',
        query: q || bStatus || iStatus || 'all',
        bookings: bookingRows,
        invoices: invoiceRows,
      },
    };
  }

  if (name === 'admin_update_package_status') {
    const trackingCode = typeof rawArgs.trackingCode === 'string' ? rawArgs.trackingCode.trim().toLowerCase() : '';
    const newStatus =
      typeof rawArgs.newStatus === 'string' && VALID_PACKAGE_STATUSES.has(rawArgs.newStatus as PackageStatus)
        ? (rawArgs.newStatus as PackageStatus)
        : undefined;
    const note = typeof rawArgs.note === 'string' ? rawArgs.note.trim().slice(0, 300) : '';
    const wt = Number(rawArgs.confirmedWeightKg);
    const confirmedWeightKg = Number.isFinite(wt) && wt > 0 && wt <= MAX_ITEM_QUANTITY ? Number(wt.toFixed(2)) : undefined;
    const posStage =
      typeof rawArgs.posStage === 'string' && VALID_POS_STAGES.has(rawArgs.posStage as PosIntakeStage)
        ? (rawArgs.posStage as PosIntakeStage)
        : undefined;

    const booking =
      ctx.currentUserBookings.find((b) => b.trackingCode.toLowerCase() === trackingCode) ||
      ctx.currentUserBookings.find((b) => b.trackingCode.toLowerCase().includes(trackingCode));

    if (!booking || !newStatus) {
      return {
        toolOutput: {
          ok: false,
          error: !booking ? `Package "${rawArgs.trackingCode}" not found.` : 'Invalid target status.',
        },
      };
    }

    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        trackingCode: booking.trackingCode,
        currentStatus: booking.status,
        newStatus,
        confirmedWeightKg,
        posStage,
      },
      card: {
        id: makeUid('adm-status'),
        type: 'admin_status_confirm',
        bookingId: booking.id,
        trackingCode: booking.trackingCode,
        currentStatus: booking.status,
        newStatus,
        confirmedWeightKg,
        posStage,
        note: note || undefined,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_bulk_dispatch_trip') {
    const trip = findTrip(typeof rawArgs.tripId === 'string' ? rawArgs.tripId : '');
    if (!trip) return { toolOutput: { ok: false, error: `Trip "${rawArgs.tripId}" not found.` } };
    const effStatus = getEffectiveTripStatus(trip);
    if (effStatus === 'departed' || effStatus === 'arrived') {
      return { toolOutput: { ok: false, error: `Trip ${trip.tripCode} is already ${effStatus}.` } };
    }
    const receivedCount = ctx.currentUserBookings.filter((b) => b.tripId === trip.id && b.status === 'received').length;
    const bookedCount = ctx.currentUserBookings.filter((b) => b.tripId === trip.id && b.status === 'booked').length;
    return {
      toolOutput: { ok: true, requiresConfirmation: true, tripId: trip.id, tripCode: trip.tripCode, receivedCount, bookedCount },
      card: {
        id: makeUid('adm-disp'),
        type: 'admin_bulk_dispatch_confirm',
        tripId: trip.id,
        tripCode: trip.tripCode,
        receivedCount,
        bookedCount,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_bulk_arrive_trip') {
    const trip = findTrip(typeof rawArgs.tripId === 'string' ? rawArgs.tripId : '');
    if (!trip) return { toolOutput: { ok: false, error: `Trip "${rawArgs.tripId}" not found.` } };
    if (trip.status === 'arrived') {
      return { toolOutput: { ok: false, error: `Trip ${trip.tripCode} is already marked arrived.` } };
    }
    const inTransitCount = ctx.currentUserBookings.filter((b) => b.tripId === trip.id && b.status === 'in_transit').length;
    const otherCount = ctx.currentUserBookings.filter(
      (b) => b.tripId === trip.id && (b.status === 'booked' || b.status === 'received'),
    ).length;
    return {
      toolOutput: { ok: true, requiresConfirmation: true, tripId: trip.id, tripCode: trip.tripCode, inTransitCount, otherCount },
      card: {
        id: makeUid('adm-arr'),
        type: 'admin_bulk_arrive_confirm',
        tripId: trip.id,
        tripCode: trip.tripCode,
        inTransitCount,
        otherCount,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_update_fx_rates') {
    const rawUpdates = Array.isArray(rawArgs.updates) ? rawArgs.updates.slice(0, 7) : [];
    const seen = new Set<NonMmkCurrency>();
    const updates: Array<{ currency: NonMmkCurrency; currentRate: number; newRate: number }> = [];
    for (const entry of rawUpdates) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const code = String(obj.currency || '').trim().toUpperCase() as NonMmkCurrency;
      const rate = Number(obj.newRate);
      if (!NON_MMK_CURRENCIES.has(code) || seen.has(code)) continue;
      if (!Number.isFinite(rate) || rate <= 0 || rate > MAX_FX_RATE) continue;
      seen.add(code);
      updates.push({
        currency: code,
        currentRate: ctx.settings.fxToMmk[code] ?? DEFAULT_FX_TO_MMK[code] ?? 1,
        newRate: Number(rate.toFixed(4)),
      });
    }
    if (!updates.length) {
      return { toolOutput: { ok: false, error: 'Provide at least one valid non-MMK currency and positive MMK rate.' } };
    }
    return {
      toolOutput: { ok: true, requiresConfirmation: true, updates },
      card: {
        id: makeUid('adm-fx'),
        type: 'admin_fx_update_confirm',
        updates,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_record_payment') {
    const ref = typeof rawArgs.invoiceRef === 'string' ? rawArgs.invoiceRef.trim().toLowerCase() : '';
    const methodRaw = typeof rawArgs.method === 'string' ? rawArgs.method.trim().toLowerCase() : '';
    if (!VALID_PAYMENT_METHODS.has(methodRaw as PaymentMethodSingle)) {
      return { toolOutput: { ok: false, error: 'Invalid payment method. Use cash, bank_transfer, card, or mobile_wallet.' } };
    }
    const invoice =
      invoices.find((i) => i.invoiceNumber.toLowerCase() === ref) ||
      invoices.find((i) => i.trackingCode.toLowerCase() === ref) ||
      invoices.find((i) => i.invoiceNumber.toLowerCase().includes(ref) || i.trackingCode.toLowerCase().includes(ref)) ||
      invoices.find((i) => i.customerName.toLowerCase().includes(ref) && (i.status === 'unpaid' || i.status === 'partial')) ||
      invoices.find((i) => i.customerName.toLowerCase().includes(ref));

    if (!invoice) {
      return { toolOutput: { ok: false, error: `No invoice found matching "${rawArgs.invoiceRef}". Try searching first.` } };
    }
    const isRefund = Boolean(rawArgs.isRefund);
    const requestedAmt = Number(rawArgs.amount);
    const amount = Number.isFinite(requestedAmt) && requestedAmt > 0 && requestedAmt <= MAX_MONEY_AMOUNT
      ? roundForCurrency(requestedAmt, invoice.currency)
      : roundForCurrency(Math.max(0, invoice.balanceDue), invoice.currency);

    if (amount <= 0) {
      return { toolOutput: { ok: false, error: `Invoice ${invoice.invoiceNumber} has 0 balance due; specify a positive amount.` } };
    }

    const referenceNumber = typeof rawArgs.referenceNumber === 'string' ? rawArgs.referenceNumber.trim().slice(0, 80) : undefined;
    const notes = typeof rawArgs.notes === 'string' ? rawArgs.notes.trim().slice(0, 300) : undefined;

    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        invoiceNumber: invoice.invoiceNumber,
        trackingCode: invoice.trackingCode,
        customerName: invoice.customerName,
        currency: invoice.currency,
        currentBalanceDue: invoice.balanceDue,
        amount,
        overpaymentWarning: !isRefund && amount > invoice.balanceDue,
        method: methodRaw,
        isRefund,
      },
      card: {
        id: makeUid('adm-pay'),
        type: 'admin_payment_confirm',
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        trackingCode: invoice.trackingCode,
        customerName: invoice.customerName,
        currency: invoice.currency,
        currentBalanceDue: invoice.balanceDue,
        amount,
        method: methodRaw as PaymentMethodSingle,
        referenceNumber: referenceNumber || undefined,
        isRefund,
        notes: notes || undefined,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_log_expense') {
    const category = typeof rawArgs.category === 'string' ? rawArgs.category.trim().toLowerCase() : '';
    if (!VALID_EXPENSE_CATEGORIES.has(category as ExpenseCategory)) {
      return { toolOutput: { ok: false, error: 'Invalid expense category.' } };
    }
    const currencyRaw = typeof rawArgs.currency === 'string' ? rawArgs.currency.trim().toUpperCase() : 'MMK';
    const currency: CurrencyCode = VALID_CURRENCIES.has(currencyRaw as CurrencyCode)
      ? (currencyRaw as CurrencyCode)
      : 'MMK';
    const rawAmount = Number(rawArgs.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0 || rawAmount > MAX_MONEY_AMOUNT) {
      return { toolOutput: { ok: false, error: 'Expense amount must be a positive number.' } };
    }
    const amount = roundForCurrency(rawAmount, currency);
    const description = typeof rawArgs.description === 'string' ? rawArgs.description.trim().slice(0, 200) : '';
    if (!description) return { toolOutput: { ok: false, error: 'Expense description is required.' } };

    const trip = typeof rawArgs.tripCode === 'string' && rawArgs.tripCode.trim()
      ? findTrip(rawArgs.tripCode)
      : undefined;
    const openShift = rawArgs.linkToActiveShift
      ? shifts.find((s) => s.status === 'open' && s.currency === currency) || shifts.find((s) => s.status === 'open')
      : undefined;

    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        category,
        description,
        amount,
        currency,
        tripCode: trip?.tripCode,
        linkedShift: openShift?.registerName,
      },
      card: {
        id: makeUid('adm-exp'),
        type: 'admin_expense_confirm',
        category: category as ExpenseCategory,
        description,
        amount,
        currency,
        tripId: trip?.id,
        tripCode: trip?.tripCode,
        vendor: typeof rawArgs.vendor === 'string' ? rawArgs.vendor.trim().slice(0, 120) || undefined : undefined,
        referenceNumber:
          typeof rawArgs.referenceNumber === 'string' ? rawArgs.referenceNumber.trim().slice(0, 80) || undefined : undefined,
        shiftId: openShift?.id,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_manage_cash_shift') {
    const action = rawArgs.action === 'close' ? 'close' : 'open';
    const notes = typeof rawArgs.notes === 'string' ? rawArgs.notes.trim().slice(0, 300) : undefined;

    if (action === 'open') {
      const currencyRaw = typeof rawArgs.currency === 'string' ? rawArgs.currency.trim().toUpperCase() : 'MMK';
      const currency: CurrencyCode = VALID_CURRENCIES.has(currencyRaw as CurrencyCode)
        ? (currencyRaw as CurrencyCode)
        : 'MMK';
      const rawFloat = Number(rawArgs.openingFloat);
      const openingFloat = Number.isFinite(rawFloat) && rawFloat >= 0 && rawFloat <= MAX_MONEY_AMOUNT
        ? roundForCurrency(rawFloat, currency)
        : 0;
      const registerName =
        typeof rawArgs.registerName === 'string' && rawArgs.registerName.trim()
          ? rawArgs.registerName.trim().slice(0, 60)
          : 'Main Counter';

      return {
        toolOutput: { ok: true, requiresConfirmation: true, action: 'open', registerName, currency, openingFloat },
        card: {
          id: makeUid('adm-shift'),
          type: 'admin_shift_confirm',
          action: 'open',
          registerName,
          currency,
          openingFloat,
          notes,
          status: 'pending',
        },
      };
    }

    const reqShiftId = typeof rawArgs.shiftId === 'string' ? rawArgs.shiftId.trim() : '';
    const targetShift = reqShiftId
      ? shifts.find((s) => s.id === reqShiftId && s.status === 'open')
      : shifts.find((s) => s.status === 'open');
    if (!targetShift) {
      return { toolOutput: { ok: false, error: 'There is no open cash shift to close right now.' } };
    }
    const expectedClosingCash = roundForCurrency(
      targetShift.openingFloat + targetShift.cashCollected - targetShift.cashRefunds - targetShift.pettyCashTotal,
      targetShift.currency,
    );
    const rawActual = Number(rawArgs.actualClosingCash);
    const actualClosingCash = Number.isFinite(rawActual) && rawActual >= 0 && rawActual <= MAX_MONEY_AMOUNT
      ? roundForCurrency(rawActual, targetShift.currency)
      : expectedClosingCash;

    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        action: 'close',
        shiftId: targetShift.id,
        registerName: targetShift.registerName,
        currency: targetShift.currency,
        expectedClosingCash,
        actualClosingCash,
        variance: roundForCurrency(actualClosingCash - expectedClosingCash, targetShift.currency),
      },
      card: {
        id: makeUid('adm-shift'),
        type: 'admin_shift_confirm',
        action: 'close',
        shiftId: targetShift.id,
        registerName: targetShift.registerName,
        currency: targetShift.currency,
        expectedClosingCash,
        actualClosingCash,
        notes,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_upsert_trip') {
    const mode = rawArgs.mode === 'update' ? 'update' : 'create';
    const rawRates = Array.isArray(rawArgs.rateUpdates) ? rawArgs.rateUpdates.slice(0, 12) : [];

    if (mode === 'update') {
      const existing = findTrip(typeof rawArgs.tripRef === 'string' ? rawArgs.tripRef : '');
      if (!existing) {
        return { toolOutput: { ok: false, error: `Trip "${rawArgs.tripRef}" not found to update.` } };
      }
      const nextDeparture = safeIsoDate(rawArgs.departureDate) ?? existing.departureDate;
      const nextCutoff = safeIsoDate(rawArgs.cutoffDate) ?? (rawArgs.departureDate ? computeDefaultCutoff(nextDeparture) : existing.cutoffDate);
      const nextStatus =
        typeof rawArgs.tripStatus === 'string' && VALID_TRIP_STATUSES.has(rawArgs.tripStatus as TripStatus)
          ? (rawArgs.tripStatus as TripStatus)
          : existing.status;
      const nextRateCard: RateCardItem[] = existing.rateCard.map((r) => ({ ...r }));
      for (const entry of rawRates) {
        if (!entry || typeof entry !== 'object') continue;
        const o = entry as Record<string, unknown>;
        const itemType = typeof o.itemType === 'string' ? o.itemType.trim().slice(0, 80) : '';
        const rate = Number(o.rate);
        if (!itemType || !Number.isFinite(rate) || rate < 0 || rate > MAX_MONEY_AMOUNT) continue;
        const idx = nextRateCard.findIndex((r) => r.itemType.toLowerCase() === itemType.toLowerCase());
        const unit: 'kg' | 'piece' | 'box' =
          o.unit === 'piece' || o.unit === 'box' ? o.unit : idx >= 0 ? nextRateCard[idx].unit : 'kg';
        const minCharge = Number.isFinite(Number(o.minCharge)) && Number(o.minCharge) >= 0 ? Number(o.minCharge) : undefined;
        if (idx >= 0) {
          nextRateCard[idx] = { ...nextRateCard[idx], rate, unit, minCharge: minCharge ?? nextRateCard[idx].minCharge };
        } else {
          nextRateCard.push({ id: makeUid('rate'), itemType, unit, rate, minCharge });
        }
      }
      return {
        toolOutput: { ok: true, requiresConfirmation: true, mode: 'update', tripCode: existing.tripCode, nextDeparture, nextCutoff, nextStatus },
        card: {
          id: makeUid('adm-trip'),
          type: 'admin_trip_confirm',
          mode: 'update',
          tripId: existing.id,
          tripCode: existing.tripCode,
          facilityId: existing.facilityId,
          originCity: existing.originCity,
          destinationCity: typeof rawArgs.destinationCity === 'string' && rawArgs.destinationCity.trim()
            ? rawArgs.destinationCity.trim().slice(0, 60)
            : existing.destinationCity,
          departureDate: nextDeparture,
          cutoffDate: nextCutoff,
          estimatedDurationDays: typeof rawArgs.estimatedDurationDays === 'string' && rawArgs.estimatedDurationDays.trim()
            ? rawArgs.estimatedDurationDays.trim().slice(0, 40)
            : existing.estimatedDurationDays,
          tripStatus: nextStatus,
          rateCard: nextRateCard,
          status: 'pending',
        },
      };
    }

    const fac = findFacility(typeof rawArgs.facilityCountryOrCode === 'string' ? rawArgs.facilityCountryOrCode : '');
    if (!fac) {
      return { toolOutput: { ok: false, error: 'Specify a valid hub country or code to create a trip.' } };
    }
    const departureDate = safeIsoDate(rawArgs.departureDate) ?? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const cutoffDate = safeIsoDate(rawArgs.cutoffDate) ?? computeDefaultCutoff(departureDate);
    const dateSlug = departureDate.slice(2, 10).replace(/-/g, '');
    const prefix = fac.code.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'X') || 'TRP';
    const existingCount = ctx.shipmentTrips.filter((t) => t.tripCode.startsWith(`${prefix}-${dateSlug}`)).length;
    const tripCode =
      typeof rawArgs.tripCode === 'string' && rawArgs.tripCode.trim()
        ? rawArgs.tripCode.trim().toUpperCase().slice(0, 32)
        : `${prefix}-${dateSlug}-${String(existingCount + 1).padStart(2, '0')}`;

    const refTrip = ctx.shipmentTrips.find((t) => t.facilityId === fac.id);
    const rateCard: RateCardItem[] =
      rawRates.length > 0
        ? rawRates
            .map((entry): RateCardItem | null => {
              const o = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {};
              const itemType = typeof o.itemType === 'string' ? o.itemType.trim().slice(0, 80) : '';
              const rate = Number(o.rate);
              if (!itemType || !Number.isFinite(rate) || rate < 0) return null;
              const unit: 'kg' | 'piece' | 'box' = o.unit === 'piece' || o.unit === 'box' ? o.unit : 'kg';
              const minCharge = Number.isFinite(Number(o.minCharge)) && Number(o.minCharge) >= 0 ? Number(o.minCharge) : undefined;
              return { id: makeUid('rate'), itemType, unit, rate, ...(minCharge !== undefined ? { minCharge } : {}) };
            })
            .filter((v): v is RateCardItem => v !== null)
        : refTrip?.rateCard.map((r) => ({ ...r, id: makeUid('rate') })) ?? [
            { id: makeUid('rate'), itemType: 'General Cargo', unit: 'kg', rate: fac.currency === 'MMK' ? 15000 : 10 },
          ];

    return {
      toolOutput: { ok: true, requiresConfirmation: true, mode: 'create', tripCode, originCity: fac.city, departureDate, cutoffDate },
      card: {
        id: makeUid('adm-trip'),
        type: 'admin_trip_confirm',
        mode: 'create',
        tripCode,
        facilityId: fac.id,
        originCity: fac.city,
        destinationCity: typeof rawArgs.destinationCity === 'string' && rawArgs.destinationCity.trim()
          ? rawArgs.destinationCity.trim().slice(0, 60)
          : 'Myanmar',
        departureDate,
        cutoffDate,
        estimatedDurationDays: typeof rawArgs.estimatedDurationDays === 'string' && rawArgs.estimatedDurationDays.trim()
          ? rawArgs.estimatedDurationDays.trim().slice(0, 40)
          : '3–5 days',
        tripStatus:
          typeof rawArgs.tripStatus === 'string' && VALID_TRIP_STATUSES.has(rawArgs.tripStatus as TripStatus)
            ? (rawArgs.tripStatus as TripStatus)
            : 'scheduled',
        rateCard,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_open_proxy_booking') {
    const trip = typeof rawArgs.tripRef === 'string' && rawArgs.tripRef.trim() ? findTrip(rawArgs.tripRef) : undefined;
    return {
      toolOutput: { ok: true, tripId: trip?.id, tripCode: trip?.tripCode },
      card: {
        id: makeUid('adm-proxy'),
        type: 'admin_open_proxy',
        tripId: trip?.id,
        tripCode: trip?.tripCode,
        reason: typeof rawArgs.reason === 'string' ? rawArgs.reason.trim().slice(0, 140) : undefined,
      },
    };
  }

  if (name === 'admin_navigate_section') {
    const sectionRaw = typeof rawArgs.section === 'string' ? rawArgs.section.toLowerCase() : 'overview';
    const section: AdminSection = VALID_ADMIN_SECTIONS.has(sectionRaw as AdminSection)
      ? (sectionRaw as AdminSection)
      : 'overview';
    const bookingSearch =
      typeof rawArgs.bookingSearch === 'string' && rawArgs.bookingSearch.trim()
        ? rawArgs.bookingSearch.trim().slice(0, 80)
        : undefined;
    return {
      toolOutput: { ok: true, section, bookingSearch },
      clientEffect: { type: 'admin_navigate', section, bookingSearch },
      card: { id: makeUid('adm-nav'), type: 'admin_navigation', section, bookingSearch },
    };
  }

  if (name === 'admin_draft_customer_message') {
    const messageText = typeof rawArgs.messageText === 'string' ? rawArgs.messageText.trim().slice(0, 1500) : '';
    if (!messageText) return { toolOutput: { ok: false, error: 'Message text is required.' } };
    const chRaw = typeof rawArgs.channel === 'string' ? rawArgs.channel.toLowerCase() : 'viber';
    const channel = VALID_CHANNELS.has(chRaw) ? chRaw : 'viber';
    return {
      toolOutput: { ok: true, channel, readyToCopy: true },
      card: {
        id: makeUid('adm-msg'),
        type: 'admin_message_draft',
        title: typeof rawArgs.title === 'string' && rawArgs.title.trim() ? rawArgs.title.trim().slice(0, 80) : 'Customer Message Slip',
        channel,
        trackingCode: typeof rawArgs.trackingCode === 'string' ? rawArgs.trackingCode.trim().slice(0, 40) : undefined,
        recipientName: typeof rawArgs.recipientName === 'string' ? rawArgs.recipientName.trim().slice(0, 80) : undefined,
        messageText,
      },
    };
  }

  return { toolOutput: { ok: false, error: `Unknown admin tool: ${name}` } };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isOriginAllowed(req)) {
    return res.status(403).json({
      error: 'Cross-origin request rejected.',
      code: 'FORBIDDEN_ORIGIN',
    });
  }

  const limit = checkRateLimit(getClientIp(req));
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    return res.status(429).json({
      error: 'Too many requests. Please wait a moment before sending another message.',
      code: 'RATE_LIMITED',
    });
  }

  const apiKey = typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : undefined;
  if (!apiKey) {
    return res.status(503).json({
      error: 'DropSwift AI is not configured yet (missing GEMINI_API_KEY on the server).',
      code: 'MISSING_API_KEY',
    });
  }

  let body: Record<string, unknown>;
  try {
    body =
      typeof req.body === 'string'
        ? (JSON.parse(req.body) as Record<string, unknown>)
        : req.body && typeof req.body === 'object'
          ? (req.body as Record<string, unknown>)
          : {};
  } catch {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }

  const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE_CHARS) : '';
  if (!message) {
    return res.status(400).json({ error: 'Message is required.' });
  }

  const isAuthenticated = Boolean(body.isAuthenticated);
  const rawRole = typeof body.userRole === 'string' ? body.userRole : 'guest';
  const userRole: 'guest' | 'user' | 'admin' = !isAuthenticated
    ? 'guest'
    : rawRole === 'admin'
      ? 'admin'
      : 'user';

  const history = normalizeHistory(body.history);
  const appContext = normalizeContext(body.appContext, userRole);

  const isPureGreeting = (text: string): boolean => {
    const clean = text
      .trim()
      .toLowerCase()
      .replace(/[!?.,~😊👋🙏✨]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return (
      /^(?:hi+|hello+|hey+|yo+|sup|mingalarpar|mingalabar)(?:\s+(?:there|bro|sis|friend|team|dropswift|ai|bot|how\s+are\s+you|how'?s\s+it\s+going|what'?s\s+up))?$/.test(clean) ||
      /^(good\s+(morning|afternoon|evening|day)|how\s+are\s+you|what'?s\s+up|thanks?|thank\s+you)$/.test(clean) ||
      /^(မင်္ဂလာပါ|ဟိုင်း|ဟဲလို|နေကောင်းလား|ကျေးဇူး|ကျေးဇူးတင်ပါတယ်)$/.test(clean)
    );
  };

  const allowTools = !isPureGreeting(message);
  const tools = allowTools ? buildToolDeclarations(userRole) : [];
  const systemInstruction = buildSystemInstruction(appContext, userRole, isAuthenticated);
  const thinkingLevel = userRole === 'admin' && allowTools ? 'medium' : 'minimal';

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const actionCards: Array<Record<string, unknown>> = [];
  const clientEffects: Array<Record<string, unknown>> = [];
  const toolNamesUsed: string[] = [];
  const isDev = typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';

  try {
    const initialInput = [
      ...history.map((h) => ({
        type: h.role === 'user' ? ('user_input' as const) : ('model_output' as const),
        content: [{ type: 'text' as const, text: h.content }],
      })),
      {
        type: 'user_input' as const,
        content: [{ type: 'text' as const, text: message }],
      },
    ];

    let conversationInput: unknown[] = [...initialInput];
    let lastOutputText = '';
    const maxRounds = userRole === 'admin' ? MAX_TOOL_ROUNDS : 1;

    for (let round = 0; round <= maxRounds; round += 1) {
      const turn = await ai.interactions.create({
        model: 'gemini-helium',
        input: conversationInput as never,
        system_instruction: systemInstruction,
        ...(tools.length > 0 ? { tools: tools as never } : {}),
        generation_config: { thinking_level: thinkingLevel },
        store: false,
      });

      if (turn.output_text?.trim()) {
        lastOutputText = turn.output_text.trim();
      }

      const functionCalls = (turn.steps ?? []).filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call',
      );

      if (functionCalls.length === 0 || round === maxRounds) {
        break;
      }

      const resultSteps = functionCalls.map((call) => {
        toolNamesUsed.push(call.name);
        const args =
          call.arguments && typeof call.arguments === 'object'
            ? (call.arguments as Record<string, unknown>)
            : {};
        const exec = executeTool(call.name, args, appContext, userRole, isAuthenticated);
        if (exec.card) actionCards.push(exec.card);
        if (exec.clientEffect) clientEffects.push(exec.clientEffect);
        return {
          type: 'function_result' as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(exec.toolOutput),
        };
      });

      conversationInput = [
        ...conversationInput,
        ...(turn.steps ?? []),
        ...resultSteps,
      ];
    }

    if (isDev) {
      console.info('[DropSwift AI api/chat]', {
        model: 'gemini-helium',
        thinkingLevel,
        historyTurns: history.length,
        toolsCalled: toolNamesUsed,
        userRole,
      });
    }

    return res.status(200).json({
      reply: lastOutputText || (actionCards.length > 0 ? 'Ready below — please review and confirm.' : 'How can I help with DropSwift operations?'),
      actionCards,
      clientEffects,
      toolNamesUsed,
      source: 'gemini',
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status)
        : 0;
    console.error('[api/chat] Gemini interaction failed:', rawMsg);

    if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(rawMsg)) {
      return res.status(502).json({
        error: 'The server GEMINI_API_KEY is invalid or lacks permission. Please verify it in your deployment settings.',
        code: 'INVALID_API_KEY',
      });
    }
    if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMsg)) {
      return res.status(429).json({
        error: 'DropSwift AI hit a temporary rate limit. Please wait a moment and try again.',
        code: 'RATE_LIMITED',
      });
    }
    return res.status(502).json({
      error: 'Unable to reach DropSwift AI right now. Please try again in a moment.',
      code: 'UPSTREAM_AI_ERROR',
    });
  }
}
