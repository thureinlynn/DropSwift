import type {
  Facility,
  LoyaltyConfig,
  PackageBooking,
  RewardNotification,
  ShipmentTrip,
} from '../types/domain';
import { computeUserTierStatus } from './loyalty';

export const REWARD_NOTIFICATIONS_STORAGE_KEY = 'dropswift_reward_notifications_v1';

const MAX_STORED_REWARD_NOTIFICATIONS = 100;
const LEGACY_SEED_DELIVERED_IDS = new Set(['pkg-104']);
const RECONCILE_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface RewardNotificationRepository {
  loadAll(): RewardNotification[];
  saveAll(items: RewardNotification[]): void;
  enqueue(item: RewardNotification): RewardNotification[];
  markSeen(id: string): RewardNotification[];
}

export interface CreateRewardNotificationInput {
  id?: string;
  userId: string;
  trackingCode: string;
  bookingId?: string;
  routeSummary?: string;
  pointsEarned: number;
  totalPoints: number;
  loyaltyConfig?: Partial<LoyaltyConfig> | null;
  completedAt?: string;
}

export function isEligibleRewardCustomerId(
  userId?: string | null,
  isWalkInCustomer?: boolean,
): boolean {
  if (isWalkInCustomer) return false;
  const uid = (userId || '').trim();
  if (!uid) return false;
  const lower = uid.toLowerCase();
  return !lower.startsWith('walkin') && !lower.startsWith('walk-in');
}

export function formatRouteSummary(
  facility?: Pick<Facility, 'city' | 'country'> | null,
  trip?: Pick<ShipmentTrip, 'originCity' | 'destinationCity'> | null,
): string | undefined {
  const origin = (facility?.city || trip?.originCity || '').trim();
  const dest = (trip?.destinationCity || 'Yangon').trim();
  if (!origin && !dest) return undefined;
  if (!origin) return dest;
  return `${origin} → ${dest}`;
}

export function createRewardNotificationRecord(
  input: CreateRewardNotificationInput,
): RewardNotification | null {
  const userId = (input.userId || '').trim();
  const trackingCode = (input.trackingCode || '').trim().toUpperCase();
  const pointsEarned = Math.max(0, Math.round(Number(input.pointsEarned) || 0));
  if (!isEligibleRewardCustomerId(userId) || !trackingCode || pointsEarned <= 0) {
    return null;
  }

  const totalPoints = Math.max(pointsEarned, Math.round(Number(input.totalPoints) || 0));
  const tierStatus = computeUserTierStatus(totalPoints, input.loyaltyConfig);
  const completedAt = input.completedAt || new Date().toISOString();
  const bookingId = input.bookingId?.trim() || undefined;
  const dedupeToken = (bookingId || trackingCode).replace(/[^a-zA-Z0-9_-]/g, '');

  return {
    id: input.id?.trim() || `rwd-${userId}-${dedupeToken}`,
    userId,
    trackingCode,
    ...(bookingId ? { bookingId } : {}),
    ...(input.routeSummary?.trim() ? { routeSummary: input.routeSummary.trim() } : {}),
    pointsEarned,
    totalPoints,
    tierName: tierStatus.tier,
    completedAt,
    seen: false,
  };
}

function getNotificationDedupeKey(n: Pick<RewardNotification, 'userId' | 'bookingId' | 'trackingCode'>): string {
  const user = (n.userId || '').trim();
  const ref = (n.bookingId || n.trackingCode || '').trim().toUpperCase();
  return `${user}::${ref}`;
}

export function normalizeRewardNotification(raw: unknown): RewardNotification | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const userId = typeof r.userId === 'string' ? r.userId.trim() : '';
  const trackingCode = typeof r.trackingCode === 'string' ? r.trackingCode.trim().toUpperCase() : '';
  const pointsEarned = Math.round(Number(r.pointsEarned) || 0);
  const totalPoints = Math.max(0, Math.round(Number(r.totalPoints) || 0));
  const tierName =
    r.tierName === 'Silver' || r.tierName === 'Gold' || r.tierName === 'VIP'
      ? r.tierName
      : 'Standard';
  const completedAt = typeof r.completedAt === 'string' && r.completedAt ? r.completedAt : new Date().toISOString();
  if (!id || !userId || !trackingCode || pointsEarned <= 0) return null;

  return {
    id,
    userId,
    trackingCode,
    ...(typeof r.bookingId === 'string' && r.bookingId.trim()
      ? { bookingId: r.bookingId.trim() }
      : {}),
    ...(typeof r.routeSummary === 'string' && r.routeSummary.trim()
      ? { routeSummary: r.routeSummary.trim() }
      : {}),
    pointsEarned,
    totalPoints,
    tierName,
    completedAt,
    seen: Boolean(r.seen),
  };
}

export function enqueueRewardNotification(
  list: RewardNotification[],
  incoming: RewardNotification,
): RewardNotification[] {
  const incomingKey = getNotificationDedupeKey(incoming);
  const alreadyPresent = list.some(
    (item) => item.id === incoming.id || getNotificationDedupeKey(item) === incomingKey,
  );
  if (alreadyPresent) return list;

  const next = [...list, incoming].sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  if (next.length <= MAX_STORED_REWARD_NOTIFICATIONS) return next;
  // Prefer keeping all unseen notifications when trimming oldest seen items
  const unseen = next.filter((n) => !n.seen);
  const seen = next.filter((n) => n.seen);
  const keepSeenCount = Math.max(0, MAX_STORED_REWARD_NOTIFICATIONS - unseen.length);
  return [...seen.slice(-keepSeenCount), ...unseen].sort((a, b) =>
    a.completedAt.localeCompare(b.completedAt),
  );
}

