import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppDataState, PromoCode, UserAccount } from '../types/domain';
import {
  buildAiAppContext,
  detectToolStatusLabel,
  formatToolLabel,
} from '../lib/aiAssistant';
import {
  DEFAULT_LOYALTY_CONFIG,
  calculateBookingDiscounts,
  calculateNextBookingPointsAward,
  computeUserTierStatus,
  normalizeLoyaltyConfig,
  validatePromoCode,
} from './loyalty';

const SAMPLE_PROMOS: PromoCode[] = [
  {
    id: 'promo-welcome10',
    code: 'WELCOME10',
    description: '10% off any route',
    discountType: 'percentage',
    value: 10,
    facilityId: 'ALL',
    maxUses: 100,
    usedCount: 5,
    expiresAt: '2028-12-31T23:59:59Z',
    isActive: true,
  },
  {
    id: 'promo-bkk5',
    code: 'BKK5OFF',
    description: '5% off Bangkok route',
    discountType: 'percentage',
    value: 5,
    facilityId: 'fac-th',
    maxUses: 50,
    usedCount: 10,
    expiresAt: '2028-12-31T23:59:59Z',
    isActive: true,
  },
  {
    id: 'promo-save5k',
    code: 'SAVE5000',
    description: '5,000 MMK off min 100k order',
    discountType: 'fixed_mmk',
    value: 5000,
    facilityId: 'ALL',
    minOrderMmk: 100000,
    maxUses: 50,
    usedCount: 1,
    expiresAt: '2028-12-31T23:59:59Z',
    isActive: true,
  },
  {
    id: 'promo-expired',
    code: 'OLD2025',
    description: 'Expired promo',
    discountType: 'percentage',
    value: 20,
    facilityId: 'ALL',
    maxUses: 10,
    usedCount: 0,
    expiresAt: '2024-01-01T00:00:00Z',
    isActive: true,
  },
  {
    id: 'promo-paused',
    code: 'PAUSED15',
    description: 'Paused promo',
    discountType: 'percentage',
    value: 15,
    facilityId: 'ALL',
    maxUses: 10,
    usedCount: 0,
    expiresAt: '2028-12-31T23:59:59Z',
    isActive: false,
  },
  {
    id: 'promo-maxed',
    code: 'LIMIT1',
    description: 'Maxed promo',
    discountType: 'percentage',
    value: 10,
    facilityId: 'ALL',
    maxUses: 1,
    usedCount: 1,
    expiresAt: '2028-12-31T23:59:59Z',
    isActive: true,
  },
];

test('computeUserTierStatus respects default boundaries 0, 49, 50, 149, 150, 299, 300+', () => {
  const s0 = computeUserTierStatus(0);
  assert.equal(s0.tier, 'Standard');
  assert.equal(s0.discountPercent, 0);
  assert.equal(s0.nextTier, 'Silver');
  assert.equal(s0.pointsToNextTier, 50);

  const s49 = computeUserTierStatus(49);
  assert.equal(s49.tier, 'Standard');
  assert.equal(s49.pointsToNextTier, 1);

  const s50 = computeUserTierStatus(50);
  assert.equal(s50.tier, 'Silver');
  assert.equal(s50.discountPercent, 3);
  assert.equal(s50.nextTier, 'Gold');
  assert.equal(s50.pointsToNextTier, 100);

  const s149 = computeUserTierStatus(149);
  assert.equal(s149.tier, 'Silver');

  const s150 = computeUserTierStatus(150);
  assert.equal(s150.tier, 'Gold');
  assert.equal(s150.discountPercent, 5);
  assert.equal(s150.nextTier, 'VIP');

  const s299 = computeUserTierStatus(299);
  assert.equal(s299.tier, 'Gold');
  assert.equal(s299.pointsToNextTier, 1);

  const s350 = computeUserTierStatus(350);
  assert.equal(s350.tier, 'VIP');
  assert.equal(s350.discountPercent, 10);
  assert.equal(s350.nextTier, null);
  assert.equal(s350.progressPercent, 100);
});

