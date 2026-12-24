import type {
  AppDataState,
  CurrencyCode,
  Facility,
  PackageBooking,
  PackageItem,
  PackageStatus,
  RateCardItem,
  RegionCode,
  ShipmentTrip,
  TripStatus,
  UserAccount,
} from '../types/domain';
import {
  calculateBookingTotals,
  calculatePackageItemLineTotal,
  isTripClosed,
  resolveEffectiveTripStatus,
  sortTripsByNearestDeparture,
} from '../utils/cargoLogic';
import { formatMoney, getEffectiveFxRate } from '../utils/currency';

export const AI_SESSION_STORAGE_KEY = 'dropswift_ai_chat_history_v1';
export const AI_PENDING_DRAFT_KEY = 'dropswift_ai_pending_draft_v1';
export const AI_MAX_HISTORY = 10;

export type AiUserRole = 'guest' | 'user' | 'admin';
export type AiTabTarget = 'home' | 'package' | 'profile' | 'admin';

export interface AiTripPreview {
  tripId: string;
  tripCode: string;
  facilityId: string;
  originCountry: string;
  originRegion: RegionCode;
  destinationCity: string;
  departureDate: string;
  cutoffDate: string;
  estimatedDurationDays: string;
  status: TripStatus;
  currency: CurrencyCode;
  mmkFxRate: number;
  rateCardPreview: RateCardItem[];
}

export interface AiDraftItem {
  id: string;
  rateCardItemId: string;
  itemType: string;
  unit: 'kg' | 'piece' | 'box';
  quantity: number;
  unitRate: number;
  minCharge?: number;
  lineTotal: number;
  description?: string;
}

export interface AiBookingDraftCard {
  id: string;
  type: 'booking_draft';
  tripId: string;
  facilityId: string;
  tripCode: string;
  originCity: string;
  destinationCity: string;
  departureDate: string;
  currency: CurrencyCode;
  mmkFxRate: number;
  items: AiDraftItem[];
  totalAmount: number;
  totalMmk: number;
  status: 'pending' | 'confirmed' | 'opened_in_form' | 'cancelled';
  createdTrackingCode?: string;
}

export interface AiEstimateCard {
  id: string;
  type: 'estimate';
  tripId: string;
  tripCode: string;
  originCity: string;
  destinationCity: string;
  currency: CurrencyCode;
  mmkFxRate: number;
  items: AiDraftItem[];
  totalAmount: number;
  totalMmk: number;
}

export interface AiFacilityCard {
  id: string;
  type: 'facility' | 'copy_address';
  facility: Facility;
}

export interface AiTripsCard {
  id: string;
  type: 'trips';
  countryFilter?: string;
  trips: AiTripPreview[];
}

export interface AiTrackingPackageSummary {
  bookingId: string;
  trackingCode: string;
  status: PackageStatus;
  currency: CurrencyCode;
  totalAmount: number;
  totalMmkSnapshot: number;
  pricingConfirmed: boolean;
  latestEvent: PackageBooking['timeline'][number] | null;
  itemSummary: string;
}

export interface AiTrackingCard {
  id: string;
  type: 'tracking';
  packages: AiTrackingPackageSummary[];
}

export interface AiEditBookingUpdates {
  action?: 'add' | 'update' | 'remove' | 'replace';
  itemType?: string;
  description?: string;
  quantity?: number;
  weightKg?: number;
  deliveryNotes?: string;
}

