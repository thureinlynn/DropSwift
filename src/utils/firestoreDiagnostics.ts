export interface ParsedFirestoreErrorInfo {
  error: string;
  operationType?: string;
  path?: string | null;
  collectionName?: string | null;
  emailVerified?: boolean | null;
  email?: string | null;
}

export function extractCollectionFromPath(path?: string | null): string | null {
  if (!path || typeof path !== 'string') return null;
  const trimmed = path.trim().replace(/^\/+/, '');
  if (!trimmed) return null;
  const firstSegment = trimmed.split('/')[0]?.trim();
  return firstSegment || null;
}

export function parseFirestoreErrorInfo(error: unknown): ParsedFirestoreErrorInfo | null {
  if (!(error instanceof Error) || !error.message) return null;
  const raw = error.message.trim();
  if (!raw.startsWith('{') || !raw.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(raw) as {
      error?: unknown;
      operationType?: unknown;
      path?: unknown;
      authInfo?: {
        emailVerified?: unknown;
        email?: unknown;
      };
    };
    if (typeof parsed.error !== 'string') return null;
    const path = typeof parsed.path === 'string' ? parsed.path : null;
    return {
      error: parsed.error,
      operationType: typeof parsed.operationType === 'string' ? parsed.operationType : undefined,
      path,
      collectionName: extractCollectionFromPath(path),
      emailVerified:
        typeof parsed.authInfo?.emailVerified === 'boolean' ? parsed.authInfo.emailVerified : null,
      email: typeof parsed.authInfo?.email === 'string' ? parsed.authInfo.email : null,
    };
  } catch {
    return null;
  }
}

export function isPermissionDeniedMessageOrCode(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  if (code === 'permission-denied') return true;
  const parsed = parseFirestoreErrorInfo(error);
  const msg = parsed?.error || (error instanceof Error ? error.message : String(error ?? ''));
  const lower = msg.toLowerCase();
  return (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('permission denied')
  );
}

export function formatPermissionDeniedMessage(
  error: unknown,
  projectId: string,
): string {
  const parsed = parseFirestoreErrorInfo(error);
  const target = parsed?.path || parsed?.collectionName;
  const op = parsed?.operationType ? `${parsed.operationType} on ` : '';
  if (target) {
    return `Missing or insufficient Firestore permissions for ${op}"${target}". Publish the latest firestore.rules to Firebase project "${projectId}".`;
  }
  return `Missing or insufficient permissions in Firestore. Publish the latest firestore.rules to Firebase project "${projectId}".`;
}

export function normalizePhoneForFirestoreRule(rawPhone?: string | null): string {
  const cleaned = (rawPhone || '').trim().slice(0, 40);
  return cleaned.length >= 3 ? cleaned : 'N/A';
}

export function clampRecentTimeline<T>(timeline: T[], maxLen: number = 50): T[] {
  if (!Array.isArray(timeline) || maxLen <= 0) return [];
  if (timeline.length <= maxLen) return timeline;
  return timeline.slice(-maxLen);
}
