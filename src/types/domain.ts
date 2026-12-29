export type CurrencyCode = 'USD' | 'EUR' | 'JPY' | 'KRW' | 'SGD' | 'CNY' | 'THB' | 'MMK';

export type RegionCode = 'US' | 'EU' | 'JP' | 'KR' | 'SG' | 'CN' | 'TH' | 'MM';

export type TripStatus = 'scheduled' | 'boarding' | 'departed' | 'arrived';

export type PackageStatus =
  | 'booked'
  | 'received'
  | 'in_transit'
  | 'ready_for_pickup'
  | 'delivered'
  | 'cancelled';

export type PosIntakeStage =
  | 'booked'
  | 'received_warehouse'
  | 'weighed_invoiced'
  | 'paid'
  | 'in_transit'
  | 'arrived'
  | 'ready_for_pickup'
  | 'delivered'
  | 'cancelled';

export type BookingSource = 'app' | 'walk_in' | 'phone' | 'social_media';

export interface VolumetricDimensions {
  length: number;
  width: number;
  height: number;
}

export interface BookingAddOn {
  id: string;
  label: string;
  amount: number;
}

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'refunded' | 'void';

export type DiscountType = 'flat' | 'percent';

export type InvoiceLineCategory =
  | 'freight'
  | 'weight_adjustment'
  | 'repackaging'
  | 'customs_duty'
  | 'storage'
  | 'local_delivery'
  | 'insurance'
  | 'fragile_handling'
  | 'refund_adjustment'
  | 'other';