export interface AiEditBookingCard {
  id: string;
  type: 'edit_booking_confirm';
  bookingId: string;
  trackingCode: string;
  updates: AiEditBookingUpdates;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiPreferencesCard {
  id: string;
  type: 'preferences_updated';
  patch: {
    showMmkEquivalent?: boolean;
    displayCurrency?: 'NATIVE' | CurrencyCode;
  };
}

export interface AiNavigationCard {
  id: string;
  type: 'navigation';
  tab: AiTabTarget;
}

export interface AiAuthRequiredCard {
  id: string;
  type: 'auth_required';
  reason: string;
  targetTab?: AiTabTarget;
}

export interface AiAdminStatusCard {
  id: string;
  type: 'admin_status_confirm';
  bookingId: string;
  trackingCode: string;
  currentStatus: PackageStatus;
  newStatus: PackageStatus;
  note?: string;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiAdminBulkDispatchCard {
  id: string;
  type: 'admin_bulk_dispatch_confirm';
  tripId: string;
  tripCode: string;
  receivedCount: number;
  bookedCount: number;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export type AiActionCard =
  | AiTripsCard
  | AiFacilityCard
  | AiEstimateCard
  | AiBookingDraftCard
  | AiTrackingCard
  | AiEditBookingCard
  | AiPreferencesCard
  | AiNavigationCard
  | AiAuthRequiredCard
  | AiAdminStatusCard
  | AiAdminBulkDispatchCard;

export type AiClientEffect =
  | {
      type: 'update_preferences';
      patch: { showMmkEquivalent?: boolean; displayCurrency?: 'NATIVE' | CurrencyCode };
    }
  | {
      type: 'navigate_to_tab';
      tab: AiTabTarget;
    };

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  actionCards?: AiActionCard[];
  toolNamesUsed?: string[];
  source?: 'gemini' | 'local';
  isError?: boolean;
}

export interface AiAssistantContextSnapshot {
  facilities: Facility[];
  shipmentTrips: ShipmentTrip[];
  currentUserBookings: PackageBooking[];
  settings: {
    showMmkEquivalent: boolean;
    displayCurrency: 'NATIVE' | CurrencyCode;
    fxToMmk: Record<string, number>;
    language: 'en' | 'my';
  };
}

export interface AiChatRequest {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  appContext: AiAssistantContextSnapshot;
  userRole: AiUserRole;
  isAuthenticated: boolean;
}

export interface AiChatResponse {
  reply: string;
  actionCards: AiActionCard[];
  clientEffects: AiClientEffect[];
  toolNamesUsed: string[];
  source: 'gemini' | 'local';
}

export const BURMESE_REGEX = /[\u1000-\u109F]/;

export function isBurmeseText(text: string): boolean {
  return BURMESE_REGEX.test(text);
}

const REGION_KEYWORDS: Record<RegionCode, string[]> = {
  TH: ['thailand', 'thai', 'bangkok', 'bkk', 'ထိုင်း', 'ဘန်ကောက်'],
  SG: ['singapore', 'sg', 'စင်ကာပူ'],
  JP: ['japan', 'japanese', 'tokyo', 'osaka', 'jp', 'ဂျပန်', 'တိုကျို'],
  KR: ['korea', 'korean', 'south korea', 'seoul', 'kr', 'ကိုရီးယား', 'ဆိုးလ်'],
  CN: ['china', 'chinese', 'guangzhou', 'shenzhen', 'taobao', 'cn', 'တရုတ်'],
  US: ['united states', 'usa', 'america', 'american', 'los angeles', 'new york', 'amazon', 'us', 'အမေရိကန်'],
  EU: ['europe', 'european', 'eu', 'germany', 'uk', 'london', 'france', 'ဥရောပ'],
  MM: ['myanmar', 'burma', 'yangon', 'mandalay', 'mm', 'မြန်မာ', 'ရန်ကုန်', 'မန္တလေး'],
};

const VALID_CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'JPY', 'KRW', 'SGD', 'CNY', 'THB', 'MMK'];

export function buildAiAppContext(
  state: AppDataState,
  currentUser: UserAccount | null,
): AiAssistantContextSnapshot {
  const isAdmin = currentUser?.role === 'admin';
  const sortedTrips = sortTripsByNearestDeparture(state.trips);
  const visibleBookings = currentUser
    ? isAdmin
      ? state.bookings
      : state.bookings.filter((b) => b.userId === currentUser.id)
    : [];

  return {
    facilities: state.facilities,
    shipmentTrips: sortedTrips,
    currentUserBookings: visibleBookings,
    settings: {
      showMmkEquivalent: state.settings.showMmkEquivalent,
      displayCurrency: state.settings.displayCurrency,
      fxToMmk: { ...state.settings.customFxToMmk, MMK: 1 },
      language: state.settings.language,
    },
  };
}

export function trimAiHistory(
  messages: AiChatMessage[],
  maxMessages: number = AI_MAX_HISTORY,
): Array<{ role: 'user' | 'assistant'; content: string }> {
  return messages
    .filter((m) => !m.isError && m.content.trim().length > 0)
    .slice(-maxMessages)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 1200),
    }));
}

export function detectToolStatusLabel(message: string, lang: 'en' | 'my' = 'en'): string {
  const my = isBurmeseText(message) || lang === 'my';
  const q = message.toLowerCase();
  if (/dispatch|bulk|depart|ပို့ထုတ်/.test(q)) {
    return my ? 'လေယာဉ်ခရီးစဉ် အချက်အလက် စစ်ဆေးနေပါသည်...' : 'Checking trip dispatch queue...';
  }
  if (/status|mark as|update.*package|ds-|tr-/.test(q)) {
    return my ? 'ပါဆယ်အခြေအနေ စစ်ဆေးနေပါသည်...' : 'Checking package record...';
  }
  if (/track|my package|where is|parcel status|ပါဆယ်.*လမ်းကြောင်း|ခြေရာခံ/.test(q)) {
    return my ? 'သင့်ပါဆယ်များကို ရှာဖွေနေပါသည်...' : 'Looking up your packages...';
  }
  if (/book|ship|send|draft|order|ဘွတ်ကင်|ပို့ချင်|မှာချင်/.test(q)) {
    return my ? 'ဘွတ်ကင်မူကြမ်း ပြင်ဆင်နေပါသည်...' : 'Preparing your booking draft...';
  }
  if (/cost|price|rate|estimate|fee|how much|kg|ဈေးနှုန်း|တွက်ပေး|ဘယ်လောက်/.test(q)) {
    return my ? 'ပို့ဆောင်ခ တွက်ချက်နေပါသည်...' : 'Calculating shipping estimate...';
  }
  if (/address|warehouse|hub|pickup|viber|whatsapp|phone|contact|လိပ်စာ|ဂိုဒေါင်|ဖုန်း/.test(q)) {
    return my ? 'ဂိုဒေါင်လိပ်စာနှင့် ဆက်သွယ်ရန် ရှာနေပါသည်...' : 'Looking up warehouse details...';
  }
  if (/mmk|currency|usd|thb|sgd|jpy|krw|eur|cny|ငွေကြေး|ကျပ်/.test(q)) {
    return my ? 'ငွေကြေးပြသမှု ပြောင်းလဲနေပါသည်...' : 'Updating display preference...';
  }
  if (/trip|schedule|flight|departure|upcoming|ခရီးစဉ်|လေယာဉ်|ထွက်မည့်/.test(q)) {
    return my ? 'ထွက်ခွာမည့် ခရီးစဉ်များ စစ်ဆေးနေပါသည်...' : 'Checking upcoming trips...';
  }
  return my ? 'DropSwift AI စဉ်းစားနေပါသည်...' : 'DropSwift AI is thinking...';
}

