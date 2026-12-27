import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBookingDraftUpdates,
  buildAiAppContext,
  computeAdminOpsSummary,
  detectToolStatusLabel,
  formatToolLabel,
  isBurmeseText,
  sendAiAssistantMessage,
  trimAiHistory,
  type AiAssistantContextSnapshot,
  type AiChatMessage,
} from './aiAssistant';
import type { AppDataState, Facility, PackageBooking, ShipmentTrip, UserAccount } from '../types/domain';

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

test('buildAiAppContext strictly gates adminOps to authenticated admin role only', () => {
  const fullState: AppDataState = {
    facilities: TEST_FACILITIES,
    trips: TEST_TRIPS,
    bookings: TEST_BOOKINGS,
    users: [],
    settings: {
      showMmkEquivalent: true,
      displayCurrency: 'NATIVE',
      customFxToMmk: { USD: 4450, EUR: 4780, JPY: 29.5, KRW: 3.15, SGD: 3320, CNY: 615, THB: 130 },
      language: 'en',
      theme: 'light',
    },
  };
  const financeSources = {
    invoices: [
      {
        id: 'inv-1',
        invoiceNumber: 'INV-0001',
        bookingId: 'pkg-1',
        trackingCode: 'THA-270102-01-001',
        tripId: 'trip-th-soon',
        userId: 'u-1',
        customerName: 'Su Su',
        customerPhone: '+959123456',
        bookingSource: 'app' as const,
        currency: 'THB' as const,
        mmkFxRateSnapshot: 130,
        lineItems: [],
        subtotal: 300,
        discountType: 'flat' as const,
        discountValue: 0,
        discountAmount: 0,
        taxRatePercent: 0,
        taxAmount: 0,
        grandTotal: 300,
        paidAmount: 100,
        balanceDue: 200,
        status: 'partial' as const,
        createdByAdminId: 'adm-1',
        createdByAdminName: 'Admin',
        createdAt: futureIso(-1),
        updatedAt: futureIso(-1),
      },
    ],
    payments: [],
    expenses: [],
    shifts: [],
  };

  const customerUser: UserAccount = {
    id: 'u-1',
    name: 'Su Su',
    email: 'su@example.com',
    passwordHash: '',
    phone: '+959123456',
    role: 'user',
    authProvider: 'email',
    avatarSeed: 'Su',
    createdAt: futureIso(-5),
  };
  const adminUser: UserAccount = { ...customerUser, id: 'adm-1', role: 'admin' };

  const guestCtx = buildAiAppContext(fullState, null, financeSources);
  assert.equal(guestCtx.adminOps, undefined);

  const userCtx = buildAiAppContext(fullState, customerUser, financeSources);
  assert.equal(userCtx.adminOps, undefined);

  const adminCtx = buildAiAppContext(fullState, adminUser, financeSources);
  assert.ok(adminCtx.adminOps);
  assert.equal(adminCtx.adminOps.invoices.length, 1);
  assert.equal(adminCtx.adminOps.invoices[0].balanceDue, 200);
});

test('computeAdminOpsSummary computes exact counts, A/R, net cash, and dispatch/arrive queues', () => {
  const trips: ShipmentTrip[] = [
    ...TEST_TRIPS,
    {
      id: 'trip-dep',
      tripCode: 'SGP-270101-01',
      facilityId: 'fac-th',
      originCity: 'Singapore',
      destinationCity: 'Myanmar',
      departureDate: futureIso(-2),
      cutoffDate: futureIso(-3),
      estimatedDurationDays: '3 days',
      status: 'departed',
      rateCard: [],
    },
  ];
  const bookings: PackageBooking[] = [
    { ...TEST_BOOKINGS[0], id: 'b1', status: 'booked', tripId: 'trip-th-soon' },
    { ...TEST_BOOKINGS[0], id: 'b2', status: 'received', tripId: 'trip-th-soon' },
    { ...TEST_BOOKINGS[0], id: 'b3', status: 'in_transit', tripId: 'trip-dep' },
  ];
  const summary = computeAdminOpsSummary({
    bookings,
    trips,
    invoices: [
      {
        id: 'i1',
        invoiceNumber: 'INV-1',
        bookingId: 'b1',
        trackingCode: 'T1',
        tripId: 'trip-th-soon',
        customerName: 'A',
        customerPhone: '1',
        currency: 'THB',
        mmkFxRateSnapshot: 130,
        grandTotal: 300,
        paidAmount: 100,
        balanceDue: 200,
        status: 'partial',
        createdAt: futureIso(-1),
      },
    ],
    payments: [
      {
        id: 'p1',
        invoiceId: 'i1',
        invoiceNumber: 'INV-1',
        trackingCode: 'T1',
        customerName: 'A',
        currency: 'THB',
        amount: 100,
        amountMmkSnapshot: 13000,
        method: 'cash',
        isRefund: false,
        paidAt: futureIso(-1),
      },
    ],
    expenses: [
      {
        id: 'e1',
        category: 'fuel',
        description: 'Pickup fuel',
        amount: 5000,
        currency: 'MMK',
        amountMmkSnapshot: 5000,
        incurredAt: futureIso(-1),
      },
    ],
    shifts: [
      {
        id: 's1',
        registerName: 'Main',
        currency: 'MMK',
        status: 'open',
        openingFloat: 100000,
        cashCollected: 13000,
        transferCollected: 0,
        cardCollected: 0,
        walletCollected: 0,
        cashRefunds: 0,
        pettyCashTotal: 5000,
        openedAt: futureIso(-1),
      },
    ],
  });

  assert.equal(summary.totalBookings, 3);
  assert.equal(summary.bookedCount, 1);
  assert.equal(summary.receivedCount, 1);
  assert.equal(summary.inTransitCount, 1);
  assert.equal(summary.unpaidInvoiceCount, 1);
  assert.equal(summary.totalArMmk, 26000);
  assert.equal(summary.totalCollectedMmk, 13000);
  assert.equal(summary.totalExpensesMmk, 5000);
  assert.equal(summary.netCashMmk, 8000);
  assert.equal(summary.openShiftCount, 1);
  assert.equal(summary.dispatchReadyTrips.length, 1);
  assert.equal(summary.dispatchReadyTrips[0].tripCode, 'THA-270102-01');
  assert.equal(summary.arriveReadyTrips.length, 1);
  assert.equal(summary.arriveReadyTrips[0].tripCode, 'SGP-270101-01');
});

test('formatToolLabel and detectToolStatusLabel recognize new admin ops capabilities', () => {
  assert.equal(formatToolLabel('admin_update_fx_rates'), 'FX Rates');
  assert.equal(formatToolLabel('admin_record_payment'), 'POS Payment');
  assert.equal(formatToolLabel('admin_get_ops_briefing'), 'Ops Briefing');
  assert.match(detectToolStatusLabel('Update USD to 4500', 'en'), /exchange rate/i);
  assert.match(detectToolStatusLabel('ဒီနေ့ လုပ်ငန်းအကျဉ်းချုပ် ပြပါ', 'my'), /အကျဉ်းချုပ်/);
  assert.match(detectToolStatusLabel('Log fuel expense 20000 MMK', 'en'), /expense/i);
});
