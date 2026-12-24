import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBookingDraftUpdates,
  detectToolStatusLabel,
  isBurmeseText,
  runLocalAiAssistantFallback,
  trimAiHistory,
  type AiAssistantContextSnapshot,
  type AiChatMessage,
} from './aiAssistant';
import type { Facility, PackageBooking, ShipmentTrip } from '../types/domain';

const TEST_FACILITIES: Facility[] = [
  {
    id: 'fac-th',
    code: 'TH-HUB',
    region: 'TH',
    name: 'Bangkok Central Hub',
    city: 'Bangkok',
    country: 'Thailand',
    currency: 'THB',
    mmkFxRate: 130,
    facilityAddress: '123 Sukhumvit Rd, Bangkok 10110',
    pickupAddress: 'Yangon Main Desk, Bahan',
    phone: '+66 2 555 0100',
    viber: '+95 9 555 0100',
    whatsapp: '+66 8 555 0100',
    operatingHours: 'Mon-Sat 9:00-18:00',
  },
  {
    id: 'fac-sg',
    code: 'SG-HUB',
    region: 'SG',
    name: 'Singapore Express Hub',
    city: 'Singapore',
    country: 'Singapore',
    currency: 'SGD',
    mmkFxRate: 3320,
    facilityAddress: '45 Changi Cargo Park, SG 498765',
    pickupAddress: 'Yangon Main Desk, Bahan',
    phone: '+65 6555 0101',
    viber: '+95 9 555 0101',
    whatsapp: '+65 8555 0101',
    operatingHours: 'Mon-Sat 9:00-18:00',
  },
];

const futureIso = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

const TEST_TRIPS: ShipmentTrip[] = [
  {
    id: 'trip-sg-late',
    tripCode: 'SGN-270110-01',
    facilityId: 'fac-sg',
    originCity: 'Singapore',
    destinationCity: 'Myanmar',
    departureDate: futureIso(12),
    cutoffDate: futureIso(11),
    estimatedDurationDays: '2–3 days',
    status: 'scheduled',
    rateCard: [
      { id: 'r-sg-gen', itemType: 'General Cargo', unit: 'kg', rate: 12 },
    ],
  },
  {
    id: 'trip-th-soon',
    tripCode: 'THA-270102-01',
    facilityId: 'fac-th',
    originCity: 'Bangkok',
    destinationCity: 'Myanmar',
    departureDate: futureIso(3),
    cutoffDate: futureIso(2),
    estimatedDurationDays: '2–4 days',
    status: 'scheduled',
    rateCard: [
      { id: 'r-th-gen', itemType: 'General Cargo', unit: 'kg', rate: 150, minCharge: 150 },
      { id: 'r-th-cos', itemType: 'Cosmetics', unit: 'kg', rate: 200 },
    ],
  },
  {
    id: 'trip-th-dep',
    tripCode: 'THA-261201-01',
    facilityId: 'fac-th',
    originCity: 'Bangkok',
    destinationCity: 'Myanmar',
    departureDate: futureIso(-5),
    cutoffDate: futureIso(-6),
    estimatedDurationDays: '2–4 days',
    status: 'departed',
    rateCard: [{ id: 'r-th-old', itemType: 'General Cargo', unit: 'kg', rate: 140 }],
  },
];