function findMentionedFacility(text: string, facilities: Facility[]): Facility | undefined {
  const q = text.toLowerCase();
  for (const fac of facilities) {
    if (
      q.includes(fac.country.toLowerCase()) ||
      q.includes(fac.city.toLowerCase()) ||
      q.includes(fac.name.toLowerCase())
    ) {
      return fac;
    }
    const keywords = REGION_KEYWORDS[fac.region] || [];
    if (keywords.some((kw) => {
      if (kw.length <= 2) {
        return new RegExp(`\\b${kw}\\b`, 'i').test(q);
      }
      return q.includes(kw);
    })) {
      return fac;
    }
  }
  return undefined;
}

function findMentionedTrip(
  text: string,
  trips: ShipmentTrip[],
  facilities: Facility[],
): ShipmentTrip | undefined {
  const q = text.toLowerCase();
  const codeMatch = trips.find((t) => q.includes(t.tripCode.toLowerCase()));
  if (codeMatch) return codeMatch;

  const openTrips = sortTripsByNearestDeparture(
    trips.filter((t) => !isTripClosed(resolveEffectiveTripStatus(t))),
  );
  const fac = findMentionedFacility(text, facilities);
  if (fac) {
    const byFac = openTrips.find((t) => t.facilityId === fac.id);
    if (byFac) return byFac;
    return trips.find((t) => t.facilityId === fac.id);
  }
  return openTrips[0] || trips[0];
}

function extractWeightKg(text: string): number {
  const match = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|kilos|kilogram|ကီလို)/i);
  if (match) {
    const n = parseFloat(match[1]);
    if (Number.isFinite(n) && n > 0) return Math.min(500, n);
  }
  return 1;
}

function extractQuantity(text: string): number {
  const kgMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|ကီလို)/i);
  if (kgMatch) return parseFloat(kgMatch[1]);
  const pcsMatch = text.match(/(\d+)\s*(?:pcs|pc|piece|pieces|box|boxes|item|items|pair|pairs|ခု|ထုပ်|ဗူး)/i);
  if (pcsMatch) return Math.max(1, parseInt(pcsMatch[1], 10));
  return 1;
}

function extractDescription(text: string): string {
  const cleaned = text
    .replace(/^(please\s+)?(book|ship|send|prepare booking|estimate|calculate|cost for|draft|i want to ship)\s+/i, '')
    .replace(/\b(to|from)\s+(myanmar|yangon|mandalay|thailand|bangkok|singapore|japan|korea|china|us|usa|europe|mm|th|sg|jp|kr|cn|eu)\b/gi, '')
    .replace(/\b\d+(?:\.\d+)?\s*(?:kg|kgs|kilo|kilos|pcs|pc|piece|pieces|box|boxes)\b/gi, '')
    .replace(/^(?:a|an|the|my|some)\s+/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (/^(parcel|package|item|order|booking|shipment|cargo|box|thing|goods)$/i.test(cleaned)) {
    return '';
  }
  return cleaned.length > 2 && cleaned.length <= 60 ? cleaned : '';
}

function buildRateEstimateLines(
  trip: ShipmentTrip,
  facility: Facility | undefined,
  text: string,
  fxToMmk: Record<string, number>,
): { items: AiDraftItem[]; totalAmount: number; totalMmk: number; currency: CurrencyCode; fx: number } {
  const currency: CurrencyCode = facility?.currency || 'USD';
  const fx = getEffectiveFxRate(
    currency,
    fxToMmk as Record<Exclude<CurrencyCode, 'MMK'>, number>,
    facility?.mmkFxRate,
  );
  const q = text.toLowerCase();
  const matchedRate =
    trip.rateCard.find((r) => q.includes(r.itemType.toLowerCase())) ||
    trip.rateCard.find((r) =>
      r.itemType
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length > 3 && q.includes(w)),
    ) ||
    trip.rateCard[0];

  const weightKg = extractWeightKg(text);
  const qtyRaw = extractQuantity(text);
  const description = extractDescription(text);

  const safeRate: RateCardItem = matchedRate || {
    id: 'general',
    itemType: 'General Cargo',
    unit: 'kg',
    rate: 10,
  };
  const quantity = safeRate.unit === 'kg' ? weightKg : Math.max(1, Math.round(qtyRaw));
  const lineTotal = calculatePackageItemLineTotal(safeRate, quantity);
  const item: AiDraftItem = {
    id: `ai-item-${Date.now()}`,
    rateCardItemId: safeRate.id,
    itemType: safeRate.itemType,
    unit: safeRate.unit,
    quantity: Number(quantity.toFixed(2)),
    unitRate: safeRate.rate,
    minCharge: safeRate.minCharge,
    lineTotal,
    description: description || undefined,
  };

  const totals = calculateBookingTotals([item], currency, fx);
  return {
    items: [item],
    totalAmount: totals.totalAmount,
    totalMmk: totals.totalMmkSnapshot,
    currency,
    fx,
  };
}

