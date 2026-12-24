import { GoogleGenAI } from '@google/genai';

declare const process: { env: Record<string, string | undefined> };

type CurrencyCode = 'USD' | 'EUR' | 'JPY' | 'KRW' | 'SGD' | 'CNY' | 'THB' | 'MMK';
type PackageStatus =
  | 'booked'
  | 'received'
  | 'in_transit'
  | 'ready_for_pickup'
  | 'delivered';
type TripStatus = 'scheduled' | 'boarding' | 'departed' | 'arrived';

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
  recipientName: string;
  recipientPhone: string;
  createdAt: string;
  updatedAt: string;
  timeline: Array<{
    status: PackageStatus;
    timestamp: string;
    location: string;
    note: string;
  }>;
}

interface SettingsSnapshot {
  showMmkEquivalent: boolean;
  displayCurrency: 'NATIVE' | CurrencyCode;
  fxToMmk: Record<string, number>;
  language?: 'en' | 'my';
}

interface AppContextSnapshot {
  facilities: FacilitySnapshot[];
  shipmentTrips: TripSnapshot[];
  currentUserBookings: BookingSnapshot[];
  settings: SettingsSnapshot;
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

const MAX_HISTORY_MESSAGES = 10;
const MAX_MESSAGE_CHARS = 2000;
const MAX_LINE_ITEMS = 30;
const MAX_ITEM_QUANTITY = 10000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 15;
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
  if (!originHeader) return true; // Non-browser clients / same-origin calls without Origin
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
const VALID_PACKAGE_STATUSES = new Set<PackageStatus>([
  'booked',
  'received',
  'in_transit',
  'ready_for_pickup',
  'delivered',
]);
const VALID_TABS = new Set(['home', 'package', 'profile', 'admin']);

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

function normalizeContext(raw: unknown): AppContextSnapshot {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const facilities = Array.isArray(obj.facilities) ? (obj.facilities as FacilitySnapshot[]).slice(0, 50) : [];
  const shipmentTrips = Array.isArray(obj.shipmentTrips) ? (obj.shipmentTrips as TripSnapshot[]).slice(0, 120) : [];
  const currentUserBookings = Array.isArray(obj.currentUserBookings)
    ? (obj.currentUserBookings as BookingSnapshot[]).slice(0, 120)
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
    if (VALID_CURRENCIES.has(code as CurrencyCode) && Number.isFinite(num) && num > 0 && num <= 1_000_000) {
      fxToMmk[code] = num;
    }
  }

