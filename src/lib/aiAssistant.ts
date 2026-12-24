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
  calculatePackageItemLineTotal,
  sortTripsByNearestDeparture,
} from '../utils/cargoLogic';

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
  source?: 'gemini';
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
  source: 'gemini';
}

export const BURMESE_REGEX = /[\u1000-\u109F]/;

export function isBurmeseText(text: string): boolean {
  return BURMESE_REGEX.test(text);
}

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
  if (/track|my package|where is|parcel status|ပါဆယ်.*လမ်းကြောင်း|ခြေရာခံ/.test(q)) {
    return my ? 'သင့်ပါဆယ်များကို ရှာဖွေနေပါသည်...' : 'Looking up your packages...';
  }
  if (/cost|price|rate|estimate|fee|how much|kg|ဈေးနှုန်း|တွက်ပေး|ဘယ်လောက်/.test(q)) {
    return my ? 'ပို့ဆောင်ခ တွက်ချက်နေပါသည်...' : 'Checking rates & thinking...';
  }
  if (/address|warehouse|hub|pickup|viber|whatsapp|phone|contact|လိပ်စာ|ဂိုဒေါင်|ဖုန်း/.test(q)) {
    return my ? 'ဂိုဒေါင်အချက်အလက် ရှာနေပါသည်...' : 'Looking up warehouse details...';
  }
  if (/trip|schedule|flight|departure|upcoming|ခရီးစဉ်|လေယာဉ်|ထွက်မည့်/.test(q)) {
    return my ? 'ထွက်ခွာမည့် ခရီးစဉ်များ စစ်ဆေးနေပါသည်...' : 'Checking upcoming trips...';
  }
  return my ? 'DropSwift AI စဉ်းစားနေပါသည်...' : 'DropSwift AI is thinking...';
}

function logDevAiEvent(details: {
  toolNamesUsed: string[];
  historyTurns: number;
  cardCount: number;
}) {
  const isDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev) {
    console.info('[DropSwift AI]', {
      source: 'gemini',
      ...details,
      upcomingTripsCalled: details.toolNamesUsed.includes('get_upcoming_trips'),
    });
  }
}

/**
 * Always sends conversation turns directly to the real Gemini-powered `/api/chat`
 * backend. Never substitutes simulated responses or dumps upcoming trips on failure —
 * surfaces a clear, honest error message instead.
 */
export async function sendAiAssistantMessage(
  payload: AiChatRequest,
): Promise<AiChatResponse> {
  const useMy = isBurmeseText(payload.message) || payload.appContext.settings.language === 'my';

  let res: Response;
  try {
    res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      useMy
        ? 'DropSwift AI ဆာဗာနှင့် ချိတ်ဆက်၍ မရပါ။ အင်တာနက်လိုင်း သို့မဟုတ် `/api/chat` ဝန်ဆောင်မှုကို စစ်ဆေးပြီး ပြန်လည်ကြိုးစားပါ။'
        : 'Could not reach the DropSwift AI server (`/api/chat`). Please check your connection and try again.',
    );
  }

  const contentType = res.headers.get('content-type') || '';

  if (res.status === 404 || !contentType.includes('application/json')) {
    throw new Error(
      useMy
        ? 'DropSwift AI ၏ `/api/chat` backend ကို မတွေ့ရှိပါ။ ဆာဗာကို ပြန်လည်ဖွင့်ပေးပါ သို့မဟုတ် Vercel ပေါ်တွင် deploy လုပ်ပြီး အသုံးပြုပါ။'
        : 'The `/api/chat` AI backend endpoint is not reachable right now. Ensure the server is running (or deployed on Vercel with `GEMINI_API_KEY` set).',
    );
  }

  const data = (await res.json()) as Partial<AiChatResponse> & {
    error?: string;
    code?: string;
  };

  if (!res.ok) {
    if (data.code === 'MISSING_API_KEY') {
      throw new Error(
        useMy
          ? 'DropSwift AI အတွက် ဆာဗာတွင် `GEMINI_API_KEY` မထည့်ရသေးပါ။ Deployment Environment Variables တွင် ထည့်ပြီး ပြန်လည် deploy လုပ်ပါ။'
          : 'DropSwift AI is not configured yet: `GEMINI_API_KEY` is missing on the server. Add it in your deployment environment variables and redeploy.',
      );
    }
    throw new Error(
      data.error ||
        (useMy
          ? 'DropSwift AI ယာယီ အဆင်မပြေဖြစ်နေပါသည်။ ခဏနေမှ ပြန်လည်ကြိုးစားပါ။'
          : 'DropSwift AI is temporarily unavailable. Please try again in a moment.'),
    );
  }

  const toolNamesUsed = Array.isArray(data.toolNamesUsed) ? data.toolNamesUsed : [];
  const actionCards = Array.isArray(data.actionCards) ? data.actionCards : [];

  logDevAiEvent({
    toolNamesUsed,
    historyTurns: payload.history.length,
    cardCount: actionCards.length,
  });

  return {
    reply:
      typeof data.reply === 'string' && data.reply.trim()
        ? data.reply
        : useMy
          ? 'ဘာကူညီပေးရမလဲ?'
          : 'How can I help with your shipment?',
    actionCards,
    clientEffects: Array.isArray(data.clientEffects) ? data.clientEffects : [],
    toolNamesUsed,
    source: 'gemini',
  };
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
