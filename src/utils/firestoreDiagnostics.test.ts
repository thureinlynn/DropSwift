import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampRecentTimeline,
  extractCollectionFromPath,
  formatPermissionDeniedMessage,
  isPermissionDeniedMessageOrCode,
  normalizePhoneForFirestoreRule,
  parseFirestoreErrorInfo,
} from './firestoreDiagnostics.ts';

test('parseFirestoreErrorInfo extracts path, collectionName, and operationType', () => {
  const err = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'update',
      path: 'bookings/pkg-12345',
      authInfo: {
        email: 'admin@example.com',
        emailVerified: true,
      },
    }),
  );

  const parsed = parseFirestoreErrorInfo(err);
  assert.ok(parsed);
  assert.equal(parsed.collectionName, 'bookings');
  assert.equal(parsed.path, 'bookings/pkg-12345');
  assert.equal(parsed.operationType, 'update');
  assert.equal(parsed.emailVerified, true);
  assert.equal(isPermissionDeniedMessageOrCode(err), true);
  assert.match(
    formatPermissionDeniedMessage(err, 'dropswift-f260c'),
    /update on "bookings\/pkg-12345".*dropswift-f260c/,
  );
});

test('extractCollectionFromPath handles leading slashes and nested docs', () => {
  assert.equal(extractCollectionFromPath('/pointTransactions/ptx-1'), 'pointTransactions');
  assert.equal(extractCollectionFromPath('invoices'), 'invoices');
  assert.equal(extractCollectionFromPath(''), null);
});

test('normalizePhoneForFirestoreRule guarantees >= 3 chars and max 40 chars', () => {
  assert.equal(normalizePhoneForFirestoreRule(''), 'N/A');
  assert.equal(normalizePhoneForFirestoreRule('12'), 'N/A');
  assert.equal(normalizePhoneForFirestoreRule('  +959123456  '), '+959123456');
  assert.equal(normalizePhoneForFirestoreRule('9'.repeat(60)).length, 40);
});

test('clampRecentTimeline keeps newest 50 events when exceeding cap', () => {
  const events = Array.from({ length: 55 }, (_, i) => ({ seq: i + 1 }));
  const clamped = clampRecentTimeline(events, 50);
  assert.equal(clamped.length, 50);
  assert.equal(clamped[0].seq, 6);
  assert.equal(clamped[49].seq, 55);
});