test('normalizeLoyaltyConfig allows custom thresholds and points per delivery', () => {
  const custom = normalizeLoyaltyConfig({
    pointsPerDelivery: 25,
    tiers: [
      { tier: 'Standard', minPoints: 0, discountPercent: 0 },
      { tier: 'Silver', minPoints: 40, discountPercent: 4 },
      { tier: 'Gold', minPoints: 100, discountPercent: 8 },
      { tier: 'VIP', minPoints: 200, discountPercent: 15 },
    ],
  });
  assert.equal(custom.pointsPerDelivery, 25);
  const status = computeUserTierStatus(120, custom);
  assert.equal(status.tier, 'Gold');
  assert.equal(status.discountPercent, 8);
});

test('validatePromoCode checks uppercase normalization, active, expiry, usage, facility, and min order', () => {
  const nowMs = Date.parse('2026-12-29T00:00:00Z');

  const ok = validatePromoCode({
    promoCodes: SAMPLE_PROMOS,
    codeInput: '  welcome10 ',
    facilityId: 'fac-us',
    subtotalMmk: 50000,
    nowMs,
  });
  assert.equal(ok.valid, true);
  if (ok.valid) assert.equal(ok.promo.code, 'WELCOME10');

  const wrongHub = validatePromoCode({
    promoCodes: SAMPLE_PROMOS,
    codeInput: 'bkk5off',
    facilityId: 'fac-sg',
    subtotalMmk: 50000,
    nowMs,
  });
  assert.equal(wrongHub.valid, false);
  if (!wrongHub.valid) assert.equal(wrongHub.reasonCode, 'FACILITY_MISMATCH');

  const expired = validatePromoCode({
    promoCodes: SAMPLE_PROMOS,
    codeInput: 'OLD2025',
    facilityId: 'fac-th',
    subtotalMmk: 50000,
    nowMs,
  });
  assert.equal(expired.valid, false);
  if (!expired.valid) assert.equal(expired.reasonCode, 'EXPIRED');

  const paused = validatePromoCode({
    promoCodes: SAMPLE_PROMOS,
    codeInput: 'PAUSED15',
    facilityId: 'fac-th',
    subtotalMmk: 50000,
    nowMs,
  });
  assert.equal(paused.valid, false);
  if (!paused.valid) assert.equal(paused.reasonCode, 'INACTIVE');

  const maxed = validatePromoCode({
    promoCodes: SAMPLE_PROMOS,
    codeInput: 'LIMIT1',
    facilityId: 'fac-th',
    subtotalMmk: 50000,
    nowMs,
  });
  assert.equal(maxed.valid, false);
  if (!maxed.valid) assert.equal(maxed.reasonCode, 'MAX_USES_REACHED');

  const minFail = validatePromoCode({
    promoCodes: SAMPLE_PROMOS,
    codeInput: 'SAVE5000',
    facilityId: 'fac-th',
    subtotalMmk: 80000,
    nowMs,
  });
  assert.equal(minFail.valid, false);
  if (!minFail.valid) assert.equal(minFail.reasonCode, 'MIN_ORDER_NOT_MET');
});

