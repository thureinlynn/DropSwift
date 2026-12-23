export type CurrencyCode = 'USD' | 'EUR' | 'JPY' | 'KRW' | 'SGD' | 'CNY' | 'THB' | 'MMK';

export type RegionCode = 'US' | 'EU' | 'JP' | 'KR' | 'SG' | 'CN' | 'TH';

export type TripStatus = 'scheduled' | 'boarding' | 'departed' | 'arrived';

export type PackageStatus =
  | 'booked'
  | 'received'
  | 'in_transit'
  | 'ready_for_pickup'
  | 'delivered';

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
  currency: Exclude<CurrencyCode, 'MMK'>;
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
  currency: Exclude<CurrencyCode, 'MMK'>;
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
  avatarUrl?: string; // legacy field kept optional for storage compatibility
  avatarSeed: string; // random immutable DiceBear seed
  avatarPresetIndex?: number; // legacy fallback pattern index
  createdAt: string;
}

export type AppLanguage = 'en' | 'my';
export type AppTheme = 'light' | 'dark';

export interface AppSettings {
  showMmkEquivalent: boolean;
  displayCurrency: 'NATIVE' | CurrencyCode;
  customFxToMmk: Record<Exclude<CurrencyCode, 'MMK'>, number>;
  language: AppLanguage;
  theme: AppTheme;
}

export interface AppDataState {
  facilities: Facility[];
  trips: ShipmentTrip[];
  bookings: PackageBooking[];
  users: UserAccount[];
  settings: AppSettings;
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
