import test from 'node:test';
import assert from 'node:assert/strict';
import type { Facility, PackageBooking, RewardNotification, ShipmentTrip } from '../types/domain';
import {
  createRewardNotificationRecord,
  enqueueRewardNotification,
  formatRouteSummary,
  getNextUnseenRewardNotification,
  getUnseenRewardNotificationsForUser,
  loadRewardNotificationsFromStorage,
  markRewardNotificationAsSeen,
  reconcileDeliveredRewardNotifications,
  saveRewardNotificationsToStorage,
} from './rewardNotifications';

function makeBooking(overrides: Partial<PackageBooking> = {}): PackageBooking {
  return {
    id: 'pkg-500',
    trackingCode: 'DS-TYO261-0500',
    tripId: 'trip-1',
    facilityId: 'fac-jp',
    userId: 'user-1',
    recipientName: 'Su Su',
    recipientPhone: '+959123456',
    currency: 'JPY',
    mmkFxRateSnapshot: 30,
    items: [],
    subtotal: 4000,
    handlingFee: 0,
    totalAmount: 4000,
    totalMmkSnapshot: 120000,
    pricingConfirmed: true,
    status: 'delivered',
    pointsEarned: 10,
    pointsAwarded: true,
    createdAt: '2026-12-28T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
    timeline: [
      {
        status: 'delivered',
        timestamp: '2026-12-29T10:00:00.000Z',
        location: 'Yangon',
        note: 'Delivered',
      },
    ],
    ...overrides,
  };
}

test('createRewardNotificationRecord builds valid record with tier calculation and rejects walk-ins', () => {
  const rec = createRewardNotificationRecord({
    userId: 'user-1',
    trackingCode: 'ds-bkk-001',
    bookingId: 'pkg-1',
    routeSummary: 'Bangkok → Yangon',
    pointsEarned: 10,
    totalPoints: 60,
    completedAt: '2026-12-29T11:00:00.000Z',
  });
  assert.ok(rec);
  assert.equal(rec.trackingCode, 'DS-BKK-001');
  assert.equal(rec.tierName, 'Silver');
  assert.equal(rec.totalPoints, 60);
  assert.equal(rec.seen, false);

  assert.equal(
    createRewardNotificationRecord({
      userId: 'walkin-1234',
      trackingCode: 'DS-BKK-002',
      pointsEarned: 10,
      totalPoints: 10,
    }),
    null,
  );
  assert.equal(
    createRewardNotificationRecord({
      userId: 'user-1',
      trackingCode: 'DS-BKK-003',
      pointsEarned: 0,
      totalPoints: 10,
    }),
    null,
  );
});

test('enqueueRewardNotification deduplicates by trackingCode/bookingId and preserves sequential order', () => {
  const first = createRewardNotificationRecord({
    userId: 'user-1',
    trackingCode: 'DS-A-01',
    bookingId: 'pkg-a',
    pointsEarned: 10,
    totalPoints: 50,
    completedAt: '2026-12-29T08:00:00.000Z',
  })!;
  const second = createRewardNotificationRecord({
    userId: 'user-1',
    trackingCode: 'DS-B-02',
    bookingId: 'pkg-b',
    pointsEarned: 10,
    totalPoints: 60,
    completedAt: '2026-12-29T09:00:00.000Z',
  })!;
  const duplicateFirst = createRewardNotificationRecord({
    id: 'different-id',
    userId: 'user-1',
    trackingCode: 'DS-A-01',
    bookingId: 'pkg-a',
    pointsEarned: 10,
    totalPoints: 50,
    completedAt: '2026-12-29T08:05:00.000Z',
  })!;

  let queue: RewardNotification[] = [];
  queue = enqueueRewardNotification(queue, second);
  queue = enqueueRewardNotification(queue, first);
  queue = enqueueRewardNotification(queue, duplicateFirst);

  assert.equal(queue.length, 2);
  assert.equal(getNextUnseenRewardNotification(queue, 'user-1')?.trackingCode, 'DS-A-01');

  queue = markRewardNotificationAsSeen(queue, first.id);
  assert.equal(getUnseenRewardNotificationsForUser(queue, 'user-1').length, 1);
  assert.equal(getNextUnseenRewardNotification(queue, 'user-1')?.trackingCode, 'DS-B-02');

  // Re-enqueueing an already seen booking should NOT resurrect it
  const afterSeenDuplicate = enqueueRewardNotification(queue, duplicateFirst);
  assert.equal(afterSeenDuplicate.length, 2);
  assert.equal(getNextUnseenRewardNotification(afterSeenDuplicate, 'user-1')?.trackingCode, 'DS-B-02');

  const cleared = markRewardNotificationAsSeen(afterSeenDuplicate, second.id);
  assert.equal(getNextUnseenRewardNotification(cleared, 'user-1'), null);
});

