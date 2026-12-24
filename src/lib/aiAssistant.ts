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
    .filter((m) => !m.isError && m.id !== 'welcome-ai' && m.content.trim().length > 0)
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

const REGION_LONG_KEYWORDS: Record<RegionCode, string[]> = {
  TH: ['thailand', 'thai', 'bangkok', 'bkk', 'ထိုင်း', 'ဘန်ကောက်'],
  SG: ['singapore', 'စင်ကာပူ'],
  JP: ['japan', 'japanese', 'tokyo', 'osaka', 'ဂျပန်', 'တိုကျို'],
  KR: ['korea', 'korean', 'south korea', 'seoul', 'ကိုရီးယား', 'ဆိုးလ်'],
  CN: ['china', 'chinese', 'guangzhou', 'shenzhen', 'taobao', 'တရုတ်'],
  US: ['united states', 'usa', 'u.s.a', 'u.s.', 'america', 'american', 'los angeles', 'new york', 'amazon', 'အမေရိကန်'],
  EU: ['europe', 'european', 'germany', 'london', 'france', 'ဥရောပ'],
  MM: ['myanmar', 'burma', 'yangon', 'mandalay', 'မြန်မာ', 'ရန်ကုန်', 'မန္တလေး'],
};

const REGION_CODE_CONTEXT_RE = (code: string) =>
  new RegExp(`\\b(?:from|in|at|to|for|hub|warehouse|ship)\\s+${code}\\b`, 'i');

function findMentionedFacility(text: string, facilities: Facility[]): Facility | undefined {
  // If an explicit "from <origin> to <destination>" clause exists, inspect origin first.
  const originMatch = text.match(/\bfrom\s+([^,.;!?]+?)(?:\s+to\s+|$)/i);
  if (originMatch?.[1] && originMatch[1].trim() !== text.trim()) {
    const originFac = findMentionedFacilitySinglePass(originMatch[1], facilities);
    if (originFac) return originFac;
  }
  return findMentionedFacilitySinglePass(text, facilities);
}

function findMentionedFacilitySinglePass(text: string, facilities: Facility[]): Facility | undefined {
  const q = text.toLowerCase();
  let best: { fac: Facility; idx: number } | undefined;

  const consider = (fac: Facility, idx: number) => {
    if (idx < 0) return;
    if (!best || idx < best.idx) {
      best = { fac, idx };
    }
  };

  for (const fac of facilities) {
    consider(fac, q.indexOf(fac.country.toLowerCase()));
    consider(fac, q.indexOf(fac.city.toLowerCase()));
    consider(fac, q.indexOf(fac.name.toLowerCase()));

    const keywords = REGION_LONG_KEYWORDS[fac.region] || [];
    for (const kw of keywords) {
      consider(fac, q.indexOf(kw));
    }

    const shortCode = fac.region.toLowerCase();
    // Avoid false positives such as English pronoun "us" in normal sentences.
    if (shortCode !== 'us') {
      const m = q.match(new RegExp(`\\b${shortCode}\\b`, 'i'));
      if (m?.index !== undefined) consider(fac, m.index);
    } else {
      const ctxMatch = text.match(REGION_CODE_CONTEXT_RE('us')) || text.match(/\bUS\b/);
      if (ctxMatch?.index !== undefined) consider(fac, ctxMatch.index);
    }
  }
  return best?.fac;
}

function findTripForFacility(
  trips: ShipmentTrip[],
  facility: Facility,
): ShipmentTrip | undefined {
  const openTrips = sortTripsByNearestDeparture(
    trips.filter((t) => !isTripClosed(resolveEffectiveTripStatus(t))),
  );
  return (
    openTrips.find((t) => t.facilityId === facility.id) ||
    sortTripsByNearestDeparture(trips).find((t) => t.facilityId === facility.id)
  );
}

function findMentionedTrip(
  text: string,
  trips: ShipmentTrip[],
  facilities: Facility[],
): ShipmentTrip | undefined {
  const q = text.toLowerCase();
  const codeMatch = trips.find((t) => q.includes(t.tripCode.toLowerCase()));
  if (codeMatch) return codeMatch;

  const fac = findMentionedFacility(text, facilities);
  if (fac) {
    return findTripForFacility(trips, fac);
  }
  return undefined;
}

function extractExplicitWeightKg(text: string): number | undefined {
  const match = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|kilos|kilogram|ကီလို)/i);
  if (match) {
    const n = parseFloat(match[1]);
    if (Number.isFinite(n) && n > 0) return Math.min(500, n);
  }
  return undefined;
}

function extractExplicitQuantity(text: string): number | undefined {
  const pcsMatch = text.match(/(\d+)\s*(?:pcs|pc|piece|pieces|box|boxes|item|items|pair|pairs|bottle|bottles|pack|packs|ခု|ထုပ်|ဗူး)/i);
  if (pcsMatch) {
    const n = parseInt(pcsMatch[1], 10);
    if (Number.isFinite(n) && n > 0) return Math.min(500, n);
  }
  return undefined;
}

const KNOWN_ITEM_PATTERNS: Array<{ re: RegExp; keyword: string; label: string }> = [
  { re: /\b(perfumes?|fragrances?|colognes?|eau de parfum|edp|edt)\b|ရေမွှေး/i, keyword: 'perfume', label: 'Perfume' },
  { re: /\b(cosmetics?|skincare|skin\s*care|makeup|beauty|serums?|lotions?|creams?|sunscreen|lipsticks?)\b|အလှကုန်/i, keyword: 'cosmetics', label: 'Cosmetics' },
  { re: /\b(electronics?|phones?|laptops?|tablets?|gadgets?|airpods?|cameras?|watches?)\b|အီလက်ထရွန်းနစ်/i, keyword: 'electronics', label: 'Electronics' },
  { re: /\b(batteries?|battery|power\s*banks?)\b|ဘက်ထရီ/i, keyword: 'battery', label: 'Batteries' },
  { re: /\b(supplements?|vitamins?|medicine|medicines|pharma|collagen)\b|ဆေးဝါး|ဗီတာမင်/i, keyword: 'supplement', label: 'Supplements / Medicine' },
  { re: /\b(liquids?|shampoo|oils?|toners?|drinks?)\b|အရည်/i, keyword: 'liquid', label: 'Liquids' },
  { re: /\b(shoes?|sneakers?|boots?|sandals?)\b|ဖိနပ်/i, keyword: 'shoes', label: 'Shoes' },
  { re: /\b(clothes?|clothing|fashion|apparel|shirts?|dresses?|jackets?|pants?|jeans?)\b|အဝတ်အထည်/i, keyword: 'clothes', label: 'Clothes' },
  { re: /\b(bags?|handbags?|backpacks?|wallets?|purses?)\b|အိတ်/i, keyword: 'bag', label: 'Bags' },
  { re: /\b(snacks?|foods?|candy|chocolates?|matcha|tea|coffee|noodles?)\b|အစားအစာ|မုန့်/i, keyword: 'food', label: 'Food & Snacks' },
  { re: /\b(documents?|papers?|letters?|contracts?)\b|စာရွက်စာတမ်း/i, keyword: 'document', label: 'Documents' },
  { re: /\b(general\s*cargo|general\s*items?|general)\b|အထွေထွေ/i, keyword: 'general cargo', label: 'General Cargo' },
];

