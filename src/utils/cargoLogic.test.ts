import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBookingTotals,
  calculatePackageItemLineTotal,
  filterActiveUpcomingTrips,
  generateRandomAvatarSeed,
  getDeterministicAvatarIndex,
  getDiceBearAvatarUrl,
  performBulkDispatch,
  sortTripsByNearestDeparture,
  updateBookingStatusWithTimeline,
} from './cargoLogic';
import { convertAmount, convertToMmk, formatMoney, formatPricePair } from './currency';
import { createSeedState } from '../data/seed';

test('sortTripsByNearestDeparture orders strictly by departureDate ascending', () => {
  const seed = createSeedState();
  const shuffled = [seed.trips[6], seed.trips[2], seed.trips[0], seed.trips[4]];
  const sorted = sortTripsByNearestDeparture(shuffled);
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1].departureDate).getTime();
    const curr = new Date(sorted[i].departureDate).getTime();
    assert.ok(prev <= curr, `Expected ${sorted[i - 1].tripCode} <= ${sorted[i].tripCode}`);
  }
});

test('filterActiveUpcomingTrips removes trips whose departureDate has passed or status is departed', () => {
  const seed = createSeedState();
  const now = new Date('2026-12-25T00:00:00Z').getTime();
  const pastTrip = {
    ...seed.trips[0],
    id: 'past-1',
    departureDate: '2026-12-24T23:59:00Z',
    status: 'scheduled' as const,
  };
  const departedFutureTrip = {
    ...seed.trips[1],
    id: 'dep-future',
    departureDate: '2026-12-29T00:00:00Z',
    status: 'departed' as const,
  };
  const upcomingTrip = {
    ...seed.trips[2],
    id: 'up-1',
    departureDate: '2026-12-26T00:00:00Z',
    status: 'scheduled' as const,
  };

  const filtered = filterActiveUpcomingTrips([pastTrip, departedFutureTrip, upcomingTrip], now);
  assert.deepEqual(
    filtered.map((t) => t.id),
    ['up-1'],
  );
});

test('generateRandomAvatarSeed and getDiceBearAvatarUrl produce valid Lorelei 11.x URLs', () => {
  const s1 = generateRandomAvatarSeed('Alice');
  const s2 = generateRandomAvatarSeed('Alice');
  assert.ok(s1.length >= 6);
  assert.notEqual(s1, s2);
  assert.equal(
    getDiceBearAvatarUrl('Alice'),
    'https://api.dicebear.com/11.x/lorelei/svg?seed=Alice',
  );
});

test('calculatePackageItemLineTotal respects minimum charge', () => {
  const rate = { id: 'r1', itemType: 'General', unit: 'kg' as const, rate: 36, minCharge: 72 };
  assert.equal(calculatePackageItemLineTotal(rate, 1), 72);
  assert.equal(calculatePackageItemLineTotal(rate, 3), 108);
  assert.equal(calculatePackageItemLineTotal(rate, 0), 0);
});

test('calculateBookingTotals computes native subtotal, handling fee, and MMK snapshot', () => {
  const totals = calculateBookingTotals(
    [
      {
        id: 'i1',
        rateCardItemId: 'r1',
        itemType: 'General',
        unit: 'kg',
        quantity: 2,
        unitRate: 14.5,
        lineTotal: 29,
      },
    ],
    'USD',
    4450,
  );
  assert.equal(totals.subtotal, 29);
  assert.equal(totals.handlingFee, 3); // min $3 fee > 4% ($1.16)
  assert.equal(totals.totalAmount, 32);
  assert.equal(totals.totalMmkSnapshot, 32 * 4450);
});

test('performBulkDispatch marks trip departed and transitions ONLY received packages in that trip', () => {
  const seed = createSeedState();
  const bkkTrip = seed.trips.find((t) => t.id === 'trip-bkk-01')!;
  const ts = '2026-12-23T06:35:00Z';

  const result = performBulkDispatch(bkkTrip, seed.bookings, 'Bangkok', ts);
  assert.equal(result.updatedTrip.status, 'departed');
  assert.equal(result.updatedTrip.departedAt, ts);
  assert.equal(result.dispatchedCount, 2); // pkg-101 and pkg-105 are received on trip-bkk-01

  const pkg101 = result.updatedBookings.find((b) => b.id === 'pkg-101')!;
  assert.equal(pkg101.status, 'in_transit');
  assert.equal(pkg101.updatedAt, ts);
  assert.equal(pkg101.timeline[pkg101.timeline.length - 1].status, 'in_transit');

  const pkg102 = result.updatedBookings.find((b) => b.id === 'pkg-102')!;
  assert.equal(pkg102.status, 'booked'); // untouched
});

test('updateBookingStatusWithTimeline appends timeline event without mutating original', () => {
  const seed = createSeedState();
  const booking = seed.bookings[0];
  const prevLen = booking.timeline.length;
  const updated = updateBookingStatusWithTimeline(
    booking,
    'ready_for_pickup',
    'Yangon Hub',
    'Cleared customs',
    '2026-12-25T10:00:00Z',
  );
  assert.equal(booking.timeline.length, prevLen);
  assert.equal(updated.timeline.length, prevLen + 1);
  assert.equal(updated.status, 'ready_for_pickup');
});

test('currency conversion and formatting handle native, cross-currency, and optional MMK', () => {
  assert.equal(formatMoney(14.5, 'USD'), '$14.50');
  assert.equal(formatMoney(2100, 'JPY'), '¥2,100');
  assert.equal(formatMoney(44500, 'MMK'), '44,500 MMK');
  assert.equal(convertToMmk(10, 'USD', 4450), 44500);

  const seed = createSeedState();
  const fx = seed.settings.customFxToMmk;
  const eurVal = convertAmount(100, 'USD', 'EUR', fx);
  assert.ok(eurVal > 90 && eurVal < 100);

  const pairOff = formatPricePair(10, 'USD', 4450, {
    ...seed.settings,
    showMmkEquivalent: false,
    displayCurrency: 'NATIVE',
  });
  assert.equal(pairOff.primary, '$10.00');
  assert.equal(pairOff.mmkEquivalent, null);

  const pairOn = formatPricePair(10, 'USD', 4450, {
    ...seed.settings,
    showMmkEquivalent: true,
    displayCurrency: 'NATIVE',
  });
  assert.equal(pairOn.primary, '$10.00');
  assert.equal(pairOn.mmkEquivalent, '≈ 44,500 MMK');
});

test('getDeterministicAvatarIndex returns stable index within range', () => {
  const a = getDeterministicAvatarIndex('User@Example.com', 6);
  const b = getDeterministicAvatarIndex('user@example.com', 6);
  assert.equal(a, b);
  assert.ok(a >= 0 && a < 6);
});