const TEST_BOOKINGS: PackageBooking[] = [
  {
    id: 'pkg-1',
    trackingCode: 'THA-270102-01-001',
    tripId: 'trip-th-soon',
    facilityId: 'fac-th',
    userId: 'u-1',
    recipientName: 'Su Su',
    recipientPhone: '+959123456',
    currency: 'THB',
    mmkFxRateSnapshot: 130,
    items: [
      {
        id: 'i-1',
        rateCardItemId: 'r-th-gen',
        itemType: 'General Cargo',
        unit: 'kg',
        quantity: 2,
        unitRate: 150,
        lineTotal: 300,
      },
    ],
    subtotal: 300,
    handlingFee: 0,
    totalAmount: 300,
    totalMmkSnapshot: 39000,
    pricingConfirmed: false,
    status: 'booked',
    createdAt: futureIso(-1),
    updatedAt: futureIso(-1),
    timeline: [
      { status: 'booked', timestamp: futureIso(-1), location: 'Online Portal', note: 'Booked.' },
    ],
  },
  {
    id: 'pkg-2',
    trackingCode: 'THA-270102-01-002',
    tripId: 'trip-th-soon',
    facilityId: 'fac-th',
    userId: 'u-2',
    recipientName: 'Ko Ko',
    recipientPhone: '+959654321',
    currency: 'THB',
    mmkFxRateSnapshot: 130,
    items: [
      {
        id: 'i-2',
        rateCardItemId: 'r-th-cos',
        itemType: 'Cosmetics',
        unit: 'kg',
        quantity: 1,
        unitRate: 200,
        lineTotal: 200,
      },
    ],
    subtotal: 200,
    handlingFee: 0,
    totalAmount: 200,
    totalMmkSnapshot: 26000,
    pricingConfirmed: true,
    status: 'received',
    createdAt: futureIso(-1),
    updatedAt: futureIso(-1),
    timeline: [
      { status: 'received', timestamp: futureIso(-1), location: 'Bangkok', note: 'Received.' },
    ],
  },
];

const BASE_CONTEXT: AiAssistantContextSnapshot = {
  facilities: TEST_FACILITIES,
  shipmentTrips: TEST_TRIPS,
  currentUserBookings: TEST_BOOKINGS,
  settings: {
    showMmkEquivalent: true,
    displayCurrency: 'NATIVE',
    fxToMmk: { THB: 130, SGD: 3320, USD: 4450, EUR: 4780, JPY: 29.5, KRW: 3.15, CNY: 615, MMK: 1 },
    language: 'en',
  },
};

test('get_upcoming_trips sorts by nearest departure and excludes departed trips', () => {
  const res = runLocalAiAssistantFallback({
    message: 'Show upcoming trips',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'guest',
    isAuthenticated: false,
  });
  assert.equal(res.toolNamesUsed[0], 'get_upcoming_trips');
  const card = res.actionCards[0];
  assert.equal(card.type, 'trips');
  if (card.type === 'trips') {
    assert.equal(card.trips.length, 2);
    assert.equal(card.trips[0].tripCode, 'THA-270102-01');
    assert.equal(card.trips[0].status, 'boarding');
    assert.equal(card.trips[1].tripCode, 'SGN-270110-01');
  }
});

test('facility info lookup supports Burmese country keywords', () => {
  const res = runLocalAiAssistantFallback({
    message: 'ထိုင်း ဂိုဒေါင်လိပ်စာ ပြပေးပါ',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'guest',
    isAuthenticated: false,
  });
  assert.equal(isBurmeseText(res.reply), true);
  assert.equal(res.actionCards[0].type, 'facility');
  if (res.actionCards[0].type === 'facility') {
    assert.equal(res.actionCards[0].facility.id, 'fac-th');
  }
});

test('estimate_shipping_cost calculates native and MMK total with zero handling fee', () => {
  const res = runLocalAiAssistantFallback({
    message: 'Estimate 2.5kg cosmetics from Thailand',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'guest',
    isAuthenticated: false,
  });
  assert.equal(res.toolNamesUsed[0], 'estimate_shipping_cost');
  const card = res.actionCards[0];
  assert.equal(card.type, 'estimate');
  if (card.type === 'estimate') {
    assert.equal(card.currency, 'THB');
    assert.equal(card.totalAmount, 500);
    assert.equal(card.totalMmk, 65000);
  }
});

test('prepare_booking_draft always emits pending confirmation card without auto-submitting', () => {
  const res = runLocalAiAssistantFallback({
    message: 'Book 2kg general cargo from Thailand',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'guest',
    isAuthenticated: false,
  });
  assert.equal(res.toolNamesUsed[0], 'prepare_booking_draft');
  const card = res.actionCards[0];
  assert.equal(card.type, 'booking_draft');
  if (card.type === 'booking_draft') {
    assert.equal(card.status, 'pending');
    assert.equal(card.totalAmount, 300);
  }
});