function extractExplicitItemQuery(
  text: string,
  trips: ShipmentTrip[],
): { keyword: string; label: string } | undefined {
  const q = text.toLowerCase();
  for (const t of trips) {
    for (const r of t.rateCard) {
      const rt = r.itemType.toLowerCase();
      if (q.includes(rt)) {
        return { keyword: rt, label: r.itemType };
      }
    }
  }
  for (const p of KNOWN_ITEM_PATTERNS) {
    if (p.re.test(text)) {
      return { keyword: p.keyword, label: p.label };
    }
  }
  return undefined;
}

function extractWeightKg(text: string): number {
  return extractExplicitWeightKg(text) ?? 1;
}

function extractQuantity(text: string): number {
  return extractExplicitWeightKg(text) ?? extractExplicitQuantity(text) ?? 1;
}

function extractDescription(text: string): string {
  const cleaned = text
    .replace(/^(please\s+)?(book|ship|send|prepare booking|estimate|calculate|cost for|draft|i want to ship|i want to book|can you book|can you estimate|make it|change it to|how about|what about)\s+/i, '')
    .replace(/\b(?:(?:to|from|in|for)\s+)?(myanmar|yangon|mandalay|thailand|bangkok|singapore|japan|tokyo|osaka|korea|south korea|seoul|china|guangzhou|shenzhen|united states|usa|america|europe|germany|london|france|mm|th|sg|jp|kr|cn|eu)\b/gi, '')
    .replace(/\b\d+(?:\.\d+)?\s*(?:kg|kgs|kilo|kilos|pcs|pc|piece|pieces|box|boxes|pair|pairs|bottle|bottles)\b/gi, '')
    .replace(/\b(instead|please|thanks?|thank you)\b/gi, '')
    .replace(/^[,;:\-–\s]+|[,;:\-–?!.\s]+$/g, '')
    .replace(/^(?:a|an|the|my|some)\s+/i, '')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (/^(parcel|package|item|order|booking|shipment|cargo|box|thing|goods|cost|price|rate|rates|shipping|it)?$/i.test(cleaned)) {
    return '';
  }
  return cleaned.length > 2 && cleaned.length <= 60 ? cleaned : '';
}

function findBestRateCardItem(rateCard: RateCardItem[], queryText: string): { item: RateCardItem | undefined; exact: boolean } {
  if (!rateCard.length) return { item: undefined, exact: false };
  const q = queryText.toLowerCase();

  const exact = rateCard.find((r) => q.includes(r.itemType.toLowerCase()));
  if (exact) return { item: exact, exact: true };

  // Map fragrance/perfume/skincare closely to Cosmetics or Special/Sensitive/Liquid if present
  if (/perfume|fragrance|cologne|cosmetic|skincare|makeup|serum|lotion|cream|liquid|ရေမွှေး|အလှကုန်/.test(q)) {
    const specialMatch =
      rateCard.find((r) => /perfume|fragrance|liquid|ရေမွှေး/i.test(r.itemType)) ||
      rateCard.find((r) => /cosmetic|beauty|skincare|sensitive|special|အလှကုန်/i.test(r.itemType));
    if (specialMatch) return { item: specialMatch, exact: true };
  }

  if (/electronic|phone|laptop|gadget|battery|ဘက်ထရီ|အီလက်ထရွန်းနစ်/.test(q)) {
    const elecMatch = rateCard.find((r) => /electronic|battery|gadget|sensitive|special/i.test(r.itemType));
    if (elecMatch) return { item: elecMatch, exact: true };
  }

  if (/cloth|fashion|shoe|sneaker|bag|apparel|အဝတ်|ဖိနပ်/.test(q)) {
    const fashionMatch = rateCard.find((r) => /cloth|fashion|garment|apparel|shoe|bag/i.test(r.itemType));
    if (fashionMatch) return { item: fashionMatch, exact: true };
  }

  if (/food|snack|tea|coffee|candy|chocolate|အစား|မုန့်/.test(q)) {
    const foodMatch = rateCard.find((r) => /food|snack|dry\s*food|grocery/i.test(r.itemType));
    if (foodMatch) return { item: foodMatch, exact: true };
  }

  const wordMatch = rateCard.find((r) =>
    r.itemType
      .toLowerCase()
      .split(/\s+/)
      .some((w) => w.length > 3 && q.includes(w)),
  );
  if (wordMatch) return { item: wordMatch, exact: true };

  return { item: rateCard[0], exact: false };
}

function buildRateEstimateLines(
  trip: ShipmentTrip,
  facility: Facility | undefined,
  text: string,
  fxToMmk: Record<string, number>,
  override?: { weightKg?: number; quantity?: number; itemQuery?: string; description?: string },
): { items: AiDraftItem[]; totalAmount: number; totalMmk: number; currency: CurrencyCode; fx: number } {
  const currency: CurrencyCode = facility?.currency || 'USD';
  const fx = getEffectiveFxRate(
    currency,
    fxToMmk as Record<Exclude<CurrencyCode, 'MMK'>, number>,
    facility?.mmkFxRate,
  );
  const matchText = override?.itemQuery ? `${text} ${override.itemQuery}` : text;
  const { item: matchedRate } = findBestRateCardItem(trip.rateCard, matchText);

  const weightKg = override?.weightKg ?? extractWeightKg(text);
  const qtyRaw = override?.quantity ?? extractQuantity(text);
  const description = override?.description ?? extractDescription(text);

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

type DetectedIntent =
  | 'greeting'
  | 'thanks'
  | 'admin_bulk_dispatch'
  | 'admin_status_update'
  | 'admin_blocked'
  | 'preferences'
  | 'navigation'
  | 'edit_booking'
  | 'tracking'
  | 'how_to_ship'
  | 'rate_lookup'
  | 'facility_info'
  | 'booking_draft'
  | 'estimate'
  | 'upcoming_trips'
  | 'clarify';

type ConversationIntent = 'estimate' | 'booking_draft' | 'facility' | 'trips' | 'rate_lookup' | null;

interface ConversationContext {
  lastFacility?: Facility;
  lastTrip?: ShipmentTrip;
  lastIntent: ConversationIntent;
  lastWeightKg?: number;
  lastQuantity?: number;
  lastItem?: { keyword: string; label: string };
  awaitingSlot: 'estimate' | 'booking' | null;
}

function logDevAiEvent(details: {
  source: 'gemini' | 'local';
  intent?: DetectedIntent;
  toolNamesUsed: string[];
  historyTurns: number;
}) {
  const isDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev) {
    console.info('[DropSwift AI]', {
      ...details,
      upcomingTripsCalled: details.toolNamesUsed.includes('get_upcoming_trips'),
    });
  }
}