export interface InvoiceLineItem {
  id: string;
  description: string;
  category: InvoiceLineCategory;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  taxable?: boolean;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  bookingId: string;
  trackingCode: string;
  tripId: string;
  userId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  bookingSource: BookingSource;
  currency: CurrencyCode;
  mmkFxRateSnapshot: number;
  lineItems: InvoiceLineItem[];
  subtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  taxRatePercent: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
  dueDate?: string;
  notes?: string;
  createdByAdminId: string;
  createdByAdminName: string;
  updatedByAdminId?: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'mobile_wallet' | 'split';

export interface PaymentSplitPart {
  method: Exclude<PaymentMethod, 'split'>;
  amount: number;
  referenceNumber?: string;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  bookingId: string;
  trackingCode: string;
  tripId: string;
  userId: string;
  customerName: string;
  currency: CurrencyCode;
  mmkFxRateSnapshot: number;
  amount: number;
  amountMmkSnapshot: number;
  method: PaymentMethod;
  splitParts?: PaymentSplitPart[];
  referenceNumber?: string;
  shiftId?: string;
  isRefund: boolean;
  notes?: string;
  receivedByAdminId: string;
  receivedByAdminName: string;
  paidAt: string;
  createdAt: string;
}

export type ExpenseCategory =
  | 'air_sea_linehaul'
  | 'customs'
  | 'packaging'
  | 'fuel'
  | 'staff'
  | 'rent'
  | 'misc';

export interface ExpenseRecord {
  id: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  mmkFxRateSnapshot: number;
  amountMmkSnapshot: number;
  tripId?: string;
  tripCode?: string;
  shiftId?: string;
  vendor?: string;
  referenceNumber?: string;
  incurredAt: string;
  createdByAdminId: string;
  createdByAdminName: string;
  createdAt: string;
  updatedAt: string;
}

export interface CashShift {
  id: string;
  registerName: string;
  currency: CurrencyCode;
  openedByAdminId: string;
  openedByAdminName: string;
  openedAt: string;
  openingFloat: number;
  status: 'open' | 'closed';
  closedByAdminId?: string;
  closedByAdminName?: string;
  closedAt?: string;
  expectedClosingCash?: number;
  actualClosingCash?: number;
  variance?: number;
  cashCollected: number;
  transferCollected: number;
  cardCollected: number;
  walletCollected: number;
  cashRefunds: number;
  pettyCashTotal: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type AuditActionType =
  | 'proxy_booking_created'
  | 'invoice_created'
  | 'invoice_updated'
  | 'invoice_discounted'
  | 'invoice_voided'
  | 'payment_recorded'
  | 'payment_refunded'
  | 'expense_logged'
  | 'expense_deleted'
  | 'shift_opened'
  | 'shift_closed'
  | 'package_status_changed'
  | 'bulk_csv_imported';

export interface AuditLogEntry {
  id: string;
  action: AuditActionType;
  entityType: 'booking' | 'invoice' | 'payment' | 'expense' | 'shift' | 'import';
  entityId: string;
  entityLabel: string;
  actorAdminId: string;
  actorAdminName: string;
  summary: string;
  details?: string;
  createdAt: string;
}

export type UserRole = 'user' | 'admin';

export type AuthProviderType = 'email' | 'google';

export type UserGender = 'male' | 'female' | 'other';

export interface RateCardItem {
  id: string;
  itemType: string;
  unit: 'kg' | 'piece' | 'box';
  rate: number;
  minCharge?: number;
  note?: string;
}

export interface Facility {
  id: string;
  code: string;
  region: RegionCode;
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
  operatingHours: string;
  addressFormatTips?: string;
}

export interface ShipmentTrip {
  id: string;
  tripCode: string;
  facilityId: string;
  originCity: string;
  destinationCity: string;
  departureDate: string; // ISO date string YYYY-MM-DDTHH:mm:ssZ
  cutoffDate: string;
  estimatedDurationDays: string;
  status: TripStatus;
  departedAt?: string;
  rateCard: RateCardItem[];
}

export interface PackageItem {
  id: string;
  rateCardItemId: string;
  itemType: string;
  unit: 'kg' | 'piece' | 'box';
  quantity: number;
  unitRate: number;
  lineTotal: number;
  description?: string;
}

export interface TrackingEvent {
  status: PackageStatus;
  timestamp: string;
  location: string;
  note: string;
}

export interface PackageBooking {
  id: string;
  trackingCode: string;
  tripId: string;
  facilityId: string;
  userId: string;
  recipientName: string;
  recipientPhone: string;
  deliveryNotes?: string;
  currency: CurrencyCode;
  mmkFxRateSnapshot: number;
  items: PackageItem[];
  subtotal: number;
  handlingFee: number;
  totalAmount: number;
  totalMmkSnapshot: number;
  pricingConfirmed: boolean;
  confirmedWeightKg?: number;
  confirmedAt?: string;
  confirmedBy?: string;
  status: PackageStatus;
  createdAt: string;
  updatedAt: string;
  timeline: TrackingEvent[];
  // Proxy Booking & POS Extensions (optional for backwards compatibility)
  bookingSource?: BookingSource;
  createdByAdminId?: string;
  isWalkInCustomer?: boolean;
  customerEmail?: string;
  customerAddress?: string;
  declaredValue?: number;
  dimensionsCm?: VolumetricDimensions;
  volumetricWeightKg?: number;
  addOns?: BookingAddOn[];
  adminNotes?: string;
  invoiceId?: string;
  paymentStatus?: InvoiceStatus;
  intakeStage?: PosIntakeStage;
  // Loyalty & Promo Discounts
  subtotalAmount?: number;
  tierDiscountPercent?: number;
  tierDiscountAmount?: number;
  promoCodeUsed?: string;
  promoDiscountAmount?: number;
  finalTotalAmount?: number;
  pointsEarned?: number;
  pointsAwarded?: boolean;
}

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  passwordHash: string; // demo-only local storage field
  phone: string;
  gender?: UserGender;
  country?: string;
  city?: string;
  role: UserRole;
  authProvider: AuthProviderType;
  avatarUrl?: string; // Google photo URL or legacy avatar URL
  avatarSeed: string; // random immutable DiceBear seed
  avatarPresetIndex?: number; // legacy fallback pattern index
  points?: number;
  createdAt: string;
}

export type LoyaltyTierName = 'Standard' | 'Silver' | 'Gold' | 'VIP';

export interface LoyaltyTierConfig {
  tier: LoyaltyTierName;
  minPoints: number;
  discountPercent: number;
}

export interface LoyaltyConfig {
  pointsPerDelivery: number;
  tiers: LoyaltyTierConfig[];
}

export type PromoDiscountType = 'percentage' | 'fixed_mmk';

export interface PromoCode {
  id: string;
  code: string;
  description: string;
  discountType: PromoDiscountType;
  value: number;
  facilityId?: string | 'ALL';
  minOrderMmk?: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface PointTransaction {
  id: string;
  userId: string;
  bookingId?: string;
  trackingCode?: string;
  points: number;
  reason: string;
  type: 'earned' | 'adjusted';
  createdAt: string;
}

export interface RewardNotification {
  id: string;
  userId: string;
  trackingCode: string;
  bookingId?: string;
  routeSummary?: string;
  pointsEarned: number;
  totalPoints: number;
  tierName: LoyaltyTierName;
  completedAt: string;
  seen: boolean;
}

export type AppLanguage = 'en' | 'my';
export type AppTheme = 'light' | 'dark';

export interface AppSettings {
  showMmkEquivalent: boolean;
  displayCurrency: 'NATIVE' | CurrencyCode;
  customFxToMmk: Record<Exclude<CurrencyCode, 'MMK'>, number>;
  loyaltyConfig?: LoyaltyConfig;
  language: AppLanguage;
  theme: AppTheme;
}

export interface AppDataState {
  facilities: Facility[];
  trips: ShipmentTrip[];
  bookings: PackageBooking[];
  users: UserAccount[];
  settings: AppSettings;
  promoCodes?: PromoCode[];
  pointTransactions?: PointTransaction[];
}

export interface CargoRepository {
  loadState(): Promise<AppDataState>;
  saveState(state: AppDataState): Promise<void>;
  resetState(): Promise<AppDataState>;
}

export interface AuthSession {
  userId: string;
  signedInAt: string;
}

export interface AuthProvider {
  getSession(): Promise<AuthSession | null>;
  saveSession(session: AuthSession | null): Promise<void>;
  getGoogleDemoProfile(): { name: string; email: string; picture: string };
}