test('reconcileDeliveredRewardNotifications picks up recent live/cross-device deliveries without duplicates or legacy seed spam', () => {
  const fac: Facility = {
    id: 'fac-jp',
    code: 'TYO',
    region: 'JP',
    name: 'Tokyo Hub',
    city: 'Tokyo',
    country: 'Japan',
    currency: 'JPY',
    mmkFxRate: 30,
    facilityAddress: 'Tokyo St',
    pickupAddress: 'Yangon',
    phone: '1',
    viber: '1',
    whatsapp: '1',
    operatingHours: '9-5',
  };
  const trip: ShipmentTrip = {
    id: 'trip-1',
    tripCode: 'TYO-261229-01',
    facilityId: 'fac-jp',
    originCity: 'Tokyo',
    destinationCity: 'Yangon',
    departureDate: '2026-12-29T00:00:00.000Z',
    cutoffDate: '2026-12-28T00:00:00.000Z',
    estimatedDurationDays: '3-5 days',
    status: 'arrived',
    rateCard: [],
  };

  assert.equal(formatRouteSummary(fac, trip), 'Tokyo → Yangon');

  const nowMs = Date.parse('2026-12-29T12:00:00.000Z');
  const recentDelivered = makeBooking({
    id: 'pkg-500',
    trackingCode: 'DS-TYO-500',
    timeline: [
      {
        status: 'delivered',
        timestamp: '2026-12-29T11:30:00.000Z',
        location: 'Yangon',
        note: 'Delivered',
      },
    ],
  });
  const legacySeed = makeBooking({
    id: 'pkg-104',
    trackingCode: 'DS-TYO261-0104',
    timeline: [
      {
        status: 'delivered',
        timestamp: '2026-12-29T11:45:00.000Z',
        location: 'Yangon',
        note: 'Seed',
      },
    ],
  });
  const oldDelivered = makeBooking({
    id: 'pkg-old',
    trackingCode: 'DS-TYO-OLD',
    updatedAt: '2026-11-01T10:00:00.000Z',
    timeline: [
      {
        status: 'delivered',
        timestamp: '2026-11-01T10:00:00.000Z',
        location: 'Yangon',
        note: 'Old',
      },
    ],
  });

  const res = reconcileDeliveredRewardNotifications({
    existing: [],
    userId: 'user-1',
    userPoints: 70,
    bookings: [recentDelivered, legacySeed, oldDelivered],
    facilitiesById: { 'fac-jp': fac },
    trips: [trip],
    nowMs,
  });

  assert.equal(res.changed, true);
  assert.equal(res.next.length, 1);
  assert.equal(res.next[0].trackingCode, 'DS-TYO-500');
  assert.equal(res.next[0].routeSummary, 'Tokyo → Yangon');
  assert.equal(res.next[0].tierName, 'Silver');

  // Calling again after seen stays silent
  const marked = markRewardNotificationAsSeen(res.next, res.next[0].id);
  const res2 = reconcileDeliveredRewardNotifications({
    existing: marked,
    userId: 'user-1',
    userPoints: 70,
    bookings: [recentDelivered],
    facilitiesById: { 'fac-jp': fac },
    trips: [trip],
    nowMs,
  });
  assert.equal(res2.changed, false);
  assert.equal(getNextUnseenRewardNotification(res2.next, 'user-1'), null);
});

test('storage helpers serialize and reload reward notifications cleanly', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  const n1 = createRewardNotificationRecord({
    userId: 'user-9',
    trackingCode: 'DS-SIN-009',
    bookingId: 'pkg-9',
    pointsEarned: 10,
    totalPoints: 160,
  })!;
  saveRewardNotificationsToStorage([n1], mockStorage);
  const loaded = loadRewardNotificationsFromStorage(mockStorage);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].tierName, 'Gold');
  assert.equal(loaded[0].seen, false);
});
