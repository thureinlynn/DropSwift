import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from '../data/seed';
import {
  buildBackupPayload,
  formatBackupFilename,
  getDemoDataBreakdown,
  parseAndValidateBackupJson,
} from './backupData';

test('buildBackupPayload and parseAndValidateBackupJson round-trip valid state and reject corrupted input', () => {
  const seed = createSeedState();
  const payload = buildBackupPayload({
    exportedBy: 'admin@dropswift.co',
    facilities: seed.facilities,
    trips: seed.trips,
    bookings: seed.bookings,
    expenses: [],
    settings: seed.settings,
    nowIso: '2026-12-27T15:30:00Z',
  });

  assert.equal(payload.format, 'dropswift-backup');
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.counts.facilities, seed.facilities.length);
  assert.equal(payload.counts.trips, seed.trips.length);
  assert.equal(payload.counts.bookings, seed.bookings.length);

  const raw = JSON.stringify(payload);
  const validated = parseAndValidateBackupJson(raw);
  assert.equal(validated.ok, true);
  assert.equal(validated.preview?.facilitiesCount, seed.facilities.length);
  assert.equal(validated.preview?.tripsCount, seed.trips.length);
  assert.equal(validated.preview?.bookingsCount, seed.bookings.length);
  assert.equal(validated.preview?.hasFxSettings, true);

  assert.equal(parseAndValidateBackupJson('').ok, false);
  assert.equal(parseAndValidateBackupJson('{not json').ok, false);
  assert.equal(parseAndValidateBackupJson(JSON.stringify({ format: 'other', schemaVersion: 1 })).ok, false);
  assert.match(formatBackupFilename(new Date('2026-12-27T15:30:05Z')), /^dropswift-backup-20261227-153005\.json$/);
});

test('getDemoDataBreakdown identifies seeded items and protects trips/facilities linked to real bookings', () => {
  const seed = createSeedState();

  const fullDemo = getDemoDataBreakdown({
    facilities: seed.facilities,
    trips: seed.trips,
    bookings: seed.bookings,
    expenses: [],
  });
  assert.equal(fullDemo.demoBookingIds.length, seed.bookings.length);
  assert.equal(fullDemo.demoTripIds.length, seed.trips.length);
  assert.equal(fullDemo.demoFacilityIds.length, seed.facilities.length);
  assert.equal(fullDemo.protectedTripIds.length, 0);
  assert.equal(fullDemo.protectedFacilityIds.length, 0);

  // Add a real customer booking on seeded trip-bkk-01 (which uses fac-th)
  const realBooking = {
    ...seed.bookings[0],
    id: 'pkg-real-999',
    trackingCode: 'DS-BKK261-9999',
    userId: 'real-customer-uid-123',
    tripId: 'trip-bkk-01',
    facilityId: 'fac-th',
  };

  const mixed = getDemoDataBreakdown({
    facilities: seed.facilities,
    trips: seed.trips,
    bookings: [...seed.bookings, realBooking],
    expenses: [],
  });

  assert.equal(mixed.demoBookingIds.includes('pkg-real-999'), false);
  assert.equal(mixed.demoTripIds.includes('trip-bkk-01'), false);
  assert.equal(mixed.protectedTripIds.includes('trip-bkk-01'), true);
  assert.equal(mixed.demoFacilityIds.includes('fac-th'), false);
  assert.equal(mixed.protectedFacilityIds.includes('fac-th'), true);
});