test('track_my_packages prompts auth gate for guests and returns packages for signed-in users', () => {
  const guestRes = runLocalAiAssistantFallback({
    message: 'Track my packages',
    history: [],
    appContext: { ...BASE_CONTEXT, currentUserBookings: [] },
    userRole: 'guest',
    isAuthenticated: false,
  });
  assert.equal(guestRes.actionCards[0].type, 'auth_required');

  const userRes = runLocalAiAssistantFallback({
    message: 'Track my packages',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'user',
    isAuthenticated: true,
  });
  assert.equal(userRes.actionCards[0].type, 'tracking');
  if (userRes.actionCards[0].type === 'tracking') {
    assert.equal(userRes.actionCards[0].packages.length, 2);
  }
});

test('update_preferences emits immediate client effect to display MMK', () => {
  const res = runLocalAiAssistantFallback({
    message: 'Show prices in MMK',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'guest',
    isAuthenticated: false,
  });
  assert.equal(res.clientEffects.length, 1);
  assert.deepEqual(res.clientEffects[0], {
    type: 'update_preferences',
    patch: { displayCurrency: 'MMK', showMmkEquivalent: true },
  });
});

test('admin tools are strictly role-gated and require confirmation cards', () => {
  const userAttempt = runLocalAiAssistantFallback({
    message: 'Bulk dispatch THA-270102-01',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'user',
    isAuthenticated: true,
  });
  assert.equal(userAttempt.actionCards.length, 0);

  const adminRes = runLocalAiAssistantFallback({
    message: 'Bulk dispatch THA-270102-01',
    history: [],
    appContext: BASE_CONTEXT,
    userRole: 'admin',
    isAuthenticated: true,
  });
  assert.equal(adminRes.actionCards[0].type, 'admin_bulk_dispatch_confirm');
  if (adminRes.actionCards[0].type === 'admin_bulk_dispatch_confirm') {
    assert.equal(adminRes.actionCards[0].receivedCount, 1);
    assert.equal(adminRes.actionCards[0].bookedCount, 1);
    assert.equal(adminRes.actionCards[0].status, 'pending');
  }
});

test('trimAiHistory caps length to maxMessages and filters error entries', () => {
  const msgs: AiChatMessage[] = Array.from({ length: 14 }, (_, i) => ({
    id: `m-${i}`,
    role: i % 2 === 0 ? 'user' : 'assistant',
    content: `msg ${i}`,
    timestamp: futureIso(0),
    isError: i === 12,
  }));
  const trimmed = trimAiHistory(msgs, 10);
  assert.equal(trimmed.length, 10);
  assert.equal(trimmed.some((m) => m.content === 'msg 12'), false);
});

test('applyBookingDraftUpdates adds and updates items with accurate line totals', () => {
  const added = applyBookingDraftUpdates(TEST_BOOKINGS[0], TEST_TRIPS[1].rateCard, {
    action: 'add',
    itemType: 'Cosmetics',
    weightKg: 1.5,
    description: 'Serum',
  });
  assert.equal(added.items.length, 2);
  assert.equal(added.items[1].lineTotal, 300);
  assert.equal(added.items[1].description, 'Serum');

  const updated = applyBookingDraftUpdates(TEST_BOOKINGS[0], TEST_TRIPS[1].rateCard, {
    action: 'update',
    weightKg: 4,
  });
  assert.equal(updated.items[0].quantity, 4);
  assert.equal(updated.items[0].lineTotal, 600);
});

test('detectToolStatusLabel provides contextual English and Burmese status labels', () => {
  assert.equal(detectToolStatusLabel('Show upcoming trips', 'en'), 'Checking upcoming trips...');
  assert.match(detectToolStatusLabel('ပို့ဆောင်ခ တွက်ပေးပါ', 'my'), /တွက်ချက်/);
});