function buildTripPreviews(
  trips: ShipmentTrip[],
  facilities: Facility[],
  fxToMmk: Record<string, number>,
  countryFilter?: string,
  maxResults: number = 4,
): AiTripPreview[] {
  const facMap = new Map(facilities.map((f) => [f.id, f]));
  const now = Date.now();
  let open = sortTripsByNearestDeparture(trips).filter((t) => {
    const eff = resolveEffectiveTripStatus(t, now);
    if (isTripClosed(eff)) return false;
    const ms = new Date(t.departureDate).getTime();
    return Number.isNaN(ms) || ms > now - 24 * 60 * 60 * 1000;
  });

  if (countryFilter) {
    const targetFac = findMentionedFacility(countryFilter, facilities);
    const q = countryFilter.toLowerCase();
    open = open.filter(
      (t) =>
        (targetFac && t.facilityId === targetFac.id) ||
        t.originCity.toLowerCase().includes(q) ||
        t.destinationCity.toLowerCase().includes(q),
    );
  }

  return open.slice(0, maxResults).map((t) => {
    const fac = facMap.get(t.facilityId);
    const currency: CurrencyCode = fac?.currency || 'USD';
    const fx = getEffectiveFxRate(
      currency,
      fxToMmk as Record<Exclude<CurrencyCode, 'MMK'>, number>,
      fac?.mmkFxRate,
    );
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
      status: resolveEffectiveTripStatus(t, now),
      currency,
      mmkFxRate: fx,
      rateCardPreview: t.rateCard.slice(0, 3),
    };
  });
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Deterministic local fallback assistant used when `/api/chat` is unreachable
 * in local Vite preview/dev (so all tools, Burmese/English replies, and inline
 * confirmation cards remain fully interactive and testable without exposing keys).
 */
