import type {
  CurrencyCode,
  LoyaltyConfig,
  LoyaltyTierConfig,
  LoyaltyTierName,
  PackageBooking,
  PromoCode,
} from '../types/domain';
import { convertToMmk } from './currency';
import { addMoney, roundCurrencyAmount, subtractMoney } from './posAccounting';

export const DEFAULT_LOYALTY_TIERS: LoyaltyTierConfig[] = [
  { tier: 'Standard', minPoints: 0, discountPercent: 0 },
  { tier: 'Silver', minPoints: 50, discountPercent: 3 },
  { tier: 'Gold', minPoints: 150, discountPercent: 5 },
  { tier: 'VIP', minPoints: 300, discountPercent: 10 },
];

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  pointsPerDelivery: 10,
  tiers: DEFAULT_LOYALTY_TIERS.map((t) => ({ ...t })),
};

const TIER_ORDER: LoyaltyTierName[] = ['Standard', 'Silver', 'Gold', 'VIP'];

export function normalizeLoyaltyConfig(raw?: Partial<LoyaltyConfig> | null): LoyaltyConfig {
  const pointsPerDeliveryRaw = Number(raw?.pointsPerDelivery);
  const pointsPerDelivery =
    Number.isFinite(pointsPerDeliveryRaw) && pointsPerDeliveryRaw >= 0
      ? Math.round(pointsPerDeliveryRaw)
      : DEFAULT_LOYALTY_CONFIG.pointsPerDelivery;

  const incomingByName = new Map<LoyaltyTierName, Partial<LoyaltyTierConfig>>();
  if (Array.isArray(raw?.tiers)) {
    for (const item of raw.tiers) {
      if (item && TIER_ORDER.includes(item.tier as LoyaltyTierName)) {
        incomingByName.set(item.tier as LoyaltyTierName, item);
      }
    }
  }

  const normalizedTiers = TIER_ORDER.map((tierName, idx) => {
    const def = DEFAULT_LOYALTY_TIERS[idx];
    const custom = incomingByName.get(tierName);
    const minPtsRaw = Number(custom?.minPoints);
    const discRaw = Number(custom?.discountPercent);
    const minPoints =
      tierName === 'Standard'
        ? 0
        : Number.isFinite(minPtsRaw) && minPtsRaw >= 0
          ? Math.round(minPtsRaw)
          : def.minPoints;
    const discountPercent =
      Number.isFinite(discRaw) && discRaw >= 0
        ? Number(Math.min(50, discRaw).toFixed(1))
        : def.discountPercent;
    return {
      tier: tierName,
      minPoints,
      discountPercent,
    };
  }).sort((a, b) => a.minPoints - b.minPoints);

  return {
    pointsPerDelivery,
    tiers: normalizedTiers,
  };
}

export interface UserTierStatus {
  points: number;
  tier: LoyaltyTierName;
  discountPercent: number;
  nextTier: LoyaltyTierName | null;
  nextTierMinPoints: number | null;
  pointsToNextTier: number;
  progressPercent: number;
  currentTierMinPoints: number;
}

export function computeUserTierStatus(
  pointsInput?: number | null,
  config?: Partial<LoyaltyConfig> | null,
): UserTierStatus {
  const safePoints = Math.max(0, Math.floor(Number(pointsInput) || 0));
  const normalized = normalizeLoyaltyConfig(config);
  const tiers = normalized.tiers;

  let activeIdx = 0;
  for (let i = 0; i < tiers.length; i += 1) {
    if (safePoints >= tiers[i].minPoints) {
      activeIdx = i;
    }
  }

  const current = tiers[activeIdx] ?? tiers[0];
  const next = activeIdx < tiers.length - 1 ? tiers[activeIdx + 1] : null;

  if (!next) {
    return {
      points: safePoints,
      tier: current.tier,
      discountPercent: current.discountPercent,
      nextTier: null,
      nextTierMinPoints: null,
      pointsToNextTier: 0,
      progressPercent: 100,
      currentTierMinPoints: current.minPoints,
    };
  }

  const span = Math.max(1, next.minPoints - current.minPoints);
  const gainedInSpan = Math.max(0, safePoints - current.minPoints);
  const progressPercent = Math.min(100, Math.max(0, Math.round((gainedInSpan / span) * 100)));

  return {
    points: safePoints,
    tier: current.tier,
    discountPercent: current.discountPercent,
    nextTier: next.tier,
    nextTierMinPoints: next.minPoints,
    pointsToNextTier: Math.max(0, next.minPoints - safePoints),
    progressPercent,
    currentTierMinPoints: current.minPoints,
  };
}

export type PromoValidationErrorCode =
  | 'EMPTY'
  | 'NOT_FOUND'
  | 'INACTIVE'
  | 'EXPIRED'
  | 'MAX_USES_REACHED'
  | 'FACILITY_MISMATCH'
  | 'MIN_ORDER_NOT_MET';

export type PromoValidationResult =
  | {
      valid: true;
      promo: PromoCode;
      normalizedCode: string;
    }
  | {
      valid: false;
      normalizedCode: string;
      reasonCode: PromoValidationErrorCode;
      reason: string;
    };

