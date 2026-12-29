import type {
  AppDataState,
  CashShift,
  CurrencyCode,
  ExpenseCategory,
  ExpenseRecord,
  Facility,
  Invoice,
  LoyaltyConfig,
  LoyaltyTierName,
  PackageBooking,
  PackageItem,
  PackageStatus,
  PaymentMethod,
  PaymentRecord,
  PosIntakeStage,
  PromoCode,
  PromoDiscountType,
  RateCardItem,
  RegionCode,
  ShipmentTrip,
  TripStatus,
  UserAccount,
} from '../types/domain';
import {
  calculatePackageItemLineTotal,
  resolveEffectiveTripStatus,
  sortTripsByNearestDeparture,
} from '../utils/cargoLogic';
import {
  computeUserTierStatus,
  DEFAULT_LOYALTY_CONFIG,
  normalizeLoyaltyConfig,
} from '../utils/loyalty';

export const AI_SESSION_STORAGE_KEY = 'dropswift_ai_chat_history_v1';
export const AI_PENDING_DRAFT_KEY = 'dropswift_ai_pending_draft_v1';
export const AI_MAX_HISTORY = 14;

export type AiUserRole = 'guest' | 'user' | 'admin';
export type AiTabTarget = 'home' | 'package' | 'profile' | 'admin';
export type AiAdminSectionTarget =
  | 'overview'
  | 'pos'
  | 'facilities'
  | 'trips'
  | 'bookings'
  | 'rewards'
  | 'admins';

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
  subtotalAmount?: number;
  tierDiscountPercent?: number;
  tierDiscountAmount?: number;
  promoCodeUsed?: string;
  promoDiscountAmount?: number;
  promoFeedback?: string;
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
  subtotalAmount?: number;
  tierDiscountPercent?: number;
  tierDiscountAmount?: number;
  promoCodeUsed?: string;
  promoDiscountAmount?: number;
  promoFeedback?: string;
  totalAmount: number;
  totalMmk: number;
}

