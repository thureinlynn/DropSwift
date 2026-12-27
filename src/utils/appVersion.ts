declare const __APP_VERSION__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim().length > 0
    ? __APP_VERSION__.trim()
    : '20261227-154000';

export interface AppUpdateCheckResult {
  status: 'up-to-date' | 'update-available' | 'error';
  currentVersion: string;
  remoteVersion?: string;
  swHasWaiting?: boolean;
}

export interface ClearCachesResult {
  deletedCacheCount: number;
  unregisteredSwCount: number;
  clearedLocalKeys: number;
}

const SAFE_CLEARABLE_LOCAL_KEYS = [
  'dropswift_cargo_state_v1',
  'dropswift_admin_cal_collapsed_v1',
  'dropswift_packages_cal_collapsed_v1',
];

export function isNewerAppVersion(currentVersion: string, remoteVersion?: string | null): boolean {
  const curr = (currentVersion || '').trim();
  const remote = (remoteVersion || '').trim();
  if (!remote || !curr) return false;
  return remote !== curr;
}

export async function getBrowserCacheCount(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return 0;
  }
  try {
    const keys = await window.caches.keys();
    return keys.length;
  } catch {
    return 0;
  }
}

export async function checkAppUpdates(currentVersion: string = APP_VERSION): Promise<AppUpdateCheckResult> {
  let remoteVersion: string | undefined;
  let swHasWaiting = false;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        try {
          await reg.update();
        } catch {
          // ignore transient SW update errors
        }
        if (reg.waiting || reg.installing) {
          swHasWaiting = true;
        }
      }
    } catch {
      // ignore unsupported SW environments
    }
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 5000)
        : undefined;
    try {
      const res = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        return {
          status: swHasWaiting ? 'update-available' : 'error',
          currentVersion,
          swHasWaiting,
        };
      }
      const data = (await res.json()) as { version?: unknown };
      if (typeof data.version === 'string' && data.version.trim()) {
        remoteVersion = data.version.trim();
      }
    } finally {
      if (timer !== undefined && typeof window !== 'undefined') {
        window.clearTimeout(timer);
      }
    }
  } catch {
    if (swHasWaiting) {
      return { status: 'update-available', currentVersion, swHasWaiting };
    }
    return { status: 'error', currentVersion, swHasWaiting };
  }

  const updateAvailable =
    swHasWaiting || isNewerAppVersion(currentVersion, remoteVersion);

  return {
    status: updateAvailable ? 'update-available' : 'up-to-date',
    currentVersion,
    remoteVersion,
    swHasWaiting,
  };
}

/**
 * Clears PWA Cache Storage, unregisters service workers, removes stale non-auth
 * DropSwift UI/cache keys, and keeps Firebase Auth IndexedDB tokens intact.
 */
export async function clearAppCaches(): Promise<ClearCachesResult> {
  let deletedCacheCount = 0;
  let unregisteredSwCount = 0;
  let clearedLocalKeys = 0;

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(
        keys.map(async (key) => {
          const ok = await window.caches.delete(key);
          if (ok) deletedCacheCount += 1;
        }),
      );
    } catch {
      // ignore CacheStorage restrictions
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (reg) => {
          const ok = await reg.unregister();
          if (ok) unregisteredSwCount += 1;
        }),
      );
    } catch {
      // ignore SW errors
    }
  }

  if (typeof window !== 'undefined') {
    try {
      for (const key of SAFE_CLEARABLE_LOCAL_KEYS) {
        if (window.localStorage.getItem(key) !== null) {
          window.localStorage.removeItem(key);
          clearedLocalKeys += 1;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  return {
    deletedCacheCount,
    unregisteredSwCount,
    clearedLocalKeys,
  };
}