test('calculateBookingDiscounts computes tier discount then promo percentage/fixed_mmk cleanly without negative totals', () => {
  // USD (2 decimals): $100, 10% VIP tier => $10 off ($90), then WELCOME10 (10%) => $9 off => $81
  const resUsd = calculateBookingDiscounts({
    subtotal: 100,
    currency: 'USD',
    fxRateToMmk: 4450,
    tierDiscountPercent: 10,
    promo: SAMPLE_PROMOS[0],
  });
  assert.equal(resUsd.subtotalAmount, 100);
  assert.equal(resUsd.tierDiscountAmount, 10);
  assert.equal(resUsd.promoDiscountAmount, 9);
  assert.equal(resUsd.finalTotalAmount, 81);
  assert.equal(resUsd.finalTotalMmk, 360450);

  // THB (0 decimals): 1,000 THB, 3% Silver => 30 THB off (970), SAVE5000 @ 130 MMK/THB = 38.46 -> 38 THB off => 932 THB
  const resThb = calculateBookingDiscounts({
    subtotal: 1000,
    currency: 'THB',
    fxRateToMmk: 130,
    tierDiscountPercent: 3,
    promo: SAMPLE_PROMOS[2],
  });
  assert.equal(resThb.tierDiscountAmount, 30);
  assert.equal(resThb.promoDiscountAmount, 38);
  assert.equal(resThb.finalTotalAmount, 932);

  // Clamping: 10 THB with SAVE5000 (38 THB off) clamps at 0
  const clamped = calculateBookingDiscounts({
    subtotal: 10,
    currency: 'THB',
    fxRateToMmk: 130,
    tierDiscountPercent: 0,
    promo: SAMPLE_PROMOS[2],
  });
  assert.equal(clamped.promoDiscountAmount, 10);
  assert.equal(clamped.finalTotalAmount, 0);
});

test('calculateNextBookingPointsAward prevents duplicate points and walk-in awards', () => {
  assert.equal(
    calculateNextBookingPointsAward({ userId: 'user-1', pointsAwarded: false }, DEFAULT_LOYALTY_CONFIG),
    10,
  );
  assert.equal(
    calculateNextBookingPointsAward({ userId: 'user-1', pointsAwarded: true }, DEFAULT_LOYALTY_CONFIG),
    0,
  );
  assert.equal(
    calculateNextBookingPointsAward(
      { userId: 'walk-in-123', pointsAwarded: false, isWalkInCustomer: true },
      DEFAULT_LOYALTY_CONFIG,
    ),
    0,
  );
});

test('buildAiAppContext populates loyalty tier snapshot and role-filtered promo codes', () => {
  const baseState: AppDataState = {
    facilities: [],
    trips: [],
    bookings: [],
    users: [],
    settings: {
      showMmkEquivalent: true,
      displayCurrency: 'NATIVE',
      customFxToMmk: { USD: 4450, EUR: 4800, JPY: 30, KRW: 3.2, SGD: 3300, CNY: 620, THB: 130 },
      language: 'en',
      theme: 'light',
      loyaltyConfig: DEFAULT_LOYALTY_CONFIG,
    },
    promoCodes: SAMPLE_PROMOS,
  };
  const silverUser: UserAccount = {
    id: 'u-silver',
    name: 'Silver Tester',
    email: 'silver@example.com',
    passwordHash: '',
    phone: '+959123456',
    role: 'user',
    authProvider: 'email',
    avatarSeed: 'silver',
    points: 120,
    createdAt: '2026-01-01T00:00:00Z',
  };
  const adminUser: UserAccount = { ...silverUser, id: 'u-admin', role: 'admin', points: 350 };

  const userCtx = buildAiAppContext(baseState, silverUser);
  assert.equal(userCtx.loyalty?.tier, 'Silver');
  assert.equal(userCtx.loyalty?.discountPercent, 3);
  assert.equal(userCtx.loyalty?.pointsToNextTier, 30);
  assert.equal(userCtx.promoCodes?.every((p) => p.isActive), true);

  const adminCtx = buildAiAppContext(baseState, adminUser);
  assert.equal(adminCtx.loyalty?.tier, 'VIP');
  assert.equal(adminCtx.promoCodes?.length, SAMPLE_PROMOS.length);

  assert.equal(formatToolLabel('check_loyalty_and_promos'), 'Loyalty & Promos');
  assert.equal(detectToolStatusLabel('What is my loyalty tier and promo code?', 'en'), 'Checking loyalty tier & promo codes...');
  assert.equal(detectToolStatusLabel('ပရိုမိုကုဒ် ရှိလား', 'my'), 'Loyalty အမှတ်နှင့် ပရိုမိုကုဒ်များ စစ်ဆေးနေပါသည်...');
});
