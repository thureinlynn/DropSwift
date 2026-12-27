import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAutoTripStatus,
  buildCalendarMonthGrid,
  buildDuplicatedTripDraft,
  buildPackageStatusNotifications,
  buildStandardAddressFormat,
  resolveAddressFormatGuide,
  calculateBookingTotals,
  calculatePackageItemLineTotal,
  calculateTotalWeightKg,
  canChangeAccountRole,
  canUserManageBooking,
  computeDefaultCutoffDate,
  filterActiveUpcomingTrips,
  generateRandomAvatarSeed,
  generateTrackingCode,
  generateUniqueTripCode,
  getDeterministicAvatarIndex,
  getDiceBearAvatarUrl,
  getFacilityCompletenessIssues,
  getHubIata,
  getIsoForDateKey,
  getMonthTripSummary,
  getTripBookingCounts,
  getTripLifecycleAction,
  groupBookingsByTrip,
  groupTripsByDateKey,
  isPricingConfirmed,
  isTripClosed,
  isTripCodeUnique,
  joinAddressLines,
  paginateItems,
  parseDateKey,
  performBulkArrive,
  performBulkDispatch,
  resolveEffectiveTripStatus,
  shiftCalendarMonth,
  sortTripsByNearestDeparture,
  splitAccountsByRole,
  splitAddressLines,
  toDateKey,
  updateBookingStatusWithTimeline,
  validateBookingItems,
} from './cargoLogic';
import {
  convertAmount,
  convertToMmk,
  formatMoney,
  formatPricePair,
  getCurrencyForRegion,
  REGION_CURRENCY_MAP,
} from './currency';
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

