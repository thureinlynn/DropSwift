import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_VERSION, clearAppCaches, isNewerAppVersion } from './appVersion';

test('APP_VERSION exposes a non-empty YYYYMMDD-HHmmss style fallback and detects mismatches cleanly', () => {
  assert.match(APP_VERSION, /^\d{8}-\d{6}$/);
  assert.equal(isNewerAppVersion('20261226-164122', '20261226-164122'), false);
  assert.equal(isNewerAppVersion('20261226-164122', '20261227-101500'), true);
  assert.equal(isNewerAppVersion('20261226-164122', ''), false);
  assert.equal(isNewerAppVersion('20261226-164122', null), false);
});

test('clearAppCaches resolves safely when running outside a browser context', async () => {
  const result = await clearAppCaches();
  assert.deepEqual(result, {
    deletedCacheCount: 0,
    unregisteredSwCount: 0,
    clearedLocalKeys: 0,
  });
});
