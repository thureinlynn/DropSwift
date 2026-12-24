import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBookingDraftUpdates,
  detectToolStatusLabel,
  isBurmeseText,
  sendAiAssistantMessage,
  trimAiHistory,
  type AiAssistantContextSnapshot,
  type AiChatMessage,
} from './aiAssistant';
import type { Facility, PackageBooking, ShipmentTrip } from '../types/domain';

const futureIso = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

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
];

const TEST_TRIPS: ShipmentTrip[] = [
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
];

const BASE_CONTEXT: AiAssistantContextSnapshot = {
  facilities: TEST_FACILITIES,
  shipmentTrips: TEST_TRIPS,
  currentUserBookings: TEST_BOOKINGS,
  settings: {
    showMmkEquivalent: true,
    displayCurrency: 'NATIVE',
    fxToMmk: { THB: 130, MMK: 1 },
    language: 'en',
  },
};

test('trimAiHistory caps length to maxMessages, omits welcome-ai, and filters error entries', () => {
  const msgs: AiChatMessage[] = [
    { id: 'welcome-ai', role: 'assistant', content: 'Welcome!', timestamp: futureIso(0) },
    ...Array.from({ length: 14 }, (_, i) => ({
      id: `m-${i}`,
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `msg ${i}`,
      timestamp: futureIso(0),
      isError: i === 12,
    })),
  ];
  const trimmed = trimAiHistory(msgs, 10);
  assert.equal(trimmed.length, 10);
  assert.equal(trimmed.some((m) => m.content === 'Welcome!'), false);
  assert.equal(trimmed.some((m) => m.content === 'msg 12'), false);
});

test('applyBookingDraftUpdates adds and updates items with accurate line totals', () => {
  const added = applyBookingDraftUpdates(TEST_BOOKINGS[0], TEST_TRIPS[0].rateCard, {
    action: 'add',
    itemType: 'Cosmetics',
    weightKg: 1.5,
    description: 'Serum',
  });
  assert.equal(added.items.length, 2);
  assert.equal(added.items[1].lineTotal, 300);
  assert.equal(added.items[1].description, 'Serum');

  const updated = applyBookingDraftUpdates(TEST_BOOKINGS[0], TEST_TRIPS[0].rateCard, {
    action: 'update',
    weightKg: 4,
  });
  assert.equal(updated.items[0].quantity, 4);
  assert.equal(updated.items[0].lineTotal, 600);
});

test('detectToolStatusLabel and isBurmeseText handle English and Burmese correctly', () => {
  assert.equal(detectToolStatusLabel('Show upcoming trips', 'en'), 'Checking upcoming trips...');
  assert.match(detectToolStatusLabel('ပို့ဆောင်ခ တွက်ပေးပါ', 'my'), /တွက်ချက်|စဉ်းစား/);
  assert.equal(isBurmeseText('မင်္ဂလာပါ'), true);
  assert.equal(isBurmeseText('Hi'), false);
});

test('sendAiAssistantMessage forwards real Gemini responses without fabricating cards', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        reply: 'Hi there! How can I help you today?',
        actionCards: [],
        clientEffects: [],
        toolNamesUsed: [],
        source: 'gemini',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )) as typeof fetch;

  try {
    const res = await sendAiAssistantMessage({
      message: 'Hi',
      history: [],
      appContext: BASE_CONTEXT,
      userRole: 'guest',
      isAuthenticated: false,
    });
    assert.equal(res.source, 'gemini');
    assert.equal(res.reply, 'Hi there! How can I help you today?');
    assert.equal(res.actionCards.length, 0);
    assert.equal(res.toolNamesUsed.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('sendAiAssistantMessage surfaces honest errors on missing API key, 404, 502, and network failure', async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: 'Missing key', code: 'MISSING_API_KEY' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;
    await assert.rejects(
      sendAiAssistantMessage({
        message: 'Hi',
        history: [],
        appContext: BASE_CONTEXT,
        userRole: 'guest',
        isAuthenticated: false,
      }),
      /GEMINI_API_KEY/,
    );

    globalThis.fetch = (async () =>
      new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain' } })) as typeof fetch;
    await assert.rejects(
      sendAiAssistantMessage({
        message: 'Hi',
        history: [],
        appContext: BASE_CONTEXT,
        userRole: 'guest',
        isAuthenticated: false,
      }),
      /\/api\/chat/,
    );

    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await assert.rejects(
      sendAiAssistantMessage({
        message: 'မင်္ဂလာပါ',
        history: [],
        appContext: BASE_CONTEXT,
        userRole: 'guest',
        isAuthenticated: false,
      }),
      /\/api\/chat/,
    );

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ error: 'Upstream failed', code: 'UPSTREAM_AI_ERROR' }),
        { status: 502, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;
    await assert.rejects(
      sendAiAssistantMessage({
        message: 'Hi',
        history: [],
        appContext: BASE_CONTEXT,
        userRole: 'guest',
        isAuthenticated: false,
      }),
      /Upstream failed/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
