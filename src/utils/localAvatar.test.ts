import test from 'node:test';
import assert from 'node:assert/strict';
import { getLocalMiniavsDataUri, sanitizeExternalAvatarUrl } from './localAvatar';

test('getLocalMiniavsDataUri generates deterministic offline SVG data URIs', () => {
  const felixA = getLocalMiniavsDataUri('Felix');
  const felixB = getLocalMiniavsDataUri('Felix');
  const alice = getLocalMiniavsDataUri('Alice');
  const empty = getLocalMiniavsDataUri('   ');
  const fallback = getLocalMiniavsDataUri('DropSwift');

  assert.ok(felixA.startsWith('data:image/svg+xml'));
  assert.ok(felixA.includes('%3Csvg') || felixA.includes('<svg'));
  assert.equal(felixA, felixB);
  assert.notEqual(felixA, alice);
  assert.equal(empty, fallback);
});

test('sanitizeExternalAvatarUrl allows safe HTTPS and relative paths while blocking unsafe protocols', () => {
  assert.equal(
    sanitizeExternalAvatarUrl('https://lh3.googleusercontent.com/a/example-photo'),
    'https://lh3.googleusercontent.com/a/example-photo',
  );
  assert.equal(sanitizeExternalAvatarUrl('/icons/avatar.png'), '/icons/avatar.png');
  assert.equal(sanitizeExternalAvatarUrl('//evil.com/x.png'), '');
  assert.equal(sanitizeExternalAvatarUrl('http://example.com/x.png'), '');
  assert.equal(sanitizeExternalAvatarUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeExternalAvatarUrl('data:image/svg+xml,<svg></svg>'), '');
  assert.equal(sanitizeExternalAvatarUrl(`https://example.com/${'a'.repeat(600)}`), '');
});