export interface AiLoyaltyPromoCard {
  id: string;
  type: 'loyalty_promo';
  points: number;
  tier: LoyaltyTierName;
  discountPercent: number;
  nextTier: LoyaltyTierName | null;
  pointsToNextTier: number;
  progressPercent: number;
  pointsPerDelivery: number;
  checkedPromo?: {
    code: string;
    valid: boolean;
    reason?: string;
    description?: string;
    discountType?: PromoDiscountType;
    value?: number;
    facilityId?: string;
    facilityLabel?: string;
    minOrderMmk?: number;
    expiresAt?: string;
  };
  activePromos: Array<{
    code: string;
    description: string;
    discountType: PromoDiscountType;
    value: number;
    facilityId: string;
    facilityLabel?: string;
    minOrderMmk?: number;
    expiresAt: string;
    remainingUses: number | null;
  }>;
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
  confirmedWeightKg?: number;
  posStage?: PosIntakeStage;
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

export interface AiAdminBulkArriveCard {
  id: string;
  type: 'admin_bulk_arrive_confirm';
  tripId: string;
  tripCode: string;
  inTransitCount: number;
  otherCount: number;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiAdminFxUpdateItem {
  currency: Exclude<CurrencyCode, 'MMK'>;
  currentRate: number;
  newRate: number;
}

export interface AiAdminFxUpdateCard {
  id: string;
  type: 'admin_fx_update_confirm';
  updates: AiAdminFxUpdateItem[];
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiAdminPaymentCard {
  id: string;
  type: 'admin_payment_confirm';
  invoiceId: string;
  invoiceNumber: string;
  trackingCode: string;
  customerName: string;
  currency: CurrencyCode;
  currentBalanceDue: number;
  amount: number;
  method: Exclude<PaymentMethod, 'split'>;
  referenceNumber?: string;
  isRefund: boolean;
  notes?: string;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiAdminExpenseCard {
  id: string;
  type: 'admin_expense_confirm';
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  tripId?: string;
  tripCode?: string;
  vendor?: string;
  referenceNumber?: string;
  shiftId?: string;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiAdminShiftCard {
  id: string;
  type: 'admin_shift_confirm';
  action: 'open' | 'close';
  shiftId?: string;
  registerName: string;
  currency: CurrencyCode;
  openingFloat?: number;
  expectedClosingCash?: number;
  actualClosingCash?: number;
  notes?: string;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiAdminTripCard {
  id: string;
  type: 'admin_trip_confirm';
  mode: 'create' | 'update';
  tripId?: string;
  tripCode: string;
  facilityId: string;
  originCity: string;
  destinationCity: string;
  departureDate: string;
  cutoffDate: string;
  estimatedDurationDays: string;
  tripStatus: TripStatus;
  rateCard: RateCardItem[];
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface AiAdminOpsBriefingCard {
  id: string;
  type: 'admin_ops_briefing';
  totalBookings: number;
  bookedCount: number;
  receivedCount: number;
  inTransitCount: number;
  readyForPickupCount: number;
  deliveredCount: number;
  unpaidInvoiceCount: number;
  totalArMmk: number;
  totalExpensesMmk: number;
  totalCollectedMmk: number;
  netCashMmk: number;
  openShiftCount: number;
  dispatchReadyTrips: Array<{
    tripId: string;
    tripCode: string;
    receivedCount: number;
    status: TripStatus;
  }>;
  arriveReadyTrips: Array<{
    tripId: string;
    tripCode: string;
    inTransitCount: number;
  }>;
}

export interface AiAdminMessageDraftCard {
  id: string;
  type: 'admin_message_draft';
  title: string;
  channel: 'viber' | 'messenger' | 'sms' | 'whatsapp';
  trackingCode?: string;
  recipientName?: string;
  messageText: string;
}

export interface AiAdminRecordsCard {
  id: string;
  type: 'admin_records';
  query: string;
  bookings: Array<{
    bookingId: string;
    trackingCode: string;
    recipientName: string;
    recipientPhone: string;
    status: PackageStatus;
    currency: CurrencyCode;
    totalAmount: number;
    paymentStatus?: string;
    tripCode?: string;
  }>;
  invoices: Array<{
    invoiceId: string;
    invoiceNumber: string;
    trackingCode: string;
    customerName: string;
    currency: CurrencyCode;
    grandTotal: number;
    balanceDue: number;
    status: string;
  }>;
}

export interface AiAdminOpenProxyCard {
  id: string;
  type: 'admin_open_proxy';
  tripId?: string;
  tripCode?: string;
  reason?: string;
}

export interface AiAdminNavigateCard {
  id: string;
  type: 'admin_navigation';
  section: AiAdminSectionTarget;
  bookingSearch?: string;
}

export type AiActionCard =
  | AiTripsCard
  | AiFacilityCard
  | AiEstimateCard
  | AiBookingDraftCard
  | AiLoyaltyPromoCard
  | AiTrackingCard
  | AiEditBookingCard
  | AiPreferencesCard
  | AiNavigationCard
  | AiAuthRequiredCard
  | AiAdminStatusCard
  | AiAdminBulkDispatchCard
  | AiAdminBulkArriveCard
  | AiAdminFxUpdateCard
  | AiAdminPaymentCard
  | AiAdminExpenseCard
  | AiAdminShiftCard
  | AiAdminTripCard
  | AiAdminOpsBriefingCard
  | AiAdminMessageDraftCard
  | AiAdminRecordsCard
  | AiAdminOpenProxyCard
  | AiAdminNavigateCard;

export type AiClientEffect =
  | {
      type: 'update_preferences';
      patch: { showMmkEquivalent?: boolean; displayCurrency?: 'NATIVE' | CurrencyCode };
    }
  | {
      type: 'navigate_to_tab';
      tab: AiTabTarget;
    }
  | {
      type: 'admin_navigate';
      section: AiAdminSectionTarget;
      bookingSearch?: string;
    }
  | {
      type: 'admin_open_proxy_booking';
      tripId?: string;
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

export interface AiAdminInvoiceSummary {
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
  status: Invoice['status'];
  dueDate?: string;
  createdAt: string;
}

export interface AiAdminExpenseSummary {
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

export interface AiAdminShiftSummary {
  id: string;
  registerName: string;
  currency: CurrencyCode;
  status: CashShift['status'];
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

export interface AiAdminPaymentSummary {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  trackingCode: string;
  customerName: string;
  currency: CurrencyCode;
  amount: number;
  amountMmkSnapshot: number;
  method: PaymentMethod;
  isRefund: boolean;
  referenceNumber?: string;
  paidAt: string;
}

export interface AiAdminCustomerSummary {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: 'user' | 'admin';
}

export interface AiAdminOpsSnapshot {
  invoices: AiAdminInvoiceSummary[];
  payments: AiAdminPaymentSummary[];
  expenses: AiAdminExpenseSummary[];
  shifts: AiAdminShiftSummary[];
  customers: AiAdminCustomerSummary[];
}

export interface AiLoyaltySnapshot {
  points: number;
  tier: LoyaltyTierName;
  discountPercent: number;
  nextTier: LoyaltyTierName | null;
  pointsToNextTier: number;
  progressPercent: number;
  pointsPerDelivery: number;
  tiers: LoyaltyConfig['tiers'];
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
  loyalty?: AiLoyaltySnapshot;
  promoCodes?: PromoCode[];
  adminOps?: AiAdminOpsSnapshot;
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

export interface AdminFinanceSources {
  invoices: Invoice[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  shifts: CashShift[];
  users?: UserAccount[];
}

export const BURMESE_REGEX = /[\u1000-\u109F]/;

export function isBurmeseText(text: string): boolean {
  return BURMESE_REGEX.test(text);
}

/**
 * Pure deterministic summary helper for live Admin Ops KPIs.
 * Shared across unit tests and UI components for exact figures.
 */
export function computeAdminOpsSummary(params: {
  bookings: PackageBooking[];
  trips: ShipmentTrip[];
  invoices?: AiAdminInvoiceSummary[];
  payments?: AiAdminPaymentSummary[];
  expenses?: AiAdminExpenseSummary[];
  shifts?: AiAdminShiftSummary[];
  fxToMmk?: Record<string, number>;
}): Omit<AiAdminOpsBriefingCard, 'id' | 'type'> {
  const {
    bookings,
    trips,
    invoices = [],
    payments = [],
    expenses = [],
    shifts = [],
    fxToMmk = {},
  } = params;

  const toMmk = (amount: number, currency: CurrencyCode, snap?: number) => {
    if (currency === 'MMK') return Math.round(amount);
    const rate = snap && snap > 0 ? snap : fxToMmk[currency] || 1;
    return Math.round(amount * rate);
  };

  let bookedCount = 0;
  let receivedCount = 0;
  let inTransitCount = 0;
  let readyForPickupCount = 0;
  let deliveredCount = 0;

  for (const b of bookings) {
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
    (sum, p) => sum + (p.isRefund ? -Math.abs(p.amountMmkSnapshot) : Math.abs(p.amountMmkSnapshot)),
    0,
  );
  const totalExpensesMmk = expenses.reduce((sum, e) => sum + Math.abs(e.amountMmkSnapshot), 0);
  const openShiftCount = shifts.filter((s) => s.status === 'open').length;

  const dispatchReadyTrips = trips
    .map((t) => {
      const eff = resolveEffectiveTripStatus(t);
      if (eff === 'departed' || eff === 'arrived') return null;
      const rec = bookings.filter((b) => b.tripId === t.id && b.status === 'received').length;
      if (rec === 0) return null;
      return {
        tripId: t.id,
        tripCode: t.tripCode,
        receivedCount: rec,
        status: eff,
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null)
    .slice(0, 6);

  const arriveReadyTrips = trips
    .map((t) => {
      if (t.status !== 'departed') return null;
      const transit = bookings.filter((b) => b.tripId === t.id && b.status === 'in_transit').length;
      if (transit === 0) return null;
      return {
        tripId: t.id,
        tripCode: t.tripCode,
        inTransitCount: transit,
      };
    })
    .filter((v): v is NonNullable<typeof v> => v !== null)
    .slice(0, 6);

  return {
    totalBookings: bookings.length,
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
    openShiftCount,
    dispatchReadyTrips,
    arriveReadyTrips,
  };
}

export function buildAiAppContext(
  state: AppDataState,
  currentUser: UserAccount | null,
  adminFinance?: AdminFinanceSources,
  loyaltyOpts?: { promoCodes?: PromoCode[]; loyaltyConfig?: LoyaltyConfig },
): AiAssistantContextSnapshot {
  const isAdmin = currentUser?.role === 'admin';
  const sortedTrips = sortTripsByNearestDeparture(state.trips);
  const visibleBookings = currentUser
    ? isAdmin
      ? state.bookings
      : state.bookings.filter((b) => b.userId === currentUser.id)
    : [];

  const resolvedLoyaltyConfig = normalizeLoyaltyConfig(
    loyaltyOpts?.loyaltyConfig ?? state.settings.loyaltyConfig ?? DEFAULT_LOYALTY_CONFIG,
  );
  const tierStatus = computeUserTierStatus(currentUser?.points ?? 0, resolvedLoyaltyConfig);
  const allPromos = loyaltyOpts?.promoCodes ?? state.promoCodes ?? [];

  const base: AiAssistantContextSnapshot = {
    facilities: state.facilities,
    shipmentTrips: sortedTrips,
    currentUserBookings: visibleBookings,
    settings: {
      showMmkEquivalent: state.settings.showMmkEquivalent,
      displayCurrency: state.settings.displayCurrency,
      fxToMmk: { ...state.settings.customFxToMmk, MMK: 1 },
      language: state.settings.language,
    },
    loyalty: {
      points: tierStatus.points,
      tier: tierStatus.tier,
      discountPercent: tierStatus.discountPercent,
      nextTier: tierStatus.nextTier,
      pointsToNextTier: tierStatus.pointsToNextTier,
      progressPercent: tierStatus.progressPercent,
      pointsPerDelivery: resolvedLoyaltyConfig.pointsPerDelivery,
      tiers: resolvedLoyaltyConfig.tiers,
    },
    promoCodes: isAdmin
      ? allPromos.slice(0, 60)
      : allPromos.filter((p) => p.isActive).slice(0, 40),
  };

  // Strictly role-gated: financial/POS/customer ops snapshot is ONLY sent for authenticated admins.
  if (isAdmin && adminFinance) {
    base.adminOps = {
      invoices: adminFinance.invoices.slice(0, 120).map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        bookingId: inv.bookingId,
        trackingCode: inv.trackingCode,
        tripId: inv.tripId,
        customerName: inv.customerName,
        customerPhone: inv.customerPhone,
        currency: inv.currency,
        mmkFxRateSnapshot: inv.mmkFxRateSnapshot,
        grandTotal: inv.grandTotal,
        paidAmount: inv.paidAmount,
        balanceDue: inv.balanceDue,
        status: inv.status,
        dueDate: inv.dueDate,
        createdAt: inv.createdAt,
      })),
      payments: adminFinance.payments.slice(0, 80).map((p) => ({
        id: p.id,
        invoiceId: p.invoiceId,
        invoiceNumber: p.invoiceNumber,
        trackingCode: p.trackingCode,
        customerName: p.customerName,
        currency: p.currency,
        amount: p.amount,
        amountMmkSnapshot: p.amountMmkSnapshot,
        method: p.method,
        isRefund: p.isRefund,
        referenceNumber: p.referenceNumber,
        paidAt: p.paidAt,
      })),
      expenses: adminFinance.expenses.slice(0, 80).map((e) => ({
        id: e.id,
        category: e.category,
        description: e.description,
        amount: e.amount,
        currency: e.currency,
        amountMmkSnapshot: e.amountMmkSnapshot,
        tripId: e.tripId,
        tripCode: e.tripCode,
        vendor: e.vendor,
        incurredAt: e.incurredAt,
      })),
      shifts: adminFinance.shifts.slice(0, 20).map((s) => ({
        id: s.id,
        registerName: s.registerName,
        currency: s.currency,
        status: s.status,
        openingFloat: s.openingFloat,
        cashCollected: s.cashCollected,
        transferCollected: s.transferCollected,
        cardCollected: s.cardCollected,
        walletCollected: s.walletCollected,
        cashRefunds: s.cashRefunds,
        pettyCashTotal: s.pettyCashTotal,
        openedAt: s.openedAt,
        expectedClosingCash: s.expectedClosingCash,
        actualClosingCash: s.actualClosingCash,
        variance: s.variance,
      })),
      customers: (adminFinance.users ?? state.users).slice(0, 100).map((u) => ({
        id: u.id,
        name: u.name,
        phone: u.phone,
        email: u.email,
        role: u.role,
      })),
    };
  }

  return base;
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

const TOOL_LABELS: Record<string, string> = {
  get_upcoming_trips: 'Upcoming Trips',
  get_facility_info: 'Hub Info',
  copy_warehouse_address: 'Hub Address',
  estimate_shipping_cost: 'Cost Estimate',
  prepare_booking_draft: 'Booking Draft',
  check_loyalty_and_promos: 'Loyalty & Promos',
  track_my_packages: 'Package Tracker',
  edit_my_booking_draft: 'Edit Booking',
  update_preferences: 'Preferences',
  navigate_to_tab: 'Navigation',
  admin_get_ops_briefing: 'Ops Briefing',
  admin_search_records: 'Record Search',
  admin_update_package_status: 'Status Update',
  admin_bulk_dispatch_trip: 'Bulk Dispatch',
  admin_bulk_arrive_trip: 'Bulk Arrive',
  admin_update_fx_rates: 'FX Rates',
  admin_record_payment: 'POS Payment',
  admin_log_expense: 'Expense Log',
  admin_manage_cash_shift: 'Cash Shift',
  admin_upsert_trip: 'Trip Setup',
  admin_open_proxy_booking: 'Proxy Booking',
  admin_navigate_section: 'Admin Nav',
  admin_draft_customer_message: 'Customer Slip',
};

export function formatToolLabel(name: string): string {
  return TOOL_LABELS[name] || name.replace(/^admin_/, '').replace(/_/g, ' ');
}

export function detectToolStatusLabel(message: string, lang: 'en' | 'my' = 'en'): string {
  const my = isBurmeseText(message) || lang === 'my';
  const q = message.toLowerCase();
  if (/point|tier|loyalty|reward|silver|gold|vip|promo|coupon|voucher|discount|code|ပရိုမို|အမှတ်|လျှော့ဈေး|အဆင့်/.test(q)) {
    return my ? 'Loyalty အမှတ်နှင့် ပရိုမိုကုဒ်များ စစ်ဆေးနေပါသည်...' : 'Checking loyalty tier & promo codes...';
  }
  if (/fx|exchange|rate|usd|thb|jpy|krw|sgd|eur|cny|ငွေလဲ|ဒေါ်လာ|ဘတ်/.test(q)) {
    return my ? 'ငွေလဲနှုန်း အချက်အလက် ပြင်ဆင်နေပါသည်...' : 'Preparing exchange rate update...';
  }
  if (/briefing|summary|kpi|report|today|unpaid|a\/r|profit|revenue|overview|အစီရင်ခံ|အကျဉ်း|မပေးရသေး/.test(q)) {
    return my ? 'လုပ်ငန်းအကျဉ်းချုပ် တွက်ချက်နေပါသည်...' : 'Analyzing live operations & finance...';
  }
  if (/pay|payment|invoice|receipt|refund|transfer|ငွေပေး|ဘောင်ချာ/.test(q)) {
    return my ? 'ငွေပေးချေမှု အချက်အလက် စစ်ဆေးနေပါသည်...' : 'Checking invoice & payment details...';
  }
  if (/expense|cost log|fuel|customs|linehaul|အသုံးစရိတ်|ကုန်ကျစရိတ်/.test(q)) {
    return my ? 'အသုံးစရိတ် မှတ်တမ်း ပြင်ဆင်နေပါသည်...' : 'Preparing expense entry...';
  }
  if (/shift|drawer|register|open shift|close shift|ငွေသိမ်း|ဆိုင်း/.test(q)) {
    return my ? 'Cash Shift အခြေအနေ စစ်ဆေးနေပါသည်...' : 'Checking cash drawer shift...';
  }
  if (/dispatch|bulk|depart|arrive|ပို့ထုတ်|ရောက်ရှိ/.test(q)) {
    return my ? 'လေယာဉ်ခရီးစဉ် အချက်အလက် စစ်ဆေးနေပါသည်...' : 'Checking trip dispatch queue...';
  }
  if (/track|my package|where is|parcel status|search|find|ပါဆယ်.*လမ်းကြောင်း|ခြေရာခံ|ရှာ/.test(q)) {
    return my ? 'ပါဆယ်နှင့် မှတ်တမ်းများ ရှာဖွေနေပါသည်...' : 'Searching packages & records...';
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