export function runLocalAiAssistantFallback(req: AiChatRequest): AiChatResponse {
  const { message, appContext, userRole, isAuthenticated } = req;
  const q = message.trim().toLowerCase();
  const useMy = isBurmeseText(message) || appContext.settings.language === 'my';
  const facilities = appContext.facilities;
  const trips = appContext.shipmentTrips;
  const bookings = appContext.currentUserBookings;
  const fx = appContext.settings.fxToMmk;
  const facMap = new Map(facilities.map((f) => [f.id, f]));

  // 1. Admin-only: bulk dispatch trip
  if (
    userRole === 'admin' &&
    /bulk\s*dispatch|dispatch\s+trip|depart\s+trip|ပို့ထုတ်/.test(q)
  ) {
    const trip = findMentionedTrip(message, trips, facilities);
    if (!trip) {
      return {
        reply: useMy
          ? 'ပို့ထုတ်ရန် ခရီးစဉ် မတွေ့ပါ။'
          : 'I could not find a matching trip to dispatch.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['admin_bulk_dispatch_trip'],
        source: 'local',
      };
    }
    const eff = resolveEffectiveTripStatus(trip);
    if (isTripClosed(eff)) {
      return {
        reply: useMy
          ? `${trip.tripCode} သည် ${eff} ဖြစ်ပြီးသား ဖြစ်ပါသည်။`
          : `Trip ${trip.tripCode} is already ${eff}. Please pick an open trip.`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['admin_bulk_dispatch_trip'],
        source: 'local',
      };
    }
    const receivedCount = bookings.filter((b) => b.tripId === trip.id && b.status === 'received').length;
    const bookedCount = bookings.filter((b) => b.tripId === trip.id && b.status === 'booked').length;
    return {
      reply: useMy
        ? `${trip.tripCode} ကို Departed ပြောင်းရန်နှင့် Received ပါဆယ် ${receivedCount} ခုကို In Transit သို့ပြောင်းရန် အောက်ပါကတ်တွင် အတည်ပြုပါ။`
        : `Ready to bulk dispatch **${trip.tripCode}** (${receivedCount} received package${receivedCount === 1 ? '' : 's'} will move to In Transit). Review and tap Confirm below.`,
      actionCards: [
        {
          id: makeId('adm-disp'),
          type: 'admin_bulk_dispatch_confirm',
          tripId: trip.id,
          tripCode: trip.tripCode,
          receivedCount,
          bookedCount,
          status: 'pending',
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['admin_bulk_dispatch_trip'],
      source: 'local',
    };
  }

  // 2. Admin-only: update package status
  if (
    userRole === 'admin' &&
    /(mark|update|change|set).*(received|in_transit|in transit|ready|delivered|booked)/.test(q)
  ) {
    const codeMatch = bookings.find((b) => q.includes(b.trackingCode.toLowerCase()));
    const statusMap: Array<[RegExp, PackageStatus]> = [
      [/ready_for_pickup|ready for pickup|ready/, 'ready_for_pickup'],
      [/in_transit|in transit|transit/, 'in_transit'],
      [/delivered|checked out|check out/, 'delivered'],
      [/received/, 'received'],
      [/booked/, 'booked'],
    ];
    const nextStatus = statusMap.find(([re]) => re.test(q))?.[1] || 'received';
    if (!codeMatch) {
      return {
        reply: useMy
          ? 'အခြေအနေပြောင်းလိုသော Tracking Code အတိအကျ ထည့်ပေးပါ (ဥပမာ DS-...)။'
          : 'Please include the exact tracking code of the package you want to update.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['admin_update_package_status'],
        source: 'local',
      };
    }
    return {
      reply: useMy
        ? `${codeMatch.trackingCode} ကို ${nextStatus} သို့ပြောင်းရန် အောက်ပါကတ်တွင် အတည်ပြုပါ။`
        : `Please confirm updating **${codeMatch.trackingCode}** from ${codeMatch.status} to **${nextStatus}**.`,
      actionCards: [
        {
          id: makeId('adm-status'),
          type: 'admin_status_confirm',
          bookingId: codeMatch.id,
          trackingCode: codeMatch.trackingCode,
          currentStatus: codeMatch.status,
          newStatus: nextStatus,
          note: `Updated via DropSwift AI`,
          status: 'pending',
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['admin_update_package_status'],
      source: 'local',
    };
  }

  // Block explicit admin requests for non-admins
  if (userRole !== 'admin' && /bulk\s*dispatch|open\s+admin|admin\s+dashboard|admin\s+console/.test(q)) {
    return {
      reply: useMy
        ? 'Admin လုပ်ဆောင်ချက်များသည် Administrator အကောင့်များအတွက်သာ အသုံးပြုနိုင်ပါသည်။'
        : 'Admin tools and the Admin Console are restricted to administrator accounts.',
      actionCards: [],
      clientEffects: [],
      toolNamesUsed: ['navigate_to_tab'],
      source: 'local',
    };
  }

  // 3. Preference toggles (MMK equivalent / display currency)
  if (/mmk|kyat|ကျပ်|show.*price.*in|hide.*mmk|native currency|switch currency|display currency/.test(q)) {
    const requestedCur = VALID_CURRENCIES.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(q));
    const hideMmk = /\b(hide|off|disable|remove)\b.*mmk/.test(q);
    const showNative = /\bnative\b/.test(q);
    const patch: { showMmkEquivalent?: boolean; displayCurrency?: 'NATIVE' | CurrencyCode } = {};

    if (hideMmk) {
      patch.showMmkEquivalent = false;
    } else if (showNative) {
      patch.displayCurrency = 'NATIVE';
      patch.showMmkEquivalent = true;
    } else if (/in\s+mmk|mmk\s+only|prices?\s+in\s+mmk|ကျပ်.*ပြ/.test(q)) {
      patch.displayCurrency = 'MMK';
      patch.showMmkEquivalent = true;
    } else if (requestedCur && requestedCur !== 'MMK') {
      patch.displayCurrency = requestedCur;
    } else {
      patch.showMmkEquivalent = true;
    }

    return {
      reply: useMy
        ? 'ဈေးနှုန်းပြသမှု ဆက်တင်ကို ပြောင်းလဲပေးလိုက်ပါပြီ။'
        : patch.displayCurrency
          ? `Done! Switched display currency to **${patch.displayCurrency}**${patch.showMmkEquivalent ? ' with MMK equivalents enabled' : ''}.`
          : `Done! MMK equivalent prices are now **${patch.showMmkEquivalent ? 'shown' : 'hidden'}**.`,
      actionCards: [{ id: makeId('pref'), type: 'preferences_updated', patch }],
      clientEffects: [{ type: 'update_preferences', patch }],
      toolNamesUsed: ['update_preferences'],
      source: 'local',
    };
  }

  // 4. Navigation requests
  if (/^(go to|open|take me to|show|navigate)\s+(home|departures|package|packages|my packages|profile|admin)/.test(q)) {
    let tab: AiTabTarget = 'home';
    if (/admin/.test(q)) tab = 'admin';
    else if (/profile|account/.test(q)) tab = 'profile';
    else if (/package/.test(q)) tab = 'package';

    if ((tab === 'package' || tab === 'profile') && !isAuthenticated) {
      return {
        reply: useMy
          ? 'ထိုစာမျက်နှာကို ဖွင့်ရန် ကျေးဇူးပြု၍ အကောင့်ဝင်ပေးပါ။'
          : `Please sign in first to open **${tab === 'package' ? 'My Packages' : 'Profile'}**.`,
        actionCards: [
          {
            id: makeId('auth'),
            type: 'auth_required',
            reason: `Sign in to open ${tab === 'package' ? 'My Packages' : 'Profile'}.`,
            targetTab: tab,
          },
        ],
        clientEffects: [],
        toolNamesUsed: ['navigate_to_tab'],
        source: 'local',
      };
    }

    return {
      reply: useMy
        ? `${tab} စာမျက်နှာသို့ ပို့ဆောင်ပေးလိုက်ပါပြီ။`
        : `Navigating you to **${tab === 'package' ? 'My Packages' : tab.charAt(0).toUpperCase() + tab.slice(1)}**.`,
      actionCards: [{ id: makeId('nav'), type: 'navigation', tab }],
      clientEffects: [{ type: 'navigate_to_tab', tab }],
      toolNamesUsed: ['navigate_to_tab'],
      source: 'local',
    };
  }

  // 5. Edit booking draft
  if (/(edit|change|add.*to|remove.*from).*(booking|order|draft)/.test(q)) {
    if (!isAuthenticated) {
      return {
        reply: useMy
          ? 'ဘွတ်ကင်ပြင်ဆင်ရန် ကျေးဇူးပြု၍ အကောင့်ဝင်ပေးပါ။'
          : 'Please sign in first so I can help edit your booking draft.',
        actionCards: [
          {
            id: makeId('auth'),
            type: 'auth_required',
            reason: 'Sign in to edit your booking draft.',
            targetTab: 'package',
          },
        ],
        clientEffects: [],
        toolNamesUsed: ['edit_my_booking_draft'],
        source: 'local',
      };
    }
    const editable = bookings.find(
      (b) => b.status === 'booked' && (q.includes(b.trackingCode.toLowerCase()) || true),
    );
    const exactCode = bookings.find((b) => q.includes(b.trackingCode.toLowerCase()));
    const target = exactCode || editable;
    if (!target) {
      return {
        reply: useMy
          ? 'ပြင်ဆင်နိုင်သော Booked အခြေအနေ ပါဆယ် မရှိသေးပါ။'
          : 'You have no bookings in **Booked** status available to edit right now.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['edit_my_booking_draft'],
        source: 'local',
      };
    }
    if (target.status !== 'booked') {
      return {
        reply: useMy
          ? `${target.trackingCode} သည် ${target.status} ဖြစ်ပြီးသားဖြစ်၍ ပြင်ဆင်၍မရပါ။`
          : `Booking **${target.trackingCode}** is already **${target.status}** and can no longer be edited.`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['edit_my_booking_draft'],
        source: 'local',
      };
    }
    const updates: AiEditBookingUpdates = {
      action: /remove|delete/.test(q) ? 'remove' : 'add',
      quantity: extractQuantity(message),
      weightKg: extractWeightKg(message),
      description: extractDescription(message) || 'Updated parcel item',
    };
    return {
      reply: useMy
        ? `${target.trackingCode} ကို ပြင်ဆင်ရန် အောက်ပါကတ်တွင် စစ်ဆေးပြီး အတည်ပြုပါ။`
        : `I prepared an edit confirmation for **${target.trackingCode}**. Review and confirm below to apply changes.`,
      actionCards: [
        {
          id: makeId('edit'),
          type: 'edit_booking_confirm',
          bookingId: target.id,
          trackingCode: target.trackingCode,
          updates,
          status: 'pending',
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['edit_my_booking_draft'],
      source: 'local',
    };
  }

  // 6. Track my packages
  if (/track|my package|my parcel|where is|status|ပါဆယ်|ခြေရာခံ|ဘယ်ရောက်/.test(q)) {
    if (!isAuthenticated) {
      return {
        reply: useMy
          ? 'သင့်ပါဆယ်များကို စစ်ဆေးရန် ကျေးဇူးပြု၍ အကောင့်ဝင်ပေးပါ။'
          : 'Please sign in to view and track your packages.',
        actionCards: [
          {
            id: makeId('auth'),
            type: 'auth_required',
            reason: 'Sign in to track your packages.',
            targetTab: 'package',
          },
        ],
        clientEffects: [],
        toolNamesUsed: ['track_my_packages'],
        source: 'local',
      };
    }
    const codeMatch = q.match(/[a-z]{2,4}-\d{6}-\d{2,3}/i)?.[0]?.toLowerCase();
    const statusFilter = (
      ['booked', 'received', 'in_transit', 'ready_for_pickup', 'delivered'] as PackageStatus[]
    ).find((s) => q.includes(s.replace(/_/g, ' ')) || q.includes(s));

    let matches = [...bookings].sort(
      (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime(),
    );
    if (codeMatch) matches = matches.filter((b) => b.trackingCode.toLowerCase().includes(codeMatch));
    if (statusFilter) matches = matches.filter((b) => b.status === statusFilter);

    const summaries: AiTrackingPackageSummary[] = matches.slice(0, 6).map((b) => ({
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
      reply: summaries.length
        ? useMy
          ? `သင့်ပါဆယ် ${summaries.length} ခု တွေ့ရှိပါသည်။ အသေးစိတ်ကြည့်ရန် "View Details" ကို နှိပ်ပါ။`
          : `Found **${summaries.length}** matching package${summaries.length === 1 ? '' : 's'}. Tap **View Details** on any card to open its full timeline.`
        : useMy
          ? 'ကိုက်ညီသော ပါဆယ် မတွေ့ရှိပါ။ ခရီးစဉ်အသစ်တစ်ခု ဘွတ်ကင်လုပ်ချင်ပါသလား။'
          : 'No matching packages yet. Would you like to check upcoming trips or book a parcel?',
      actionCards: [{ id: makeId('track'), type: 'tracking', packages: summaries }],
      clientEffects: [],
      toolNamesUsed: ['track_my_packages'],
      source: 'local',
    };
  }

  // 7. Copy warehouse address / facility info
  if (/copy.*address|warehouse|facility|hub|pickup|viber|whatsapp|phone|contact|လိပ်စာ|ဂိုဒေါင်|ဖုန်း/.test(q)) {
    const fac = findMentionedFacility(message, facilities) || facilities[0];
    if (!fac) {
      return {
        reply: useMy
          ? 'ဂိုဒေါင်အချက်အလက် မရှိသေးပါ။'
          : 'No hub facilities are loaded yet.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['get_facility_info'],
        source: 'local',
      };
    }
    const isCopy = /copy|ကူးယူ/.test(q);
    return {
      reply: useMy
        ? `${fac.country} (${fac.name}) ဂိုဒေါင်လိပ်စာနှင့် ဆက်သွယ်ရန်အချက်အလက်များ ဖြစ်ပါသည်။`
        : `Here is our **${fac.country}** warehouse address and contact desk (${fac.name}). Tap **Copy Address** to paste directly at checkout.`,
      actionCards: [
        {
          id: makeId(isCopy ? 'copy' : 'fac'),
          type: isCopy ? 'copy_address' : 'facility',
          facility: fac,
        },
      ],
      clientEffects: [],
      toolNamesUsed: [isCopy ? 'copy_warehouse_address' : 'get_facility_info'],
      source: 'local',
    };
  }

  // 8. Prepare booking draft
  if (/book|ship|send|draft|create booking|prepare booking|ဘွတ်ကင်|ပို့ချင်|မှာချင်/.test(q)) {
    const trip = findMentionedTrip(message, trips, facilities);
    if (!trip || isTripClosed(resolveEffectiveTripStatus(trip))) {
      const upcoming = buildTripPreviews(trips, facilities, fx, undefined, 4);
      return {
        reply: useMy
          ? 'ဘွတ်ကင်တင်ရန် အောက်ပါ ဖွင့်ထားသော ခရီးစဉ်တစ်ခုကို ရွေးပေးပါ။'
          : 'Pick one of our open upcoming trips below to start a booking draft.',
        actionCards: upcoming.length ? [{ id: makeId('trips'), type: 'trips', trips: upcoming }] : [],
        clientEffects: [],
        toolNamesUsed: ['get_upcoming_trips'],
        source: 'local',
      };
    }
    const fac = facMap.get(trip.facilityId);
    const est = buildRateEstimateLines(trip, fac, message, fx);
    return {
      reply: useMy
        ? `**${trip.tripCode}** (${fac?.country || trip.originCity} → ${trip.destinationCity}) အတွက် ဘွတ်ကင်မူကြမ်း ပြင်ဆင်ထားပါသည်။ စစ်ဆေးပြီး "Confirm Booking" ကို နှိပ်ပါ။`
        : `I prepared a booking draft on **${trip.tripCode}** (${fac?.country || trip.originCity} → ${trip.destinationCity}) — estimated **${formatMoney(est.totalAmount, est.currency)}** with zero extra handling fees. Review and tap **Confirm Booking** below.`,
      actionCards: [
        {
          id: makeId('draft'),
          type: 'booking_draft',
          tripId: trip.id,
          facilityId: trip.facilityId,
          tripCode: trip.tripCode,
          originCity: fac?.country || trip.originCity,
          destinationCity: trip.destinationCity,
          departureDate: trip.departureDate,
          currency: est.currency,
          mmkFxRate: est.fx,
          items: est.items,
          totalAmount: est.totalAmount,
          totalMmk: est.totalMmk,
          status: 'pending',
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['prepare_booking_draft'],
      source: 'local',
    };
  }

  // 9. Cost estimate
  if (/cost|price|rate|estimate|fee|how much|calculate|kg|ဈေးနှုန်း|တွက်ပေး|ဘယ်လောက်/.test(q)) {
    const trip = findMentionedTrip(message, trips, facilities);
    if (!trip) {
      return {
        reply: useMy
          ? 'တွက်ချက်ရန် ခရီးစဉ် မရှိသေးပါ။'
          : 'No open trips are available yet to calculate rates.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['estimate_shipping_cost'],
        source: 'local',
      };
    }
    const fac = facMap.get(trip.facilityId);
    const est = buildRateEstimateLines(trip, fac, message, fx);
    return {
      reply: useMy
        ? `**${trip.tripCode}** အတွက် ပို့ဆောင်ခ ခန့်မှန်းချက်မှာ **${formatMoney(est.totalAmount, est.currency)}** ဖြစ်ပါသည် (Handling fee မရှိပါ)။`
        : `Estimated shipping cost on **${trip.tripCode}** (${fac?.country || trip.originCity} → ${trip.destinationCity}) is **${formatMoney(est.totalAmount, est.currency)}** with no handling fees or commissions.`,
      actionCards: [
        {
          id: makeId('est'),
          type: 'estimate',
          tripId: trip.id,
          tripCode: trip.tripCode,
          originCity: fac?.country || trip.originCity,
          destinationCity: trip.destinationCity,
          currency: est.currency,
          mmkFxRate: est.fx,
          items: est.items,
          totalAmount: est.totalAmount,
          totalMmk: est.totalMmk,
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['estimate_shipping_cost'],
      source: 'local',
    };
  }

  // 10. Upcoming trips (default for trip / schedule / greeting queries)
  const facFilter = findMentionedFacility(message, facilities);
  const upcoming = buildTripPreviews(trips, facilities, fx, facFilter?.country, 4);
  if (/trip|schedule|flight|departure|upcoming|next|open|ခရီးစဉ်|လေယာဉ်|ထွက်/.test(q) || upcoming.length > 0) {
    if (upcoming.length === 0) {
      return {
        reply: useMy
          ? 'လောလောဆယ် ဖွင့်ထားသော ခရီးစဉ် မရှိသေးပါ။'
          : 'There are no open upcoming departures matching that filter right now.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['get_upcoming_trips'],
        source: 'local',
      };
    }
    return {
      reply: useMy
        ? `မကြာမီ ထွက်ခွာမည့် ${facFilter ? `${facFilter.country} ` : ''}ခရီးစဉ် ${upcoming.length} ခုကို စီထားပေးပါသည်။ ဘွတ်ကင်လုပ်ရန် "Book this trip" ကို နှိပ်ပါ။`
        : `Here are the next **${upcoming.length}** open ${facFilter ? `**${facFilter.country}** ` : ''}departures sorted by nearest date. Tap **Book this trip** to jump right in.`,
      actionCards: [
        {
          id: makeId('trips'),
          type: 'trips',
          countryFilter: facFilter?.country,
          trips: upcoming,
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['get_upcoming_trips'],
      source: 'local',
    };
  }

  return {
    reply: useMy
      ? 'မင်္ဂလာပါ! ကျွန်ုပ်သည် DropSwift AI ဖြစ်ပါသည်။ ထွက်ခွာမည့် ခရီးစဉ်များ၊ ဂိုဒေါင်လိပ်စာ၊ ပို့ဆောင်ခ တွက်ချက်မှု၊ ဘွတ်ကင်မူကြမ်းနှင့် ပါဆယ်ခြေရာခံခြင်းများကို ကူညီနိုင်ပါသည်။'
      : "Hi! I'm **DropSwift AI**. Ask me for upcoming trips, warehouse addresses, shipping estimates, booking drafts, or package tracking — in English or Burmese!",
    actionCards: [],
    clientEffects: [],
    toolNamesUsed: [],
    source: 'local',
  };
}

export async function sendAiAssistantMessage(
  payload: AiChatRequest,
): Promise<AiChatResponse> {
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const contentType = res.headers.get('content-type') || '';

    // Vite dev/preview returns 404 or index.html (text/html) when serverless /api/chat isn't mounted
    if (res.status === 404 || !contentType.includes('application/json')) {
      return runLocalAiAssistantFallback(payload);
    }

    const data = (await res.json()) as Partial<AiChatResponse> & { error?: string; code?: string };

    if (!res.ok) {
      if (data.code === 'MISSING_API_KEY') {
        return runLocalAiAssistantFallback(payload);
      }
      throw new Error(data.error || 'DropSwift AI is temporarily unavailable.');
    }

    return {
      reply: typeof data.reply === 'string' && data.reply.trim()
        ? data.reply
        : 'How can I help with your shipment?',
      actionCards: Array.isArray(data.actionCards) ? data.actionCards : [],
      clientEffects: Array.isArray(data.clientEffects) ? data.clientEffects : [],
      toolNamesUsed: Array.isArray(data.toolNamesUsed) ? data.toolNamesUsed : [],
      source: 'gemini',
    };
  } catch (err) {
    // Only fall back on network errors (e.g. local preview without serverless route);
    // rethrow explicit upstream server errors raised above.
    if (err instanceof TypeError) {
      return runLocalAiAssistantFallback(payload);
    }
    throw err;
  }
}

export function applyBookingDraftUpdates(
  booking: PackageBooking,
  rateCard: RateCardItem[],
  updates: AiEditBookingUpdates,
): { items: PackageItem[]; deliveryNotes?: string } {
  const nextItems: PackageItem[] = booking.items.map((item) => ({ ...item }));
  const action = updates.action || 'add';
  const matchRate =
    rateCard.find((r) =>
      updates.itemType
        ? r.itemType.toLowerCase().includes(updates.itemType.toLowerCase())
        : false,
    ) || rateCard[0];

  if (action === 'remove' && nextItems.length > 1) {
    const idx = updates.description
      ? nextItems.findIndex((i) =>
          (i.description || i.itemType).toLowerCase().includes(updates.description!.toLowerCase()),
        )
      : nextItems.length - 1;
    if (idx >= 0) nextItems.splice(idx, 1);
  } else if (action === 'update' && nextItems.length > 0) {
    const first = nextItems[0];
    const nextQty =
      first.unit === 'kg'
        ? Math.max(0.1, Number(updates.weightKg ?? updates.quantity ?? first.quantity))
        : Math.max(1, Math.round(Number(updates.quantity ?? first.quantity)));
    const rateItem = rateCard.find((r) => r.id === first.rateCardItemId) || {
      id: first.rateCardItemId,
      itemType: first.itemType,
      unit: first.unit,
      rate: first.unitRate,
    };
    nextItems[0] = {
      ...first,
      quantity: nextQty,
      lineTotal: calculatePackageItemLineTotal(rateItem, nextQty),
      description: updates.description || first.description,
    };
  } else if (matchRate) {
    const qty =
      matchRate.unit === 'kg'
        ? Math.max(0.1, Number(updates.weightKg ?? updates.quantity ?? 1))
        : Math.max(1, Math.round(Number(updates.quantity ?? 1)));
    nextItems.push({
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      rateCardItemId: matchRate.id,
      itemType: matchRate.itemType,
      unit: matchRate.unit,
      quantity: qty,
      unitRate: matchRate.rate,
      lineTotal: calculatePackageItemLineTotal(matchRate, qty),
      description: updates.description || undefined,
    });
  }

  return {
    items: nextItems,
    deliveryNotes:
      updates.deliveryNotes !== undefined ? updates.deliveryNotes : booking.deliveryNotes,
  };
}

export function loadAiSessionMessages(): AiChatMessage[] {
  try {
    const raw = sessionStorage.getItem(AI_SESSION_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AiChatMessage[]).slice(-40) : [];
  } catch {
    return [];
  }
}

export function saveAiSessionMessages(messages: AiChatMessage[]): void {
  try {
    sessionStorage.setItem(AI_SESSION_STORAGE_KEY, JSON.stringify(messages.slice(-40)));
  } catch {
    // ignore storage quota errors
  }
}

export function clearAiSessionMessages(): void {
  try {
    sessionStorage.removeItem(AI_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function savePendingAiDraft(draft: AiBookingDraftCard): void {
  try {
    sessionStorage.setItem(AI_PENDING_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

export function consumePendingAiDraft(): AiBookingDraftCard | null {
  try {
    const raw = sessionStorage.getItem(AI_PENDING_DRAFT_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(AI_PENDING_DRAFT_KEY);
    return JSON.parse(raw) as AiBookingDraftCard;
  } catch {
    return null;
  }
}