function isGreetingMessage(text: string): boolean {
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[!?.,~😊👋🙏✨]+/g, '')
    .trim();
  if (!clean) return true;
  if (
    /^(hi+|hello+|hey+|yo+|sup|good\s+(morning|afternoon|evening|day)|how\s+are\s+you|what'?s\s+up|who\s+are\s+you|what\s+can\s+you\s+do|help|help\s+me)$/.test(
      clean,
    )
  ) {
    return true;
  }
  if (/^(မင်္ဂလာပါ|ဟိုင်း|ဟဲလို|နေကောင်းလား|ဘာကူညီနိုင်လဲ|ကူညီပါဦး|စမယ်)$/.test(clean)) {
    return true;
  }
  return false;
}

function isThanksOrAckMessage(text: string): boolean {
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[!?.,~😊👋🙏✨👍]+/g, '')
    .trim();
  return /^(thanks?|thank\s+you(\s+so\s+much)?|thx|ty|cheers|ok(ay)?|got\s+it|cool|nice|great|awesome|bye|goodbye|see\s+you|ကျေးဇူး|ကျေးဇူးတင်ပါတယ်|ဟုတ်ကဲ့|ကောင်းပြီ|ဘိုင့်ဘိုင်)$/.test(
    clean,
  );
}

function isExplicitTripScheduleQuery(text: string): boolean {
  const q = text.toLowerCase();
  if (
    /\b(trips?|schedules?|flights?|departures?|departing|upcoming|next\s+(?:flight|trip|departure|shipment)|available\s+(?:routes?|trips?|flights?|departures?)|when\s+(?:is|does|are)\s+(?:the\s+)?next|cut\s*-?\s*off)\b/i.test(
      q,
    )
  ) {
    return true;
  }
  return /ခရီးစဉ်|လေယာဉ်|ထွက်မည့်|ထွက်ခွာ|အချိန်ဇယား|ဘယ်နေ့ထွက်/.test(q);
}

function isHowToShipQuery(text: string): boolean {
  const q = text.toLowerCase();
  return (
    /\b(how\s+(?:do|can|to)\s+i?\s*(?:ship|send|order|forward|buy|book)|can\s+i\s+(?:ship|send)|allowed|prohibited|restricted|shipping\s+process|how\s+does\s+(?:shipping|it|dropswift)\s+work)\b/i.test(
      q,
    ) || /ဘယ်လိုပို့|ပို့လို့ရလား|တားမြစ်|ပို့ဆောင်နည်း/.test(q)
  );
}

function isRateLookupQuery(text: string): boolean {
  const q = text.toLowerCase();
  return (
    /\b(rates?|rate\s*card|price\s*list|per\s*kg|pricing|tariff)\b/i.test(q) ||
    /နှုန်းထား|တစ်ကီလို/.test(q)
  );
}

function isFollowUpMessage(text: string): boolean {
  const q = text.trim().toLowerCase();
  if (
    /^(how\s+about|what\s+about|and\s+for|and\s+from|and\s+in|make\s+it|change\s+it\s+to|change\s+to|try|same\s+for|same\s+with|now\s+for|what\s+if|instead)\b/i.test(
      q,
    )
  ) {
    return true;
  }
  if (/\b(instead|same\s+one|book\s+(?:it|that|this)|estimate\s+(?:it|that|this))\b/i.test(q)) return true;
  if (/^(ဘယ်လိုလဲ|ဆိုရင်ရော|ပြောင်းပေး)/.test(q)) return true;
  // Don't treat brand-new generic commands ("book a parcel", "estimate cost", "track packages") as follow-ups.
  if (/\b(book|estimate|calculate|track|show|open|go|rates?|trips?|schedules?|flights?|address|warehouse|parcel|package)\b/i.test(q)) {
    return false;
  }
  return q.split(/\s+/).length <= 3;
}

function extractConversationContext(
  history: AiChatRequest['history'],
  facilities: Facility[],
  trips: ShipmentTrip[],
): ConversationContext {
  const ctx: ConversationContext = {
    lastIntent: null,
    awaitingSlot: null,
  };

  const facById = new Map(facilities.map((f) => [f.id, f]));

  for (const turn of history) {
    const content = turn.content;
    const q = content.toLowerCase();

    const codeTrip = trips.find((t) => q.includes(t.tripCode.toLowerCase()));
    if (codeTrip) {
      ctx.lastTrip = codeTrip;
      const tripFac = facById.get(codeTrip.facilityId);
      if (tripFac) ctx.lastFacility = tripFac;
    } else if (turn.role === 'user') {
      const fac = findMentionedFacility(content, facilities);
      if (fac) ctx.lastFacility = fac;
    } else if (!/which hub country/i.test(content)) {
      // Strip "→ Destination" in assistant text so destination doesn't overwrite origin hub.
      const originOnly = content.replace(/→\s*[^)\n.,]+/g, '');
      const fac = findMentionedFacility(originOnly, facilities);
      if (fac) ctx.lastFacility = fac;
    }

    const item = extractExplicitItemQuery(content, trips);
    if (item) ctx.lastItem = item;

    const wt = extractExplicitWeightKg(content);
    if (wt !== undefined) ctx.lastWeightKg = wt;

    const qty = extractExplicitQuantity(content);
    if (qty !== undefined) ctx.lastQuantity = qty;

    if (turn.role === 'user') {
      if (isExplicitTripScheduleQuery(content)) {
        ctx.lastIntent = 'trips';
        ctx.awaitingSlot = null;
      } else if (/book|draft|ဘွတ်ကင်/.test(q)) {
        ctx.lastIntent = 'booking_draft';
      } else if (/cost|price|estimate|how much|calculate|ဈေးနှုန်း|တွက်ပေး|ဘယ်လောက်/.test(q)) {
        ctx.lastIntent = 'estimate';
      } else if (isRateLookupQuery(content)) {
        ctx.lastIntent = 'rate_lookup';
      } else if (/address|warehouse|hub|pickup|viber|whatsapp|phone|contact|လိပ်စာ|ဂိုဒေါင်|ဖုန်း/.test(q)) {
        ctx.lastIntent = 'facility';
      }
    } else {
      if (/which hub country.*approximate weight|which hub country.*item type|share the country.*weight|ဘယ်နိုင်ငံ.*ကီလို|ပစ္စည်းအမျိုးအစား.*အလေးချိန်/.test(q)) {
        ctx.awaitingSlot = 'estimate';
        ctx.lastIntent = 'estimate';
      } else if (/which hub country.*would you like to book|which hub.*rough items|ဘယ်နိုင်ငံ.*ဘွတ်ကင်/.test(q)) {
        ctx.awaitingSlot = 'booking';
        ctx.lastIntent = 'booking_draft';
      } else if (/estimated shipping cost|ပို့ဆောင်ခ ခန့်မှန်းချက်/.test(q)) {
        ctx.lastIntent = 'estimate';
        ctx.awaitingSlot = null;
      } else if (/booking draft|ဘွတ်ကင်မူကြမ်း/.test(q)) {
        ctx.lastIntent = 'booking_draft';
        ctx.awaitingSlot = null;
      } else if (/warehouse address|ဂိုဒေါင်လိပ်စာ/.test(q)) {
        ctx.lastIntent = 'facility';
        ctx.awaitingSlot = null;
      } else if (/departures sorted|မကြာမီ ထွက်ခွာမည့်/.test(q)) {
        ctx.lastIntent = 'trips';
        ctx.awaitingSlot = null;
      } else if (/rate\s+for|rates\s+from|နှုန်းထားများ/.test(q)) {
        ctx.lastIntent = 'rate_lookup';
        ctx.awaitingSlot = null;
      }
    }
  }

  return ctx;
}