export function validatePromoCode(params: {
  promoCodes: PromoCode[];
  codeInput: string;
  facilityId: string;
  subtotalMmk: number;
  nowMs?: number;
}): PromoValidationResult {
  const normalizedCode = (params.codeInput || '').trim().toUpperCase();
  if (!normalizedCode) {
    return {
      valid: false,
      normalizedCode,
      reasonCode: 'EMPTY',
      reason: 'Please enter a promo code.',
    };
  }

  const match = (params.promoCodes || []).find(
    (p) => (p.code || '').trim().toUpperCase() === normalizedCode,
  );
  if (!match) {
    return {
      valid: false,
      normalizedCode,
      reasonCode: 'NOT_FOUND',
      reason: `Promo code "${normalizedCode}" does not exist.`,
    };
  }

  if (!match.isActive) {
    return {
      valid: false,
      normalizedCode,
      reasonCode: 'INACTIVE',
      reason: `Promo code "${normalizedCode}" is currently paused.`,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const expiresMs = Date.parse(match.expiresAt);
  if (Number.isFinite(expiresMs) && expiresMs < nowMs) {
    return {
      valid: false,
      normalizedCode,
      reasonCode: 'EXPIRED',
      reason: `Promo code "${normalizedCode}" has expired.`,
    };
  }

  if (match.maxUses > 0 && match.usedCount >= match.maxUses) {
    return {
      valid: false,
      normalizedCode,
      reasonCode: 'MAX_USES_REACHED',
      reason: `Promo code "${normalizedCode}" has reached its maximum redemptions (${match.maxUses}).`,
    };
  }

  const promoFacility = (match.facilityId || 'ALL').trim();
  if (promoFacility !== 'ALL' && promoFacility !== params.facilityId) {
    return {
      valid: false,
      normalizedCode,
      reasonCode: 'FACILITY_MISMATCH',
      reason: `Promo code "${normalizedCode}" is not valid for this shipping hub.`,
    };
  }

  const minOrderMmk = Math.max(0, Number(match.minOrderMmk) || 0);
  if (minOrderMmk > 0 && params.subtotalMmk < minOrderMmk) {
    return {
      valid: false,
      normalizedCode,
      reasonCode: 'MIN_ORDER_NOT_MET',
      reason: `Minimum order of ${minOrderMmk.toLocaleString()} MMK required for "${normalizedCode}".`,
    };
  }

  return {
    valid: true,
    promo: match,
    normalizedCode,
  };
}

export interface BookingDiscountCalculation {
  subtotalAmount: number;
  handlingFee: number;
  tierDiscountPercent: number;
  tierDiscountAmount: number;
  afterTierAmount: number;
  promoCodeUsed?: string;
  promoDiscountAmount: number;
  finalTotalAmount: number;
  finalTotalMmk: number;
}

export function calculateBookingDiscounts(params: {
  subtotal: number;
  handlingFee?: number;
  currency: CurrencyCode;
  fxRateToMmk: number;
  tierDiscountPercent?: number;
  promo?: PromoCode | null;
}): BookingDiscountCalculation {
  const subtotalAmount = roundCurrencyAmount(Math.max(0, Number(params.subtotal) || 0), params.currency);
  const handlingFee = roundCurrencyAmount(Math.max(0, Number(params.handlingFee) || 0), params.currency);
  const tierDiscountPercent = Math.max(0, Math.min(50, Number(params.tierDiscountPercent) || 0));

  const tierDiscountAmount = roundCurrencyAmount(
    subtotalAmount * (tierDiscountPercent / 100),
    params.currency,
  );
  const afterTierAmount = Math.max(
    0,
    subtractMoney(subtotalAmount, tierDiscountAmount, params.currency),
  );

  let promoDiscountAmount = 0;
  let promoCodeUsed: string | undefined;

  if (params.promo) {
    promoCodeUsed = params.promo.code.trim().toUpperCase();
    let rawPromoDiscount = 0;
    if (params.promo.discountType === 'percentage') {
      const pct = Math.max(0, Math.min(100, Number(params.promo.value) || 0));
      rawPromoDiscount = afterTierAmount * (pct / 100);
    } else {
      // fixed_mmk
      const mmkOff = Math.max(0, Number(params.promo.value) || 0);
      const safeFx =
        params.currency === 'MMK'
          ? 1
          : Number(params.fxRateToMmk) > 0
            ? Number(params.fxRateToMmk)
            : 1;
      rawPromoDiscount = mmkOff / safeFx;
    }
    const roundedPromo = roundCurrencyAmount(rawPromoDiscount, params.currency);
    promoDiscountAmount = Math.min(afterTierAmount, Math.max(0, roundedPromo));
  }

  const discountedSubtotal = Math.max(
    0,
    subtractMoney(afterTierAmount, promoDiscountAmount, params.currency),
  );
  const finalTotalAmount = addMoney(discountedSubtotal, handlingFee, params.currency);
  const finalTotalMmk = convertToMmk(finalTotalAmount, params.currency, params.fxRateToMmk);

  return {
    subtotalAmount,
    handlingFee,
    tierDiscountPercent,
    tierDiscountAmount,
    afterTierAmount,
    promoCodeUsed,
    promoDiscountAmount,
    finalTotalAmount,
    finalTotalMmk,
  };
}

export function calculateNextBookingPointsAward(
  booking: Pick<PackageBooking, 'userId' | 'pointsAwarded' | 'isWalkInCustomer'>,
  config?: Partial<LoyaltyConfig> | null,
): number {
  if (booking.pointsAwarded === true) return 0;
  if (booking.isWalkInCustomer === true) return 0;
  const uid = (booking.userId || '').trim();
  if (!uid || uid.startsWith('walk-in')) return 0;
  return normalizeLoyaltyConfig(config).pointsPerDelivery;
}