test('generateRandomAvatarSeed and getDiceBearAvatarUrl produce valid Miniavs 11.x URLs', () => {
  const s1 = generateRandomAvatarSeed('Alice');
  const s2 = generateRandomAvatarSeed('Alice');
  assert.ok(s1.length >= 6);
  assert.notEqual(s1, s2);
  assert.equal(
    getDiceBearAvatarUrl('Alice'),
    'https://api.dicebear.com/11.x/miniavs/svg?seed=Alice',
  );
  assert.equal(
    getDiceBearAvatarUrl('Felix'),
    'https://api.dicebear.com/11.x/miniavs/svg?seed=Felix',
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
  assert.equal(totals.handlingFee, 0);
  assert.equal(totals.totalAmount, 29);
  assert.equal(totals.totalMmkSnapshot, 29 * 4450);

  const mmkTotals = calculateBookingTotals(
    [
      {
        id: 'i2',
        rateCardItemId: 'r2',
        itemType: 'Domestic Parcel',
        unit: 'kg',
        quantity: 3,
        unitRate: 4500.4,
        lineTotal: 13501.2,
      },
    ],
    'MMK',
    1,
  );
  assert.equal(mmkTotals.subtotal, 13501);
  assert.equal(mmkTotals.handlingFee, 0);
  assert.equal(mmkTotals.totalAmount, 13501);
  assert.equal(mmkTotals.totalMmkSnapshot, 13501);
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

test('getHubIata derives 3-letter IATA from facility code, tripCode, or region', () => {
  assert.equal(getHubIata({ code: 'BKK-01', id: 'f1', region: 'TH' }), 'BKK');
  assert.equal(getHubIata(null, 'SIN-261224-01'), 'SIN');
  assert.equal(getHubIata({ code: 'X', id: 'f2', region: 'JP' }), 'JP');
  assert.equal(getHubIata(undefined, undefined), 'HUB');
});

test('computeDefaultCutoffDate subtracts 1 UTC day and handles invalid dates', () => {
  assert.equal(computeDefaultCutoffDate('2026-12-25T10:30:00Z'), '2026-12-24T10:30:00.000Z');
  const fallback = computeDefaultCutoffDate('not-a-date');
  assert.ok(!Number.isNaN(new Date(fallback).getTime()));
});

test('generateUniqueTripCode formats HUB-YYMMDD-NN and increments on collisions', () => {
  const existing = [
    { id: 't1', tripCode: 'BKK-261223-01' },
    { id: 't2', tripCode: 'bkk-261223-02' },
  ];
  const next = generateUniqueTripCode(
    { code: 'BKK-01', id: 'fac-bkk', region: 'TH' },
    '2026-12-23T08:00:00Z',
    existing,
  );
  assert.equal(next, 'BKK-261223-03');

  // Excluding colliding trip allows reusing its slot
  const reused = generateUniqueTripCode('BKK', '2026-12-23T08:00:00Z', existing, 't1');
  assert.equal(reused, 'BKK-261223-01');

  assert.equal(isTripCodeUnique('BKK-261223-01', existing), false);
  assert.equal(isTripCodeUnique('BKK-261223-01', existing, 't1'), true);
  assert.equal(isTripCodeUnique('BKK-261223-03', existing), true);
  assert.equal(isTripCodeUnique('   ', existing), false);
});

test('isPricingConfirmed respects explicit flag with status fallback', () => {
  assert.equal(isPricingConfirmed({ status: 'booked', pricingConfirmed: false }), false);
  assert.equal(isPricingConfirmed({ status: 'booked', pricingConfirmed: true }), true);
  assert.equal(isPricingConfirmed({ status: 'received', pricingConfirmed: false }), false);
  assert.equal(isPricingConfirmed({ status: 'received', pricingConfirmed: true }), true);
  assert.equal(
    isPricingConfirmed({ status: 'booked', pricingConfirmed: undefined as unknown as boolean }),
    false,
  );
  assert.equal(
    isPricingConfirmed({ status: 'delivered', pricingConfirmed: undefined as unknown as boolean }),
    true,
  );
});

test('calculateTotalWeightKg sums only kg units rounded to 2 decimals', () => {
  assert.equal(
    calculateTotalWeightKg([
      { unit: 'kg', quantity: 1.25 },
      { unit: 'piece', quantity: 5 },
      { unit: 'kg', quantity: 2.346 },
    ]),
    3.6,
  );
  assert.equal(calculateTotalWeightKg([{ unit: 'box', quantity: 2 }]), 0);
});

test('updateBookingStatusWithTimeline applies and clears pricing confirmation cleanly', () => {
  const seed = createSeedState();
  const booked = seed.bookings.find((b) => b.status === 'booked')!;
  assert.equal(booked.pricingConfirmed, false);

  const ts = '2026-12-23T09:00:00Z';
  const confirmed = updateBookingStatusWithTimeline(
    booked,
    'received',
    'Bangkok Hub',
    'Weighed in person',
    ts,
    {
      pricingConfirmed: true,
      confirmedWeightKg: 3.5,
      confirmedBy: 'Khin Myat',
      subtotal: 1200,
      handlingFee: 100,
      totalAmount: 1300,
      totalMmkSnapshot: 162500,
    },
  );
  assert.equal(confirmed.status, 'received');
  assert.equal(confirmed.pricingConfirmed, true);
  assert.equal(confirmed.confirmedWeightKg, 3.5);
  assert.equal(confirmed.confirmedBy, 'Khin Myat');
  assert.equal(confirmed.confirmedAt, ts);
  assert.equal(confirmed.totalAmount, 1300);

  const reverted = updateBookingStatusWithTimeline(
    confirmed,
    'booked',
    'Bangkok Hub',
    'Re-opened for edit',
    '2026-12-23T09:30:00Z',
  );
  assert.equal(reverted.status, 'booked');
  assert.equal(reverted.pricingConfirmed, false);
  assert.equal(reverted.confirmedWeightKg, undefined);
  assert.equal(reverted.confirmedAt, undefined);
  assert.equal(reverted.confirmedBy, undefined);
});

test('every region maps to a unique distinct native currency matching seed facilities', () => {
  const regions = Object.keys(REGION_CURRENCY_MAP) as (keyof typeof REGION_CURRENCY_MAP)[];
  assert.equal(regions.length, 8);
  const currencies = regions.map((r) => getCurrencyForRegion(r));
  assert.equal(new Set(currencies).size, 8);
  assert.equal(getCurrencyForRegion('TH'), 'THB');
  assert.equal(getCurrencyForRegion('US'), 'USD');
  assert.equal(getCurrencyForRegion('EU'), 'EUR');
  assert.equal(getCurrencyForRegion('JP'), 'JPY');
  assert.equal(getCurrencyForRegion('KR'), 'KRW');
  assert.equal(getCurrencyForRegion('SG'), 'SGD');
  assert.equal(getCurrencyForRegion('CN'), 'CNY');
  assert.equal(getCurrencyForRegion('MM'), 'MMK');

  const seed = createSeedState();
  for (const fac of seed.facilities) {
    assert.equal(
      fac.currency,
      getCurrencyForRegion(fac.region),
      `Expected ${fac.code} (${fac.region}) to use ${getCurrencyForRegion(fac.region)}, got ${fac.currency}`,
    );
  }

  assert.equal(convertToMmk(15000, 'MMK', 1), 15000);
  const mmkPair = formatPricePair(15000, 'MMK', 1, seed.settings);
  assert.equal(mmkPair.primary, '15,000 MMK');
  assert.equal(mmkPair.mmkEquivalent, null);
});

test('splitAddressLines, joinAddressLines, and buildStandardAddressFormat preserve optional line 2 cleanly', () => {
  assert.deepEqual(splitAddressLines('142 Bedok Rd'), { line1: '142 Bedok Rd', line2: '' });
  assert.deepEqual(splitAddressLines('142 Bedok Rd\n#03-14, Block B'), {
    line1: '142 Bedok Rd',
    line2: '#03-14, Block B',
  });
  assert.equal(joinAddressLines('142 Bedok Rd', '   '), '142 Bedok Rd');
  assert.equal(joinAddressLines('142 Bedok Rd', '#03-14'), '142 Bedok Rd\n#03-14');

  const formatted = buildStandardAddressFormat({
    line1: '142 Bedok Rd',
    line2: '#03-14',
    city: 'Singapore',
    country: 'Singapore',
    phone: '+65 88658403',
  });
  assert.ok(formatted.includes('Address Line 1: 142 Bedok Rd'));
  assert.ok(formatted.includes('Address Line 2: #03-14'));
  assert.ok(formatted.includes('Tracking Code: [Tracking Code]'));

  const autoResolved = resolveAddressFormatGuide({
    facilityAddress: '123 Sukhumvit Rd\nFloor 3',
    city: 'Bangkok',
    country: 'Thailand',
    phone: '+66 99',
    addressFormatTips: '',
  });
  assert.ok(autoResolved.includes('Address Line 1: 123 Sukhumvit Rd'));
  assert.ok(autoResolved.includes('Address Line 2: Floor 3'));
  assert.ok(autoResolved.includes('Phone: +66 99'));

  const customResolved = resolveAddressFormatGuide({
    facilityAddress: '123 Sukhumvit Rd',
    city: 'Bangkok',
    country: 'Thailand',
    phone: '+66 99',
    addressFormatTips: 'Custom drop-off note',
  });
  assert.equal(customResolved, 'Custom drop-off note');
});

test('calendar helpers shift months, build aligned grids, group trips, and summarize monthly counts', () => {
  assert.deepEqual(shiftCalendarMonth(2026, 11, 1), { year: 2027, monthIndex: 0 });
  assert.deepEqual(shiftCalendarMonth(2027, 0, -1), { year: 2026, monthIndex: 11 });

  assert.equal(toDateKey('2026-12-30'), '2026-12-30');
  assert.equal(toDateKey('invalid'), '');
  assert.equal(parseDateKey('2026-02-30'), null);
  assert.equal(parseDateKey('2026-12-30')?.getDate(), 30);

  const dec2026 = buildCalendarMonthGrid(2026, 11);
  assert.equal(dec2026.length % 7, 0);
  const inMonth = dec2026.filter((c) => c.inCurrentMonth);
  assert.equal(inMonth.length, 31);
  assert.equal(inMonth[0].dateKey, '2026-12-01');
  assert.equal(inMonth[30].dateKey, '2026-12-31');

  const seed = createSeedState();
  const sampleTrips = [
    { ...seed.trips[0], id: 'c1', departureDate: '2026-12-28T10:00:00', status: 'scheduled' as const },
    { ...seed.trips[1], id: 'c2', departureDate: '2026-12-28T14:00:00', status: 'boarding' as const },
    { ...seed.trips[2], id: 'c3', departureDate: '2026-12-20T09:00:00', status: 'departed' as const },
    { ...seed.trips[3], id: 'c4', departureDate: '2027-01-03T09:00:00', status: 'scheduled' as const },
  ];
  const grouped = groupTripsByDateKey(sampleTrips);
  assert.equal(grouped['2026-12-28'].length, 2);
  assert.equal(grouped['2026-12-28'][0].id, 'c1');
  assert.equal(grouped['2026-12-28'][1].id, 'c2');

  const decSummary = getMonthTripSummary(grouped, 2026, 11);
  assert.equal(decSummary.tripCount, 3);
  assert.equal(decSummary.activeDays, 2);
  assert.equal(decSummary.upcomingCount, 2);
  assert.equal(decSummary.closingSoonCount, 1);
  assert.equal(decSummary.nextTripInMonth?.id, 'c1');

  const janSummary = getMonthTripSummary(grouped, 2027, 0);
  assert.equal(janSummary.tripCount, 1);
  assert.equal(janSummary.activeDays, 1);
  assert.equal(janSummary.nextTripInMonth?.id, 'c4');
});

test('admin overview helpers compute booking counts, completeness issues, date scheduling, and duplicated trips', () => {
  assert.equal(getIsoForDateKey('2027-01-15'), '2027-01-15T06:00:00.000Z');

  const seed = createSeedState();
  const counts = getTripBookingCounts(seed.bookings, 'trip-bkk-01');
  assert.equal(counts.total, 2);
  assert.equal(counts.booked, 0);
  assert.equal(counts.received, 2);
  assert.equal(counts.pendingWeighIn, 0);

  const issuesClean = getFacilityCompletenessIssues({
    facilityAddress: '123 Main St',
    pickupAddress: '456 Pickup Ave',
    addressFormatTips: 'Recipient: DropSwift',
    phone: '+66 123',
  });
  assert.equal(issuesClean.issueCount, 0);

  const issuesMissing = getFacilityCompletenessIssues({
    facilityAddress: '123 Main St',
    pickupAddress: '   ',
    addressFormatTips: '',
    phone: '+66 123',
  });
  assert.equal(issuesMissing.missingPickup, true);
  assert.equal(issuesMissing.missingFormatGuide, true);
  assert.equal(issuesMissing.missingAddress, false);
  assert.equal(issuesMissing.issueCount, 2);

  const srcTrip = seed.trips.find((t) => t.id === 'trip-bkk-01')!;
  const fac = seed.facilities.find((f) => f.id === srcTrip.facilityId)!;
  const dup = buildDuplicatedTripDraft(srcTrip, seed.trips, fac, 7);
  assert.notEqual(dup.id, srcTrip.id);
  assert.notEqual(dup.tripCode, srcTrip.tripCode);
  assert.equal(
    dup.status,
    resolveEffectiveTripStatus({ status: 'scheduled', departureDate: dup.departureDate }),
  );
  assert.equal(dup.rateCard.length, srcTrip.rateCard.length);
  assert.notEqual(dup.rateCard[0].id, srcTrip.rateCard[0].id);
  const diffDays =
    (new Date(dup.departureDate).getTime() - new Date(srcTrip.departureDate).getTime()) /
    (24 * 60 * 60 * 1000);
  assert.equal(diffDays, 7);
});

test('getTripLifecycleAction and performBulkArrive transition only in_transit bookings without adding arrivedAt', () => {
  assert.equal(getTripLifecycleAction('scheduled'), 'dispatch');
  assert.equal(getTripLifecycleAction('boarding'), 'dispatch');
  assert.equal(getTripLifecycleAction('departed'), 'arrive');
  assert.equal(getTripLifecycleAction('arrived'), 'completed');

  const seed = createSeedState();
  const baseTrip = { ...seed.trips[0], id: 'trip-life', tripCode: 'BKK-LIFE-01', status: 'departed' as const };
  const otherTripId = 'trip-other';
  const ts = '2026-12-26T09:00:00Z';

  const sampleBookings = [
    { ...seed.bookings[0], id: 'b-booked', tripId: baseTrip.id, status: 'booked' as const },
    { ...seed.bookings[0], id: 'b-recv', tripId: baseTrip.id, status: 'received' as const },
    { ...seed.bookings[0], id: 'b-transit', tripId: baseTrip.id, status: 'in_transit' as const },
    { ...seed.bookings[0], id: 'b-ready', tripId: baseTrip.id, status: 'ready_for_pickup' as const },
    { ...seed.bookings[0], id: 'b-done', tripId: baseTrip.id, status: 'delivered' as const },
    { ...seed.bookings[0], id: 'b-other', tripId: otherTripId, status: 'in_transit' as const },
  ];

  const result = performBulkArrive(baseTrip, sampleBookings, ts);
  assert.equal(result.updatedTrip.status, 'arrived');
  assert.equal('arrivedAt' in result.updatedTrip, false);
  assert.equal(result.arrivedCount, 1);

  assert.equal(result.updatedBookings.find((b) => b.id === 'b-booked')?.status, 'booked');
  assert.equal(result.updatedBookings.find((b) => b.id === 'b-recv')?.status, 'received');
  assert.equal(result.updatedBookings.find((b) => b.id === 'b-ready')?.status, 'ready_for_pickup');
  assert.equal(result.updatedBookings.find((b) => b.id === 'b-done')?.status, 'delivered');
  assert.equal(result.updatedBookings.find((b) => b.id === 'b-other')?.status, 'in_transit');

  const transitioned = result.updatedBookings.find((b) => b.id === 'b-transit')!;
  assert.equal(transitioned.status, 'ready_for_pickup');
  assert.equal(transitioned.updatedAt, ts);
  const lastEvent = transitioned.timeline[transitioned.timeline.length - 1];
  assert.equal(lastEvent.status, 'ready_for_pickup');
  assert.equal(lastEvent.timestamp, ts);
  assert.ok(lastEvent.note.includes(baseTrip.tripCode));
  assert.equal(result.unmovedCount, 2); // booked + received
});

test('resolveEffectiveTripStatus auto-transitions Open -> Closing Soon within 7 days and locks Departed/Arrived', () => {
  const now = new Date('2026-12-23T00:00:00Z').getTime();

  // > 7 days out -> scheduled (Open for Booking)
  assert.equal(
    resolveEffectiveTripStatus({ status: 'scheduled', departureDate: '2026-12-31T00:00:00Z' }, now),
    'scheduled',
  );
  // Even if stored as 'boarding', >7 days out corrects back to 'scheduled'
  assert.equal(
    resolveEffectiveTripStatus({ status: 'boarding', departureDate: '2027-01-05T00:00:00Z' }, now),
    'scheduled',
  );
  // Exactly 7 days out -> boarding (Closing Soon)
  assert.equal(
    resolveEffectiveTripStatus({ status: 'scheduled', departureDate: '2026-12-30T00:00:00Z' }, now),
    'boarding',
  );
  // 2 days out -> boarding (Closing Soon)
  assert.equal(
    resolveEffectiveTripStatus({ status: 'scheduled', departureDate: '2026-12-25T00:00:00Z' }, now),
    'boarding',
  );
  // Authoritative persisted milestones are never overridden by date
  assert.equal(
    resolveEffectiveTripStatus({ status: 'departed', departureDate: '2027-01-20T00:00:00Z' }, now),
    'departed',
  );
  assert.equal(
    resolveEffectiveTripStatus({ status: 'arrived', departureDate: '2027-01-20T00:00:00Z' }, now),
    'arrived',
  );

  assert.equal(isTripClosed('scheduled'), false);
  assert.equal(isTripClosed('boarding'), false);
  assert.equal(isTripClosed('departed'), true);
  assert.equal(isTripClosed('arrived'), true);

  const seed = createSeedState();
  const soonTrip = { ...seed.trips[0], status: 'scheduled' as const, departureDate: '2026-12-28T00:00:00Z' };
  const auto = applyAutoTripStatus(soonTrip, now);
  assert.equal(auto.status, 'boarding');
  assert.equal(soonTrip.status, 'scheduled'); // immutable

  // Guard: performBulkDispatch must NOT regress an arrived trip
  const arrivedTrip = { ...seed.trips[0], id: 'trip-done', status: 'arrived' as const };
  const guarded = performBulkDispatch(arrivedTrip, seed.bookings, 'Bangkok', '2026-12-29T00:00:00Z');
  assert.equal(guarded.updatedTrip.status, 'arrived');
  assert.equal(guarded.dispatchedCount, 0);
});

test('buildPackageStatusNotifications extracts user status updates newest-first without initial booked noise', () => {
  const seed = createSeedState();
  const baseBooking = {
    ...seed.bookings[0],
    id: 'b-notif-1',
    userId: 'user-a',
    trackingCode: 'DS-TEST-0001',
    timeline: [
      { status: 'booked' as const, timestamp: '2026-12-20T08:00:00Z', location: 'Online', note: 'Booked' },
      { status: 'received' as const, timestamp: '2026-12-21T09:00:00Z', location: 'Bangkok Hub', note: 'Parcel weighed' },
      { status: 'in_transit' as const, timestamp: '2026-12-23T14:00:00Z', location: 'Air Cargo', note: 'Departed flight' },
    ],
  };
  const otherUserBooking = {
    ...seed.bookings[0],
    id: 'b-notif-other',
    userId: 'user-b',
    trackingCode: 'DS-OTHER-0002',
    timeline: [
      { status: 'booked' as const, timestamp: '2026-12-20T08:00:00Z', location: 'Online', note: 'Booked' },
      { status: 'delivered' as const, timestamp: '2026-12-24T12:00:00Z', location: 'Yangon', note: 'Delivered' },
    ],
  };

  assert.deepEqual(buildPackageStatusNotifications([baseBooking], null), []);

  const items = buildPackageStatusNotifications([baseBooking, otherUserBooking], 'user-a');
  assert.equal(items.length, 2);
  assert.equal(items[0].status, 'in_transit');
  assert.equal(items[1].status, 'received');
  assert.equal(items[0].trackingCode, 'DS-TEST-0001');
});