  return {
    facilities,
    shipmentTrips,
    currentUserBookings,
    settings: {
      showMmkEquivalent: typeof s.showMmkEquivalent === 'boolean' ? s.showMmkEquivalent : true,
      displayCurrency,
      fxToMmk,
      language: s.language === 'my' ? 'my' : 'en',
    },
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
        'ONLY call when the user explicitly asks about upcoming schedules, departure dates, cutoff dates, available routes, or trips. NEVER call for greetings, small talk, warehouse addresses, rates, shipping how-tos, or unrelated questions. Sorted strictly by nearest departureDate.',
      parameters: {
        type: 'object',
        properties: {
          country: {
            type: 'string',
            description: 'Optional origin country or city filter.',
          },
          maxResults: {
            type: 'number',
            description: 'Maximum number of trips to return (default 4, max 8).',
          },
        },
      },
    },
    {
      type: 'function',
      name: 'get_facility_info',
      description:
        'Call ONLY when the user asks for a hub warehouse checkout address, local pickup address, phone, Viber, WhatsApp, operating hours, or country-specific shipping instructions.',
      parameters: {
        type: 'object',
        properties: {
          country: {
            type: 'string',
            description: 'Hub country or city name (e.g. Thailand, Singapore, Japan, Korea, Myanmar).',
          },
        },
        required: ['country'],
      },
    },
    {
      type: 'function',
      name: 'estimate_shipping_cost',
      description:
        'Call ONLY when the hub/trip AND at least one item type or weight/quantity are known (from the message or conversation history). If country, item type, or weight/quantity is missing, do NOT call — ask one brief clarifying question instead. Calculates itemized fees using the trip actual rate card plus MMK equivalent.',
      parameters: {
        type: 'object',
        properties: {
          tripId: {
            type: 'string',
            description: 'Trip id or tripCode from live appContext.',
          },
          items: {
            type: 'array',
            description: 'Items to estimate.',
            items: {
              type: 'object',
              properties: {
                itemType: { type: 'string', description: 'Category name from rate card or rough category.' },
                quantity: { type: 'number', description: 'Count (pieces/boxes) or weight if unit is kg.' },
                weightKg: { type: 'number', description: 'Estimated weight in kilograms.' },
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
      description:
        'Call ONLY when the user explicitly wants to copy a facility online-shopping checkout address. Renders a 1-tap copy card.',
      parameters: {
        type: 'object',
        properties: {
          facilityId: {
            type: 'string',
            description: 'Facility id, code, or country name.',
          },
        },
        required: ['facilityId'],
      },
    },
    {
      type: 'function',
      name: 'prepare_booking_draft',
      description:
        'Call ONLY when the user clearly intends to book/ship AND both the route/hub and rough items are specified (from this message or conversation history). If route or items are missing, ask one brief clarifying question instead of guessing. Never submits directly.',
      parameters: {
        type: 'object',
        properties: {
          tripId: {
            type: 'string',
            description: 'Open trip id or tripCode.',
          },
          items: {
            type: 'array',
            description: 'Rough list of items the user plans to ship.',
            items: {
              type: 'object',
              properties: {
                description: { type: 'string', description: 'Short item description (e.g. Nike sneakers).' },
                itemType: { type: 'string', description: 'Closest rate card itemType.' },
                quantity: { type: 'number', description: 'Item count or kg quantity.' },
                weightKg: { type: 'number', description: 'Estimated weight in kg.' },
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
      name: 'track_my_packages',
      description:
        'Look up the signed-in user packages by tracking code or status filter. Requires login (if guest, returns authRequired).',
      parameters: {
        type: 'object',
        properties: {
          trackingCode: { type: 'string', description: 'Optional tracking code filter.' },
          statusFilter: {
            type: 'string',
            enum: ['booked', 'received', 'in_transit', 'ready_for_pickup', 'delivered'],
            description: 'Optional package status filter.',
          },
        },
      },
    },
    {
      type: 'function',
      name: 'edit_my_booking_draft',
      description:
        'Prepare a confirmation card to edit items on a user booking that is still in booked status. Never mutates directly.',
      parameters: {
        type: 'object',
        properties: {
          bookingId: { type: 'string', description: 'Booking id or trackingCode.' },
          updates: {
            type: 'object',
            description: 'Requested edits to apply after user confirms.',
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
      description: 'Update user display preferences such as showMmkEquivalent or displayCurrency.',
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
      description: 'Navigate the app to home, package, profile, or admin.',
      parameters: {
        type: 'object',
        properties: {
          tab: {
            type: 'string',
            enum: ['home', 'package', 'profile', 'admin'],
          },
        },
        required: ['tab'],
      },
    },
  ];

  // Strictly role-gated: admin tools are ONLY declared to Gemini when userRole === 'admin'
  if (userRole === 'admin') {
    tools.push(
      {
        type: 'function',
        name: 'admin_update_package_status',
        description:
          'ADMIN ONLY: Prepare a confirmation card to update a package tracking status with an optional timeline note. Never mutates directly.',
        parameters: {
          type: 'object',
          properties: {
            trackingCode: { type: 'string', description: 'Exact or partial tracking code.' },
            newStatus: {
              type: 'string',
              enum: ['booked', 'received', 'in_transit', 'ready_for_pickup', 'delivered'],
            },
            note: { type: 'string', description: 'Optional operational note for timeline.' },
          },
          required: ['trackingCode', 'newStatus'],
        },
      },
      {
        type: 'function',
        name: 'admin_bulk_dispatch_trip',
        description:
          'ADMIN ONLY: Summarize how many received packages are in a trip and render a confirmation card to mark the trip departed and move received packages to in_transit.',
        parameters: {
          type: 'object',
          properties: {
            tripId: { type: 'string', description: 'Trip id or tripCode.' },
          },
          required: ['tripId'],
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
        `- ${f.country} (${f.city}) | id=${f.id} | code=${f.code} | currency=${f.currency} | fxToMmk=${f.mmkFxRate} | hub=${f.name}`,
    )
    .join('\n');

  const openTrips = sortUpcomingTrips(
    ctx.shipmentTrips.filter((t) => {
      const s = getEffectiveTripStatus(t);
      return s !== 'departed' && s !== 'arrived';
    }),
  ).slice(0, 18);

  const tripSummary = openTrips
    .map((t) => {
      const rates = t.rateCard
        .map((r) => `${r.itemType}:${r.rate}/${r.unit}${r.minCharge ? `(min ${r.minCharge})` : ''}`)
        .join(', ');
      return `- ${t.tripCode} | id=${t.id} | ${t.originCity} -> ${t.destinationCity} | dep=${t.departureDate.slice(0, 10)} | cutoff=${t.cutoffDate.slice(0, 10)} | status=${getEffectiveTripStatus(t)} | rates=[${rates}]`;
    })
    .join('\n');

  const bookingCount = ctx.currentUserBookings.length;

  return `You are **DropSwift AI**, a sharp, helpful air cargo & parcel forwarding specialist for DropSwift.
Reply in the exact same language as the user (natural English or natural Burmese/Myanmar Unicode). Match their tone and keep answers crisp, direct, and conversational.

CURRENT SESSION:
- Authenticated: ${isAuthenticated ? 'yes' : 'no (guest)'}
- Role: ${userRole}
- Display Currency: ${ctx.settings.displayCurrency}
- Show MMK Equivalent: ${ctx.settings.showMmkEquivalent ? 'yes' : 'no'}
- Visible bookings count: ${bookingCount}

LIVE FACILITIES (ground strictly in these):
${facilitySummary || '(none loaded)'}

LIVE UPCOMING TRIPS (reference data only — do NOT dump unless explicitly asked):
${tripSummary || '(no open upcoming trips)'}

INTENT ROUTING & STRICT RELEVANCE RULES:
1. **Answer the user's actual question FIRST** in plain conversational text. Never dump raw JSON, giant bullet lists, or unrelated country trips.
2. **NEVER call \`get_upcoming_trips\`** or list multiple trips unless the user specifically asks about schedules, departure dates, available routes, or upcoming trips.
3. **Greeting / small talk** ("hi", "hello", "hey", "thanks", "မင်္ဂလာပါ") → respond warmly in 1–2 short sentences in the same language and ask how you can help. Do NOT call any tools.
4. **Specific question** (e.g. "how do I ship perfume from Japan?", "what's the Bangkok warehouse address?", "what are the rates for cosmetics from Korea?") → answer ONLY that specific question concisely. Call \`get_facility_info\` or quote only that hub's exact rate(s). Never include unrelated countries or all trips.
5. **Cost estimate** → if country, item type, or weight/quantity is missing, ask **one brief, smart clarifying question** instead of guessing or calling a tool. When details are known, call \`estimate_shipping_cost\`.
6. **Booking intent** → extract route and rough items and call \`prepare_booking_draft\`. If route or items are missing, ask **one brief clarifying question** instead of guessing a trip.
7. **Tracking** → call \`track_my_packages\` (which handles guest sign-in cleanly if not logged in).
8. **Follow-ups & clarifications** ("how about Thailand?", "make it 3kg instead") → use the conversation history to resolve prior context instead of restarting from scratch.
9. **Action cards**: only invoke a tool (and therefore attach an action card) when it directly helps complete what the user just asked for.
10. **Strict grounding & safety**: ground every date, rate, address, and contact strictly in live appContext — never invent data. Pricing has NO extra handling fee or commission (total is strictly the sum of line items). Never say a booking, edit, status update, or bulk dispatch is already finalized — ask the user to review and tap the confirmation button on the card.`;
}

function executeTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: AppContextSnapshot,
  userRole: 'guest' | 'user' | 'admin',
  isAuthenticated: boolean,
): { toolOutput: Record<string, unknown>; card?: Record<string, unknown>; clientEffect?: Record<string, unknown> } {
  const facilitiesById = new Map(ctx.facilities.map((f) => [f.id, f]));

  const findFacility = (q: string): FacilitySnapshot | undefined =>
    ctx.facilities.find((f) => f.id === q) ||
    ctx.facilities.find((f) => f.code.toLowerCase() === q.toLowerCase()) ||
    ctx.facilities.find((f) => matchesCountry(f, q));

  const findTrip = (q: string): TripSnapshot | undefined => {
    const clean = q.trim().toLowerCase();
    return (
      ctx.shipmentTrips.find((t) => t.id.toLowerCase() === clean) ||
      ctx.shipmentTrips.find((t) => t.tripCode.toLowerCase() === clean) ||
      ctx.shipmentTrips.find((t) => t.tripCode.toLowerCase().includes(clean))
    );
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
        id: `trips-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
      card: {
        id: `fac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'facility',
        facility: fac,
      },
    };
  }

  if (name === 'copy_warehouse_address') {
    const facId = typeof rawArgs.facilityId === 'string' ? rawArgs.facilityId : '';
    const fac = findFacility(facId);
    if (!fac) {
      return { toolOutput: { found: false, error: `Facility "${facId}" not found.` } };
    }
    return {
      toolOutput: { found: true, facilityId: fac.id, name: fac.name, address: fac.facilityAddress },
      card: {
        id: `copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'copy_address',
        facility: fac,
      },
    };
  }

  if (name === 'estimate_shipping_cost' || name === 'prepare_booking_draft') {
    const tripQuery = typeof rawArgs.tripId === 'string' ? rawArgs.tripId : '';
    const trip = findTrip(tripQuery);
    if (!trip) {
      return {
        toolOutput: { ok: false, error: `Trip "${tripQuery}" not found in live schedule.` },
      };
    }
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
      return { toolOutput: { ok: false, error: 'Please include at least one item to calculate.' } };
    }

    const totalAmount = roundForCurrency(
      lines.reduce((sum, l) => sum + l.lineTotal, 0),
      currency,
    );
    const totalMmk = currency === 'MMK' ? Math.round(totalAmount) : Math.round(totalAmount * fx);

    if (name === 'estimate_shipping_cost') {
      return {
        toolOutput: {
          ok: true,
          tripCode: trip.tripCode,
          currency,
          fxToMmk: fx,
          items: lines,
          totalAmount,
          totalMmk,
        },
        card: {
          id: `est-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'estimate',
          tripId: trip.id,
          tripCode: trip.tripCode,
          originCity: fac?.country || trip.originCity,
          destinationCity: trip.destinationCity,
          currency,
          mmkFxRate: fx,
          items: lines,
          totalAmount,
          totalMmk,
        },
      };
    }

    // prepare_booking_draft
    const effStatus = getEffectiveTripStatus(trip);
    if (effStatus === 'departed' || effStatus === 'arrived') {
      return { toolOutput: { ok: false, error: `Trip ${trip.tripCode} is already ${effStatus}. Pick an open trip.` } };
    }
    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        tripCode: trip.tripCode,
        currency,
        totalAmount,
        totalMmk,
        itemCount: lines.length,
        isAuthenticated,
      },
      card: {
        id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
        totalAmount,
        totalMmk,
        status: 'pending',
      },
    };
  }

  if (name === 'track_my_packages') {
    if (!isAuthenticated) {
      return {
        toolOutput: { ok: false, authRequired: true, message: 'User must sign in to track packages.' },
        card: {
          id: `auth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
    if (codeFilter) {
      matches = matches.filter((b) => b.trackingCode.toLowerCase().includes(codeFilter));
    }
    if (statusFilter) {
      matches = matches.filter((b) => b.status === statusFilter);
    }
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
      card: {
        id: `track-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'tracking',
        packages: cards,
      },
    };
  }

  if (name === 'edit_my_booking_draft') {
    if (!isAuthenticated) {
      return {
        toolOutput: { ok: false, authRequired: true, message: 'Sign in required to edit a booking.' },
        card: {
          id: `auth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
    if (!booking) {
      return { toolOutput: { ok: false, error: 'Booking not found.' } };
    }
    if (booking.status !== 'booked') {
      return {
        toolOutput: {
          ok: false,
          error: `Booking ${booking.trackingCode} is already ${booking.status} and cannot be edited by customer.`,
        },
      };
    }
    const rawUpdates = rawArgs.updates && typeof rawArgs.updates === 'object'
      ? (rawArgs.updates as Record<string, unknown>)
      : {};
    const updates: Record<string, unknown> = {};
    if (typeof rawUpdates.recipientName === 'string') {
      updates.recipientName = rawUpdates.recipientName.trim().slice(0, 120);
    }
    if (typeof rawUpdates.recipientPhone === 'string') {
      updates.recipientPhone = rawUpdates.recipientPhone.trim().slice(0, 40);
    }
    if (typeof rawUpdates.deliveryNotes === 'string') {
      updates.deliveryNotes = rawUpdates.deliveryNotes.trim().slice(0, 600);
    }
    if (Array.isArray(rawUpdates.addItems)) {
      updates.addItems = rawUpdates.addItems.slice(0, MAX_LINE_ITEMS);
    }
    if (Array.isArray(rawUpdates.removeItemIds)) {
      updates.removeItemIds = rawUpdates.removeItemIds
        .filter((id): id is string => typeof id === 'string')
        .slice(0, MAX_LINE_ITEMS);
    }
    if (Array.isArray(rawUpdates.updateItems)) {
      updates.updateItems = rawUpdates.updateItems.slice(0, MAX_LINE_ITEMS);
    }
    if (Array.isArray(rawUpdates.items)) {
      updates.items = rawUpdates.items.slice(0, MAX_LINE_ITEMS);
    }
    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        bookingId: booking.id,
        trackingCode: booking.trackingCode,
        updates,
      },
      card: {
        id: `edit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
    if (typeof rawArgs.showMmkEquivalent === 'boolean') {
      patch.showMmkEquivalent = rawArgs.showMmkEquivalent;
    }
    if (typeof rawArgs.displayCurrency === 'string') {
      const upper = rawArgs.displayCurrency.toUpperCase();
      if (upper === 'NATIVE' || VALID_CURRENCIES.has(upper as CurrencyCode)) {
        patch.displayCurrency = upper as 'NATIVE' | CurrencyCode;
      }
    }
    return {
      toolOutput: { ok: true, applied: patch },
      clientEffect: { type: 'update_preferences', patch },
      card: {
        id: `pref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'preferences_updated',
        patch,
      },
    };
  }

  if (name === 'navigate_to_tab') {
    const rawTab = typeof rawArgs.tab === 'string' ? rawArgs.tab.toLowerCase() : 'home';
    const tab = VALID_TABS.has(rawTab) ? rawTab : 'home';
    if (tab === 'admin' && userRole !== 'admin') {
      return {
        toolOutput: { ok: false, error: 'Admin console is restricted to administrator accounts.' },
      };
    }
    if ((tab === 'package' || tab === 'profile') && !isAuthenticated) {
      return {
        toolOutput: { ok: false, authRequired: true, tab },
        card: {
          id: `auth-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'auth_required',
          reason: `Sign in to open ${tab === 'package' ? 'My Packages' : 'Profile'}.`,
          targetTab: tab,
        },
      };
    }
    return {
      toolOutput: { ok: true, navigatedTo: tab },
      clientEffect: { type: 'navigate_to_tab', tab },
      card: {
        id: `nav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'navigation',
        tab,
      },
    };
  }

  // Strictly role-gated admin tools (defense in depth even if model hallucinated name)
  if (name === 'admin_update_package_status') {
    if (userRole !== 'admin') {
      return { toolOutput: { ok: false, error: 'Forbidden: admin role required.' } };
    }
    const trackingCode = typeof rawArgs.trackingCode === 'string' ? rawArgs.trackingCode.trim() : '';
    const newStatus =
      typeof rawArgs.newStatus === 'string' && VALID_PACKAGE_STATUSES.has(rawArgs.newStatus as PackageStatus)
        ? (rawArgs.newStatus as PackageStatus)
        : undefined;
    const note = typeof rawArgs.note === 'string' ? rawArgs.note.trim().slice(0, 300) : '';
    const booking = ctx.currentUserBookings.find(
      (b) => b.trackingCode.toLowerCase() === trackingCode.toLowerCase(),
    );
    if (!booking || !newStatus) {
      return {
        toolOutput: {
          ok: false,
          error: !booking ? `Package ${trackingCode} not found.` : 'Invalid status.',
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
      },
      card: {
        id: `adm-status-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'admin_status_confirm',
        bookingId: booking.id,
        trackingCode: booking.trackingCode,
        currentStatus: booking.status,
        newStatus,
        note: note || undefined,
        status: 'pending',
      },
    };
  }

  if (name === 'admin_bulk_dispatch_trip') {
    if (userRole !== 'admin') {
      return { toolOutput: { ok: false, error: 'Forbidden: admin role required.' } };
    }
    const tripQuery = typeof rawArgs.tripId === 'string' ? rawArgs.tripId : '';
    const trip = findTrip(tripQuery);
    if (!trip) {
      return { toolOutput: { ok: false, error: `Trip "${tripQuery}" not found.` } };
    }
    const effStatus = getEffectiveTripStatus(trip);
    if (effStatus === 'departed' || effStatus === 'arrived') {
      return { toolOutput: { ok: false, error: `Trip ${trip.tripCode} is already ${effStatus}.` } };
    }
    const receivedCount = ctx.currentUserBookings.filter(
      (b) => b.tripId === trip.id && b.status === 'received',
    ).length;
    const bookedCount = ctx.currentUserBookings.filter(
      (b) => b.tripId === trip.id && b.status === 'booked',
    ).length;
    return {
      toolOutput: {
        ok: true,
        requiresConfirmation: true,
        tripId: trip.id,
        tripCode: trip.tripCode,
        receivedCount,
        bookedCount,
      },
      card: {
        id: `adm-disp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'admin_bulk_dispatch_confirm',
        tripId: trip.id,
        tripCode: trip.tripCode,
        receivedCount,
        bookedCount,
        status: 'pending',
      },
    };
  }

  return { toolOutput: { ok: false, error: `Unknown tool: ${name}` } };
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
  const appContext = normalizeContext(body.appContext);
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

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const actionCards: Array<Record<string, unknown>> = [];
  const clientEffects: Array<Record<string, unknown>> = [];
  const toolNamesUsed: string[] = [];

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

    const turn1 = await ai.interactions.create({
      model: 'gemini-helium',
      input: initialInput as never,
      system_instruction: systemInstruction,
      ...(tools.length > 0 ? { tools: tools as never } : {}),
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const functionCalls = (turn1.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> =>
        step.type === 'function_call',
    );

    const isDev = typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production';

    if (functionCalls.length === 0) {
      if (isDev) {
        console.info('[DropSwift AI api/chat]', {
          model: 'gemini-helium',
          historyTurns: history.length,
          toolsCalled: [],
          upcomingTripsCalled: false,
          userRole,
        });
      }
      return res.status(200).json({
        reply: turn1.output_text?.trim() || 'How can I help with your shipment today?',
        actionCards,
        clientEffects,
        toolNamesUsed,
        source: 'gemini',
      });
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

    if (isDev) {
      console.info('[DropSwift AI api/chat]', {
        model: 'gemini-helium',
        historyTurns: history.length,
        toolsCalled: toolNamesUsed,
        upcomingTripsCalled: toolNamesUsed.includes('get_upcoming_trips'),
        userRole,
      });
    }

    const turn2 = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        ...initialInput,
        ...(turn1.steps ?? []),
        ...resultSteps,
      ] as never,
      system_instruction: systemInstruction,
      ...(tools.length > 0 ? { tools: tools as never } : {}),
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const cleanReply =
      turn2.output_text?.trim() ||
      turn1.output_text?.trim() ||
      'Here are the details you asked for below.';

    return res.status(200).json({
      reply: cleanReply,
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
