import { createAvatar } from '@dicebear/core';
import * as miniavs from '@dicebear/miniavs';

const MAX_CACHE_ENTRIES = 200;
const MAX_AVATAR_URL_LENGTH = 600;
const avatarCache = new Map<string, string>();

/**
 * Generates a deterministic Miniavs SVG data URI locally with zero network requests.
 * Works offline, on restricted networks, and inside installed PWAs on every device.
 */
export function getLocalMiniavsDataUri(seed: string): string {
  const normalizedSeed = (seed || '').trim() || 'DropSwift';
  const cached = avatarCache.get(normalizedSeed);
  if (cached) {
    return cached;
  }

  try {
    const uri = createAvatar(miniavs, { seed: normalizedSeed }).toDataUri();
    if (!uri.startsWith('data:image/svg+xml')) {
      return '';
    }
    if (avatarCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = avatarCache.keys().next().value;
      if (oldestKey !== undefined) {
        avatarCache.delete(oldestKey);
      }
    }
    avatarCache.set(normalizedSeed, uri);
    return uri;
  } catch {
    return '';
  }
}

/**
 * Validates an external or app-relative avatar URL.
 * Strictly blocks data:, javascript:, http:, and protocol-relative URLs.
 */
export function sanitizeExternalAvatarUrl(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_LENGTH) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const normalized = parsed.toString();
    return parsed.protocol === 'https:' && normalized.length <= MAX_AVATAR_URL_LENGTH
      ? normalized
      : '';
  } catch {
    return '';
  }
}
