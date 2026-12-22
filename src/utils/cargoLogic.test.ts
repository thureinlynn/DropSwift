import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBookingTotals,
  calculatePackageItemLineTotal,
  canChangeAccountRole,
  canUserManageBooking,
  filterActiveUpcomingTrips,
  generateRandomAvatarSeed,
  generateTrackingCode,
  getDeterministicAvatarIndex,
  getDiceBearAvatarUrl,
  groupBookingsByTrip,
  paginateItems,
  performBulkDispatch,
  sortTripsByNearestDeparture,
  splitAccountsByRole,
  updateBookingStatusWithTimeline,
  validateBookingItems,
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

test('generateTrackingCode avoids collisions after bookings are deleted', () => {
  const existing = ['DS-BKK261-0101', 'DS-BKK261-0104'];
  const code = generateTrackingCode('BKK-2612A', 1, existing);
  assert.equal(code, 'DS-BKK261-0105');
  assert.ok(!existing.includes(code));
});

test('validateBookingItems rejects empty lists, blank names, zero/negative quantities, and negative rates', () => {
  assert.equal(validateBookingItems([]).ok, false);
  assert.equal(
    validateBookingItems([
      { id: 'i1', rateCardItemId: 'r1', itemType: '  ', unit: 'kg', quantity: 1, unitRate: 10, lineTotal: 10 },
    ]).ok,
    false,
  );
  assert.equal(
    validateBookingItems([
      { id: 'i1', rateCardItemId: 'r1', itemType: 'Shoes', unit: 'kg', quantity: 0, unitRate: 10, lineTotal: 0 },
    ]).ok,
    false,
  );
  assert.equal(
    validateBookingItems([
      { id: 'i1', rateCardItemId: 'r1', itemType: 'Shoes', unit: 'kg', quantity: 2, unitRate: -5, lineTotal: -10 },
    ]).ok,
    false,
  );
  assert.equal(
    validateBookingItems([
      { id: 'i1', rateCardItemId: 'r1', itemType: 'Shoes', unit: 'kg', quantity: 1.5, unitRate: 10, lineTotal: 15 },
    ]).ok,
    true,
  );
});

test('canUserManageBooking allows edits only while status is booked', () => {
  assert.equal(canUserManageBooking('booked'), true);
  assert.equal(canUserManageBooking('received'), false);
  assert.equal(canUserManageBooking('in_transit'), false);
  assert.equal(canUserManageBooking('ready_for_pickup'), false);
  assert.equal(canUserManageBooking('delivered'), false);
});

test('splitAccountsByRole separates admins and customers and filters by query', () => {
  const seed = createSeedState();
  const splitAll = splitAccountsByRole(seed.users);
  assert.equal(splitAll.admins.length, 1);
  assert.equal(splitAll.customers.length, 1);
  assert.equal(splitAll.admins[0].role, 'admin');
  assert.equal(splitAll.customers[0].role, 'user');

  const splitFiltered = splitAccountsByRole(seed.users, 'htet');
  assert.equal(splitFiltered.admins.length, 0);
  assert.equal(splitFiltered.customers.length, 1);
  assert.equal(splitFiltered.customers[0].email, 'user@dropswift.co');
});

test('canChangeAccountRole prevents self-demotion and removing last admin', () => {
  const users = [
    { id: 'a1', role: 'admin' as const },
    { id: 'a2', role: 'admin' as const },
    { id: 'u1', role: 'user' as const },
  ];
  assert.equal(canChangeAccountRole(users, 'a1', 'a1', 'user').ok, false);
  assert.equal(canChangeAccountRole(users, 'a1', 'a2', 'user').ok, true);
  assert.equal(canChangeAccountRole(users, 'a1', 'u1', 'admin').ok, true);

  const singleAdmin = [{ id: 'a1', role: 'admin' as const }, { id: 'u1', role: 'user' as const }];
  assert.equal(canChangeAccountRole(singleAdmin, 'a1', 'a1', 'user').ok, false);
  assert.equal(canChangeAccountRole(singleAdmin, 'other', 'a1', 'user').ok, false);
});

test('paginateItems slices 20 per page and clamps out-of-range pages', () => {
  const list = Array.from({ length: 45 }, (_, i) => i + 1);
  const p1 = paginateItems(list, 1, 20);
  assert.equal(p1.items.length, 20);
  assert.equal(p1.startIndex, 1);
  assert.equal(p1.endIndex, 20);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.hasPrev, false);
  assert.equal(p1.hasNext, true);

  const p2 = paginateItems(list, 2, 20);
  assert.equal(p2.items[0], 21);
  assert.equal(p2.items[19], 40);
  assert.equal(p2.hasPrev, true);
  assert.equal(p2.hasNext, true);

  const p3 = paginateItems(list, 99, 20);
  assert.equal(p3.page, 3);
  assert.equal(p3.items.length, 5);
  assert.equal(p3.startIndex, 41);
  assert.equal(p3.endIndex, 45);
  assert.equal(p3.hasNext, false);

  const empty = paginateItems([], 1, 20);
  assert.equal(empty.items.length, 0);
  assert.equal(empty.startIndex, 0);
  assert.equal(empty.endIndex, 0);
  assert.equal(empty.totalPages, 1);
});

test('groupBookingsByTrip groups bookings by ordered trip and preserves orphaned bookings', () => {
  const seed = createSeedState();
  const orderedTrips = sortTripsByNearestDeparture(seed.trips);
  const orphanBooking = { ...seed.bookings[0], id: 'orphan-1', tripId: 'missing-trip' };
  const groups = groupBookingsByTrip([...seed.bookings, orphanBooking], orderedTrips);

  assert.ok(groups.length >= 2);
  // First group should correspond to earliest trip with bookings
  const bkkGroup = groups.find((g) => g.tripId === 'trip-bkk-01')!;
  assert.ok(bkkGroup);
  assert.equal(bkkGroup.bookings.length, 2);
  assert.equal(bkkGroup.totalItemsCount, 3);

  // Orphaned booking appears at the end with trip: null
  const lastGroup = groups[groups.length - 1];
  assert.equal(lastGroup.tripId, 'missing-trip');
  assert.equal(lastGroup.trip, null);
  assert.equal(lastGroup.bookings.length, 1);
});