export function markRewardNotificationAsSeen(
  list: RewardNotification[],
  notificationId: string,
): RewardNotification[] {
  let changed = false;
  const next = list.map((item) => {
    if (item.id === notificationId && !item.seen) {
      changed = true;
      return { ...item, seen: true };
    }
    return item;
  });
  return changed ? next : list;
}

export function getUnseenRewardNotificationsForUser(
  list: RewardNotification[],
  userId?: string | null,
): RewardNotification[] {
  const cleanUserId = (userId || '').trim();
  if (!cleanUserId) return [];
  return list
    .filter((item) => item.userId === cleanUserId && !item.seen)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
}

export function getNextUnseenRewardNotification(
  list: RewardNotification[],
  userId?: string | null,
): RewardNotification | null {
  return getUnseenRewardNotificationsForUser(list, userId)[0] ?? null;
}

export function reconcileDeliveredRewardNotifications(params: {
  existing: RewardNotification[];
  userId: string;
  userPoints: number;
  bookings: PackageBooking[];
  facilitiesById: Record<string, Facility>;
  trips: ShipmentTrip[];
  loyaltyConfig?: Partial<LoyaltyConfig> | null;
  liveTransitionBookingIds?: Set<string>;
  nowMs?: number;
}): { next: RewardNotification[]; changed: boolean } {
  const cleanUserId = (params.userId || '').trim();
  if (!isEligibleRewardCustomerId(cleanUserId)) {
    return { next: params.existing, changed: false };
  }

  const nowMs = params.nowMs ?? Date.now();
  let next = params.existing;
  let changed = false;

  const tripsById: Record<string, ShipmentTrip> = {};
  for (const t of params.trips) tripsById[t.id] = t;

  for (const booking of params.bookings) {
    if (booking.userId !== cleanUserId) continue;
    if (booking.isWalkInCustomer) continue;
    if (booking.status !== 'delivered') continue;
    if (booking.pointsAwarded !== true) continue;
    const pointsEarned = Math.round(Number(booking.pointsEarned) || 0);
    if (pointsEarned <= 0) continue;
    if (LEGACY_SEED_DELIVERED_IDS.has(booking.id)) continue;

    const isLiveTransition = Boolean(params.liveTransitionBookingIds?.has(booking.id));
    const completedIso =
      booking.timeline
        .slice()
        .reverse()
        .find((ev) => ev.status === 'delivered')?.timestamp ||
      booking.updatedAt ||
      booking.createdAt;
    const completedMs = Date.parse(completedIso);
    const isRecent = Number.isFinite(completedMs) && nowMs - completedMs <= RECONCILE_WINDOW_MS;

    if (!isLiveTransition && !isRecent) continue;

    const record = createRewardNotificationRecord({
      userId: cleanUserId,
      trackingCode: booking.trackingCode,
      bookingId: booking.id,
      routeSummary: formatRouteSummary(
        params.facilitiesById[booking.facilityId],
        tripsById[booking.tripId],
      ),
      pointsEarned,
      totalPoints: Math.max(pointsEarned, Math.round(Number(params.userPoints) || 0)),
      loyaltyConfig: params.loyaltyConfig,
      completedAt: completedIso,
    });
    if (!record) continue;

    const updated = enqueueRewardNotification(next, record);
    if (updated !== next) {
      next = updated;
      changed = true;
    }
  }

  return { next, changed };
}

export function loadRewardNotificationsFromStorage(
  storage?: Pick<Storage, 'getItem'> | null,
): RewardNotification[] {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return [];
  try {
    const raw = target.getItem(REWARD_NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const deduped: RewardNotification[] = [];
    const seenKeys = new Set<string>();
    for (const entry of parsed) {
      const normalized = normalizeRewardNotification(entry);
      if (!normalized) continue;
      const key = `${normalized.id}::${getNotificationDedupeKey(normalized)}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      deduped.push(normalized);
    }
    return deduped;
  } catch {
    return [];
  }
}

export function saveRewardNotificationsToStorage(
  items: RewardNotification[],
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  const target =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    target.setItem(REWARD_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota/storage errors
  }
}

export function createLocalRewardNotificationRepository(): RewardNotificationRepository {
  return {
    loadAll: () => loadRewardNotificationsFromStorage(),
    saveAll: (items) => saveRewardNotificationsToStorage(items),
    enqueue: (item) => {
      const current = loadRewardNotificationsFromStorage();
      const next = enqueueRewardNotification(current, item);
      if (next !== current) {
        saveRewardNotificationsToStorage(next);
      }
      return next;
    },
    markSeen: (id) => {
      const current = loadRewardNotificationsFromStorage();
      const next = markRewardNotificationAsSeen(current, id);
      if (next !== current) {
        saveRewardNotificationsToStorage(next);
      }
      return next;
    },
  };
}