function formatHubList(facilities: Facility[]): string {
  const names = facilities.map((f) => f.country);
  if (names.length === 0) return 'our available hubs';
  if (names.length <= 4) return names.join(', ');
  return `${names.slice(0, 4).join(', ')}, and more`;
}

function formatRateWithOptionalMmk(
  rateItem: RateCardItem,
  currency: CurrencyCode,
  fx: number,
  showMmk: boolean,
): string {
  const primary = `${formatMoney(rateItem.rate, currency)}/${rateItem.unit}`;
  if (!showMmk || currency === 'MMK') return primary;
  const mmk = Math.round(rateItem.rate * fx);
  return `${primary} (~${formatMoney(mmk, 'MMK')})`;
}

/**
 * Deterministic local fallback assistant used when `/api/chat` is unreachable
 * in local Vite preview/dev (so all tools, Burmese/English replies, and inline
 * confirmation cards remain smart, context-aware, and testable without exposing keys).
 */
export function runLocalAiAssistantFallback(req: AiChatRequest): AiChatResponse {
  const { message, history, appContext, userRole, isAuthenticated } = req;
  const q = message.trim().toLowerCase();
  const useMy = isBurmeseText(message) || appContext.settings.language === 'my';
  const facilities = appContext.facilities;
  const trips = appContext.shipmentTrips;
  const bookings = appContext.currentUserBookings;
  const fx = appContext.settings.fxToMmk;
  const showMmk = appContext.settings.showMmkEquivalent;
  const facMap = new Map(facilities.map((f) => [f.id, f]));

  const replyWith = (
    intent: DetectedIntent,
    response: Omit<AiChatResponse, 'source'>,
  ): AiChatResponse => {
    logDevAiEvent({
      source: 'local',
      intent,
      toolNamesUsed: response.toolNamesUsed,
      historyTurns: history.length,
    });
    return { ...response, source: 'local' };
  };

  const conv = extractConversationContext(history, facilities, trips);
  const explicitFac = findMentionedFacility(message, facilities);
  const explicitCodeTrip = trips.find((t) => q.includes(t.tripCode.toLowerCase()));
  const explicitItem = extractExplicitItemQuery(message, trips);
  const explicitWeight = extractExplicitWeightKg(message);
  const explicitQty = extractExplicitQuantity(message);
  const isFollowUp = history.length > 0 && isFollowUpMessage(message);

  // 1. Greeting / small talk (strictly NO cards, NO trip list)
  if (isGreetingMessage(message)) {
    return replyWith('greeting', {
      reply: useMy
        ? 'မင်္ဂလာပါ! DropSwift AI ပါ။ ဘာကူညီပေးရမလဲ — ပို့ဆောင်ခတွက်ချက်မှု၊ ဂိုဒေါင်လိပ်စာ၊ ခရီးစဉ်အချိန်ဇယား ဒါမှမဟုတ် ပါဆယ်ခြေရာခံခြင်းတွေကို မေးမြန်းနိုင်ပါတယ်။'
        : "Hi! I'm **DropSwift AI**. How can I help today — shipping rates, a warehouse address, tracking a parcel, or booking a shipment?",
      actionCards: [],
      clientEffects: [],
      toolNamesUsed: [],
    });
  }

  // 2. Thanks / closing acknowledgment (strictly NO cards)
  if (isThanksOrAckMessage(message)) {
    return replyWith('thanks', {
      reply: useMy
        ? 'ကျေးဇူးပါပဲ! နောက်ထပ် သိလိုတာရှိရင် အချိန်မရွေး မေးနိုင်ပါတယ်။'
        : "You're welcome! Let me know anytime if you need help with a shipment, rate, or address.",
      actionCards: [],
      clientEffects: [],
      toolNamesUsed: [],
    });
  }

  // 3. Admin-only: bulk dispatch trip
  if (
    userRole === 'admin' &&
    /bulk\s*dispatch|dispatch\s+trip|depart\s+trip|ပို့ထုတ်/.test(q)
  ) {
    const trip =
      explicitCodeTrip ||
      findMentionedTrip(message, trips, facilities) ||
      conv.lastTrip;
    if (!trip) {
      return replyWith('admin_bulk_dispatch', {
        reply: useMy
          ? 'ပို့ထုတ်ရန် Trip Code အတိအကျ ပြောပြပေးပါ။'
          : 'Which trip would you like to bulk dispatch? Please share the trip code.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }
    const eff = resolveEffectiveTripStatus(trip);
    if (isTripClosed(eff)) {
      return replyWith('admin_bulk_dispatch', {
        reply: useMy
          ? `${trip.tripCode} သည် ${eff} ဖြစ်ပြီးသား ဖြစ်ပါသည်။`
          : `Trip ${trip.tripCode} is already ${eff}. Please pick an open trip.`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['admin_bulk_dispatch_trip'],
      });
    }
    const receivedCount = bookings.filter((b) => b.tripId === trip.id && b.status === 'received').length;
    const bookedCount = bookings.filter((b) => b.tripId === trip.id && b.status === 'booked').length;
    return replyWith('admin_bulk_dispatch', {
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
    });
  }

  // 4. Admin-only: update package status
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
      return replyWith('admin_status_update', {
        reply: useMy
          ? 'အခြေအနေပြောင်းလိုသော Tracking Code အတိအကျ ထည့်ပေးပါ (ဥပမာ THA-...)။'
          : 'Please include the exact tracking code of the package you want to update.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }
    return replyWith('admin_status_update', {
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
          note: 'Updated via DropSwift AI',
          status: 'pending',
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['admin_update_package_status'],
    });
  }

  // Block explicit admin requests for non-admins
  if (userRole !== 'admin' && /bulk\s*dispatch|open\s+admin|admin\s+dashboard|admin\s+console/.test(q)) {
    return replyWith('admin_blocked', {
      reply: useMy
        ? 'Admin လုပ်ဆောင်ချက်များသည် Administrator အကောင့်များအတွက်သာ အသုံးပြုနိုင်ပါသည်။'
        : 'Admin tools and the Admin Console are restricted to administrator accounts.',
      actionCards: [],
      clientEffects: [],
      toolNamesUsed: ['navigate_to_tab'],
    });
  }

  // 5. Preference toggles (MMK equivalent / display currency)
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

    return replyWith('preferences', {
      reply: useMy
        ? 'ဈေးနှုန်းပြသမှု ဆက်တင်ကို ပြောင်းလဲပေးလိုက်ပါပြီ။'
        : patch.displayCurrency
          ? `Done! Switched display currency to **${patch.displayCurrency}**${patch.showMmkEquivalent ? ' with MMK equivalents enabled' : ''}.`
          : `Done! MMK equivalent prices are now **${patch.showMmkEquivalent ? 'shown' : 'hidden'}**.`,
      actionCards: [{ id: makeId('pref'), type: 'preferences_updated', patch }],
      clientEffects: [{ type: 'update_preferences', patch }],
      toolNamesUsed: ['update_preferences'],
    });
  }

  // 6. Navigation requests
  if (/^(go to|open|take me to|show|navigate)\s+(home|departures|package|packages|my packages|profile|admin)/.test(q)) {
    let tab: AiTabTarget = 'home';
    if (/admin/.test(q)) tab = 'admin';
    else if (/profile|account/.test(q)) tab = 'profile';
    else if (/package/.test(q)) tab = 'package';

    if ((tab === 'package' || tab === 'profile') && !isAuthenticated) {
      return replyWith('navigation', {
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
      });
    }

    return replyWith('navigation', {
      reply: useMy
        ? `${tab} စာမျက်နှာသို့ ပို့ဆောင်ပေးလိုက်ပါပြီ။`
        : `Navigating you to **${tab === 'package' ? 'My Packages' : tab.charAt(0).toUpperCase() + tab.slice(1)}**.`,
      actionCards: [{ id: makeId('nav'), type: 'navigation', tab }],
      clientEffects: [{ type: 'navigate_to_tab', tab }],
      toolNamesUsed: ['navigate_to_tab'],
    });
  }

  // 7. Edit booking draft
  if (/(edit|change|add.*to|remove.*from).*(booking|order|draft)/.test(q)) {
    if (!isAuthenticated) {
      return replyWith('edit_booking', {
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
      });
    }
    const exactCode = bookings.find((b) => q.includes(b.trackingCode.toLowerCase()));
    const editable = bookings.find((b) => b.status === 'booked');
    const target = exactCode || editable;
    if (!target) {
      return replyWith('edit_booking', {
        reply: useMy
          ? 'ပြင်ဆင်နိုင်သော Booked အခြေအနေ ပါဆယ် မရှိသေးပါ။'
          : 'You have no bookings in **Booked** status available to edit right now.',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['edit_my_booking_draft'],
      });
    }
    if (target.status !== 'booked') {
      return replyWith('edit_booking', {
        reply: useMy
          ? `${target.trackingCode} သည် ${target.status} ဖြစ်ပြီးသားဖြစ်၍ ပြင်ဆင်၍မရပါ။`
          : `Booking **${target.trackingCode}** is already **${target.status}** and can no longer be edited.`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['edit_my_booking_draft'],
      });
    }
    const updates: AiEditBookingUpdates = {
      action: /remove|delete/.test(q) ? 'remove' : 'add',
      quantity: extractQuantity(message),
      weightKg: extractWeightKg(message),
      description: extractDescription(message) || 'Updated parcel item',
    };
    return replyWith('edit_booking', {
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
    });
  }

  // 8. Track my packages
  if (/track|my package|my parcel|where is|parcel status|package status|ပါဆယ်.*လမ်းကြောင်း|ခြေရာခံ|ဘယ်ရောက်/.test(q) || /[a-z]{2,4}-\d{6}-\d{2,3}/i.test(q)) {
    if (!isAuthenticated) {
      return replyWith('tracking', {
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
      });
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

    return replyWith('tracking', {
      reply: summaries.length
        ? useMy
          ? `သင့်ပါဆယ် ${summaries.length} ခု တွေ့ရှိပါသည်။ အသေးစိတ်ကြည့်ရန် "View Details" ကို နှိပ်ပါ။`
          : `Found **${summaries.length}** matching package${summaries.length === 1 ? '' : 's'}. Tap **View Details** on any card to open its full timeline.`
        : useMy
          ? 'ကိုက်ညီသော ပါဆယ် မတွေ့ရှိပါ။'
          : 'No matching packages found yet.',
      actionCards: summaries.length ? [{ id: makeId('track'), type: 'tracking', packages: summaries }] : [],
      clientEffects: [],
      toolNamesUsed: ['track_my_packages'],
    });
  }

  // 9. Specific how-to / item shipping question (e.g. "how do I ship perfume from Japan?")
  if (isHowToShipQuery(message)) {
    const targetFac = explicitFac;
    if (targetFac) {
      const hubTrip = findTripForFacility(trips, targetFac);
      const currency = targetFac.currency;
      const hubFx = getEffectiveFxRate(
        currency,
        fx as Record<Exclude<CurrencyCode, 'MMK'>, number>,
        targetFac.mmkFxRate,
      );
      const itemLabel = explicitItem?.label;
      const isSensitive = Boolean(explicitItem && /perfume|fragrance|liquid|battery|cosmetic|supplement|medicine/i.test(explicitItem.keyword));
      const matched = hubTrip ? findBestRateCardItem(hubTrip.rateCard, explicitItem?.keyword || message) : { item: undefined, exact: false };
      const rateSentence = matched.item
        ? useMy
          ? ` ${targetFac.country} ဂိုဒေါင်နှုန်းထားမှာ **${matched.item.itemType}: ${formatRateWithOptionalMmk(matched.item, currency, hubFx, showMmk)}** ဖြစ်ပါသည် (Handling fee မရှိပါ)။`
          : ` Our current **${targetFac.country}** rate for **${matched.item.itemType}** is **${formatRateWithOptionalMmk(matched.item, currency, hubFx, showMmk)}** (no handling fees).`
        : '';
      const sensitiveTip = isSensitive
        ? useMy
          ? ` ${itemLabel} ကဲ့သို့ ပစ္စည်းများကို အလုံပိတ်ထုပ်ပိုးပြီး မပို့မီ ${targetFac.country} ဂိုဒေါင်ကို Viber/WhatsApp ဖြင့် ကြိုတင်အတည်ပြုပေးပါ။`
          : ` Since **${itemLabel}** can be treated as sensitive/liquid air cargo, pack it sealed and confirm acceptance with our ${targetFac.country} hub on Viber/WhatsApp before ordering.`
        : '';

      return replyWith('how_to_ship', {
        reply: useMy
          ? `**${targetFac.country}** မှ${itemLabel ? ` ${itemLabel}` : ' ပါဆယ်'} ပို့ရန် — (၁) အောက်ပါ ${targetFac.country} ဂိုဒေါင်လိပ်စာဖြင့် ဝယ်ယူပို့ဆောင်ပါ၊ (၂) DropSwift တွင် ဘွတ်ကင်တင်ပါ၊ (၃) ဂိုဒေါင်ရောက်ချိန်တွင် အလေးချိန်နှင့် အပြီးသတ်ဈေးနှုန်း အတည်ပြုပေးပါမည်။${rateSentence}${sensitiveTip}`
          : `To ship${itemLabel ? ` **${itemLabel}**` : ''} from **${targetFac.country}**: 1) Order to our ${targetFac.country} warehouse address below, 2) Create a booking in DropSwift with your rough item list, and 3) We confirm the actual weight and final price on hub arrival.${rateSentence}${sensitiveTip}`,
        actionCards: [
          {
            id: makeId('fac'),
            type: 'facility',
            facility: targetFac,
          },
        ],
        clientEffects: [],
        toolNamesUsed: ['get_facility_info'],
      });
    }

    const askedItem = explicitItem?.label;
    return replyWith('how_to_ship', {
      reply: useMy
        ? `DropSwift ဖြင့်${askedItem ? ` ${askedItem}` : ''} ပို့ရန် — (၁) သင်ဝယ်မည့် နိုင်ငံဂိုဒေါင်လိပ်စာဖြင့် မှာယူပါ၊ (၂) ဘွတ်ကင်တင်ပါ၊ (၃) ဂိုဒေါင်ရောက်လျှင် အလေးချိန်အတိအကျနှင့် ဈေးနှုန်းအတည်ပြုပေးပါမည်။ ဘယ်နိုင်ငံဂိုဒေါင်မှ ပို့ချင်ပါသလဲ (${formatHubList(facilities)})?`
        : `Shipping${askedItem ? ` **${askedItem}**` : ''} takes 3 steps: order to the origin warehouse, submit a rough booking, and we confirm actual weight & final price when it arrives at the hub. Which hub country are you shipping from (${formatHubList(facilities)})?`,
      actionCards: [],
      clientEffects: [],
      toolNamesUsed: [],
    });
  }

  // 10. Copy warehouse address / facility info (exact hub requested, or ask which hub)
  if (/copy.*address|warehouse|facility|hub|pickup|viber|whatsapp|phone|contact|address|လိပ်စာ|ဂိုဒေါင်|ဖုန်း/.test(q)) {
    const fac = explicitFac || (isFollowUp ? conv.lastFacility : undefined);
    if (!fac) {
      return replyWith('facility_info', {
        reply: useMy
          ? `ဘယ်နိုင်ငံ ဂိုဒေါင်လိပ်စာကို ပြပေးရမလဲ (${formatHubList(facilities)})?`
          : `Which hub's warehouse address or contact desk do you need (${formatHubList(facilities)})?`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }
    const isCopy = /copy|ကူးယူ/.test(q);
    return replyWith('facility_info', {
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
    });
  }

  // 11. Follow-up resolution (e.g. "how about Thailand?", "make it 3kg instead")
  const hasExplicitEstimateIntent = /cost|price|estimate|fee|how much|calculate|ဈေးနှုန်း|တွက်ပေး|ဘယ်လောက်/.test(q);
  const hasExplicitBookingIntent = /\b(book|ship|send|draft|create booking|prepare booking|order)\b|ဘွတ်ကင်|ပို့ချင်|မှာချင်/.test(q);
  const hasExplicitRateLookup = isRateLookupQuery(message);
  const hasExplicitTripQuery = isExplicitTripScheduleQuery(message);

  const continuingSlotEstimate = conv.awaitingSlot === 'estimate' && Boolean(explicitFac || explicitWeight || explicitQty || explicitItem);
  const continuingSlotBooking = conv.awaitingSlot === 'booking' && Boolean(explicitFac || explicitWeight || explicitQty || explicitItem);

  const effectiveIsEstimate =
    hasExplicitEstimateIntent ||
    continuingSlotEstimate ||
    (isFollowUp &&
      !hasExplicitBookingIntent &&
      !hasExplicitTripQuery &&
      !hasExplicitRateLookup &&
      conv.lastIntent === 'estimate' &&
      Boolean(explicitFac || explicitWeight !== undefined || explicitQty !== undefined || explicitItem));

  const effectiveIsBooking =
    hasExplicitBookingIntent ||
    continuingSlotBooking ||
    (isFollowUp &&
      !hasExplicitEstimateIntent &&
      !hasExplicitTripQuery &&
      conv.lastIntent === 'booking_draft' &&
      Boolean(explicitFac || explicitWeight !== undefined || explicitQty !== undefined || explicitItem));

  const effectiveIsRateLookup =
    (hasExplicitRateLookup && explicitWeight === undefined && explicitQty === undefined) ||
    (isFollowUp && !hasExplicitEstimateIntent && !hasExplicitBookingIntent && !hasExplicitTripQuery && conv.lastIntent === 'rate_lookup' && Boolean(explicitFac || explicitItem));

  // 12. Specific rate lookup (no weight needed — answers ONLY that hub/category concisely)
  if (effectiveIsRateLookup && !effectiveIsBooking) {
    const targetFac = explicitFac || (isFollowUp ? conv.lastFacility : undefined);
    const targetItem = explicitItem || (isFollowUp ? conv.lastItem : undefined);

    if (!targetFac) {
      return replyWith('rate_lookup', {
        reply: useMy
          ? `ဘယ်နိုင်ငံ ဂိုဒေါင်ရဲ့ နှုန်းထားကို သိချင်ပါသလဲ (${formatHubList(facilities)})?`
          : `Which hub country's rates would you like to check (${formatHubList(facilities)})?`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }

    const trip = findTripForFacility(trips, targetFac);
    if (!trip || trip.rateCard.length === 0) {
      return replyWith('rate_lookup', {
        reply: useMy
          ? `${targetFac.country} ဂိုဒေါင်အတွက် လက်ရှိနှုန်းထား မရှိသေးပါ။`
          : `I don't see an active rate card loaded for **${targetFac.country}** right now.`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }

    const currency = targetFac.currency;
    const hubFx = getEffectiveFxRate(
      currency,
      fx as Record<Exclude<CurrencyCode, 'MMK'>, number>,
      targetFac.mmkFxRate,
    );

    if (targetItem) {
      const { item: matched, exact } = findBestRateCardItem(trip.rateCard, targetItem.keyword);
      if (matched) {
        const rateStr = formatRateWithOptionalMmk(matched, currency, hubFx, showMmk);
        const note = !exact
          ? useMy
            ? ` (သီးသန့် ${targetItem.label} နှုန်းထား မရှိ၍ ${matched.itemType} နှုန်းထားကို ပြထားပါသည်)`
            : ` (no separate ${targetItem.label} tier is listed, so it uses **${matched.itemType}**)`
          : '';
        return replyWith('rate_lookup', {
          reply: useMy
            ? `**${targetFac.country}** မှ **${matched.itemType}** နှုန်းထားမှာ **${rateStr}** ဖြစ်ပါသည် (Handling fee မရှိပါ)${note}။ အလေးချိန်ပြောပြရင် စုစုပေါင်း တွက်ပေးနိုင်ပါတယ်။`
            : `The **${targetFac.country}** rate for **${matched.itemType}** is **${rateStr}**${note} with no handling fees. Share an estimated weight if you'd like me to calculate a total!`,
          actionCards: [],
          clientEffects: [],
          toolNamesUsed: [],
        });
      }
    }

    const preview = trip.rateCard
      .slice(0, 4)
      .map((r) => `**${r.itemType}**: ${formatRateWithOptionalMmk(r, currency, hubFx, showMmk)}`)
      .join(' · ');

    return replyWith('rate_lookup', {
      reply: useMy
        ? `**${targetFac.country}** နှုန်းထားများ (Handling fee မရှိပါ): ${preview}။`
        : `Current **${targetFac.country}** rates (no handling fees): ${preview}.`,
      actionCards: [],
      clientEffects: [],
      toolNamesUsed: [],
    });
  }

  // 13. Prepare booking draft (ask 1 short clarifying question if route or items are missing)
  if (effectiveIsBooking) {
    const resolvedFac = explicitFac || (isFollowUp || continuingSlotBooking ? conv.lastFacility : undefined);
    const resolvedTrip =
      explicitCodeTrip ||
      (resolvedFac ? findTripForFacility(trips, resolvedFac) : undefined) ||
      (isFollowUp || continuingSlotBooking ? conv.lastTrip : undefined);
    const resolvedItem = explicitItem || (isFollowUp || continuingSlotBooking ? conv.lastItem : undefined);
    const resolvedWeight = explicitWeight ?? (isFollowUp || continuingSlotBooking ? conv.lastWeightKg : undefined);
    const resolvedQty = explicitQty ?? (isFollowUp || continuingSlotBooking ? conv.lastQuantity : undefined);
    const rawDesc = extractDescription(message);
    const hasItems = Boolean(resolvedItem || resolvedWeight !== undefined || resolvedQty !== undefined || rawDesc);

    if (!resolvedTrip && !hasItems) {
      return replyWith('booking_draft', {
        reply: useMy
          ? `ဘွတ်ကင်တင်ပေးရန် ဘယ်နိုင်ငံဂိုဒေါင်မှ ပို့မလဲ (${formatHubList(facilities)})၊ ဘာပစ္စည်းနဲ့ အလေးချိန်ဘယ်လောက်လဲ ပြောပြပေးပါ။`
          : `Sure! Which hub country are you shipping from (${formatHubList(facilities)}), and what rough items and weight would you like to book?`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }

    if (!resolvedTrip) {
      const summary = resolvedWeight
        ? `${resolvedWeight}kg${resolvedItem ? ` ${resolvedItem.label}` : rawDesc ? ` ${rawDesc}` : ''}`
        : resolvedItem?.label || rawDesc;
      return replyWith('booking_draft', {
        reply: useMy
          ? `${summary ? `${summary} အတွက် ` : ''}ဘယ်နိုင်ငံဂိုဒေါင်မှ ပို့ချင်ပါသလဲ (${formatHubList(facilities)})?`
          : `Got it${summary ? ` — **${summary}**` : ''}! Which hub country are you shipping from (${formatHubList(facilities)})?`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }

    if (!hasItems) {
      const fac = facMap.get(resolvedTrip.facilityId);
      return replyWith('booking_draft', {
        reply: useMy
          ? `**${fac?.country || resolvedTrip.originCity}** မှ ပို့ရန် ဘာပစ္စည်းနဲ့ အလေးချိန် ဘယ်လောက်ရှိမလဲ ပြောပြပေးပါ။`
          : `Great — shipping from **${fac?.country || resolvedTrip.originCity}**. What items and approximate weight or quantity would you like to book?`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }

    if (isTripClosed(resolveEffectiveTripStatus(resolvedTrip))) {
      const fac = facMap.get(resolvedTrip.facilityId);
      const upcoming = buildTripPreviews(trips, facilities, fx, fac?.country, 3);
      return replyWith('booking_draft', {
        reply: useMy
          ? `${resolvedTrip.tripCode} သည် ပိတ်ပြီးသားဖြစ်ပါသည်။ ${upcoming.length ? 'အောက်ပါ ဖွင့်ထားသော ခရီးစဉ်တစ်ခုကို ရွေးပေးပါ။' : ''}`
          : `Trip **${resolvedTrip.tripCode}** is already closed.${upcoming.length ? ' Here are open departures for that hub:' : ''}`,
        actionCards: upcoming.length ? [{ id: makeId('trips'), type: 'trips', countryFilter: fac?.country, trips: upcoming }] : [],
        clientEffects: [],
        toolNamesUsed: upcoming.length ? ['get_upcoming_trips'] : [],
      });
    }

    const fac = facMap.get(resolvedTrip.facilityId);
    const est = buildRateEstimateLines(resolvedTrip, fac, message, fx, {
      weightKg: resolvedWeight,
      quantity: resolvedQty,
      itemQuery: resolvedItem?.keyword,
      description: rawDesc || undefined,
    });
    return replyWith('booking_draft', {
      reply: useMy
        ? `**${resolvedTrip.tripCode}** (${fac?.country || resolvedTrip.originCity} → ${resolvedTrip.destinationCity}) အတွက် ဘွတ်ကင်မူကြမ်း ပြင်ဆင်ထားပါသည်။ စစ်ဆေးပြီး "Confirm Booking" ကို နှိပ်ပါ။`
        : `I prepared a booking draft on **${resolvedTrip.tripCode}** (${fac?.country || resolvedTrip.originCity} → ${resolvedTrip.destinationCity}) — estimated **${formatMoney(est.totalAmount, est.currency)}** with zero extra handling fees. Review and tap **Confirm Booking** below.`,
      actionCards: [
        {
          id: makeId('draft'),
          type: 'booking_draft',
          tripId: resolvedTrip.id,
          facilityId: resolvedTrip.facilityId,
          tripCode: resolvedTrip.tripCode,
          originCity: fac?.country || resolvedTrip.originCity,
          destinationCity: resolvedTrip.destinationCity,
          departureDate: resolvedTrip.departureDate,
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
    });
  }

  // 14. Cost estimate (ask 1 short clarifying question if country or weight/item is missing)
  if (effectiveIsEstimate) {
    const resolvedFac = explicitFac || (isFollowUp || continuingSlotEstimate ? conv.lastFacility : undefined);
    const resolvedTrip =
      explicitCodeTrip ||
      (resolvedFac ? findTripForFacility(trips, resolvedFac) : undefined) ||
      (isFollowUp || continuingSlotEstimate ? conv.lastTrip : undefined);
    const resolvedItem = explicitItem || (isFollowUp || continuingSlotEstimate ? conv.lastItem : undefined);
    const resolvedWeight = explicitWeight ?? (isFollowUp || continuingSlotEstimate ? conv.lastWeightKg : undefined);
    const resolvedQty = explicitQty ?? (isFollowUp || continuingSlotEstimate ? conv.lastQuantity : undefined);

    if (!resolvedTrip) {
      return replyWith('estimate', {
        reply: useMy
          ? `ပို့ဆောင်ခ တွက်ချက်ပေးရန် ဘယ်နိုင်ငံဂိုဒေါင် (${formatHubList(facilities)})၊ ပစ္စည်းအမျိုးအစားနဲ့ အလေးချိန် (kg) ပြောပြပေးပါ။`
          : `Which hub country (${formatHubList(facilities)}), item type, and approximate weight or quantity should I estimate?`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }

    if (resolvedWeight === undefined && resolvedQty === undefined && !resolvedItem) {
      const fac = facMap.get(resolvedTrip.facilityId);
      return replyWith('estimate', {
        reply: useMy
          ? `**${fac?.country || resolvedTrip.originCity}** အတွက် ပစ္စည်းအမျိုးအစားနဲ့ ခန့်မှန်းအလေးချိန် (kg) ပြောပြပေးပါ။`
          : `What item type and approximate weight (in kg) should I calculate for **${fac?.country || resolvedTrip.originCity}**?`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
      });
    }

    const fac = facMap.get(resolvedTrip.facilityId);
    const est = buildRateEstimateLines(resolvedTrip, fac, message, fx, {
      weightKg: resolvedWeight,
      quantity: resolvedQty,
      itemQuery: resolvedItem?.keyword,
    });
    return replyWith('estimate', {
      reply: useMy
        ? `**${resolvedTrip.tripCode}** (${fac?.country || resolvedTrip.originCity} → ${resolvedTrip.destinationCity}) အတွက် ပို့ဆောင်ခ ခန့်မှန်းချက်မှာ **${formatMoney(est.totalAmount, est.currency)}** ဖြစ်ပါသည် (Handling fee မရှိပါ)။`
        : `Estimated shipping cost on **${resolvedTrip.tripCode}** (${fac?.country || resolvedTrip.originCity} → ${resolvedTrip.destinationCity}) is **${formatMoney(est.totalAmount, est.currency)}** with no handling fees or commissions.`,
      actionCards: [
        {
          id: makeId('est'),
          type: 'estimate',
          tripId: resolvedTrip.id,
          tripCode: resolvedTrip.tripCode,
          originCity: fac?.country || resolvedTrip.originCity,
          destinationCity: resolvedTrip.destinationCity,
          currency: est.currency,
          mmkFxRate: est.fx,
          items: est.items,
          totalAmount: est.totalAmount,
          totalMmk: est.totalMmk,
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['estimate_shipping_cost'],
    });
  }

  // 15. Upcoming trips — STRICTLY ONLY when user asks about trips / schedules / dates / routes
  if (hasExplicitTripQuery || (isFollowUp && conv.lastIntent === 'trips' && Boolean(explicitFac))) {
    const facFilter = explicitFac;
    const upcoming = buildTripPreviews(trips, facilities, fx, facFilter?.country, 4);
    if (upcoming.length === 0) {
      return replyWith('upcoming_trips', {
        reply: useMy
          ? `လောလောဆယ် ဖွင့်ထားသော ${facFilter ? `${facFilter.country} ` : ''}ခရီးစဉ် မရှိသေးပါ။`
          : `There are no open upcoming departures${facFilter ? ` from **${facFilter.country}**` : ''} right now.`,
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: ['get_upcoming_trips'],
      });
    }
    return replyWith('upcoming_trips', {
      reply: useMy
        ? `မကြာမီ ထွက်ခွာမည့် ${facFilter ? `${facFilter.country} ` : ''}ခရီးစဉ် ${upcoming.length} ခုကို စီထားပေးပါသည်။ ဘွတ်ကင်လုပ်ရန် "Book this trip" ကို နှိပ်ပါ။`
        : `Here are the next **${upcoming.length}** open ${facFilter ? `**${facFilter.country}** ` : ''}departures sorted by nearest date.`,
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
    });
  }

  // 16. Follow-up country switch after facility info (e.g. "how about Singapore?" after Bangkok address)
  if (isFollowUp && conv.lastIntent === 'facility' && explicitFac) {
    return replyWith('facility_info', {
      reply: useMy
        ? `${explicitFac.country} (${explicitFac.name}) ဂိုဒေါင်လိပ်စာနှင့် ဆက်သွယ်ရန်အချက်အလက်များ ဖြစ်ပါသည်။`
        : `Here is our **${explicitFac.country}** warehouse address and contact desk (${explicitFac.name}). Tap **Copy Address** to paste directly at checkout.`,
      actionCards: [
        {
          id: makeId('fac'),
          type: 'facility',
          facility: explicitFac,
        },
      ],
      clientEffects: [],
      toolNamesUsed: ['get_facility_info'],
    });
  }

  // 17. Fallback — concise clarifying question, strictly NO trip dump!
  return replyWith('clarify', {
    reply: useMy
      ? 'အနည်းငယ် ပိုရှင်းအောင် ပြောပြပေးနိုင်မလား။ ပို့ဆောင်ခ တွက်ချက်မှု၊ ဂိုဒေါင်လိပ်စာ၊ ခရီးစဉ်အချိန်ဇယား ဒါမှမဟုတ် ပါဆယ်ခြေရာခံခြင်း ဘယ်ဟာကို ကူညီပေးရမလဲ?'
      : "I want to make sure I help with the right thing — are you looking for a shipping rate, a warehouse address, package tracking, a booking, or upcoming trip dates?",
    actionCards: [],
    clientEffects: [],
    toolNamesUsed: [],
  });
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

    const toolNamesUsed = Array.isArray(data.toolNamesUsed) ? data.toolNamesUsed : [];
    logDevAiEvent({
      source: 'gemini',
      toolNamesUsed,
      historyTurns: payload.history.length,
    });

    return {
      reply: typeof data.reply === 'string' && data.reply.trim()
        ? data.reply
        : 'How can I help with your shipment?',
      actionCards: Array.isArray(data.actionCards) ? data.actionCards : [],
      clientEffects: Array.isArray(data.clientEffects) ? data.clientEffects : [],
      toolNamesUsed,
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
