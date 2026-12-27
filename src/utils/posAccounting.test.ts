import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMoney,
  buildCsvDocument,
  calculateLineItemTotal,
  calculateVolumetricWeightKg,
  calculateWeightVariance,
  computeFinanceAnalytics,
  computeInvoiceTotals,
  computeShiftSummary,
  derivePosIntakeStage,
  escapeCsvCell,
  formatInvoiceNumber,
  generateAccountingExportCsv,
  OFFLINE_BOOKINGS_TEMPLATE_CSV,
  parseCsvText,
  resolveChargeableWeightKg,
  subtractMoney,
  validateBookingCsvImport,
  validateExpenseCsvImport,
  validateSplitPayment,
} from './posAccounting';
import { createSeedState } from '../data/seed';
import type { ExpenseRecord, Invoice, PaymentRecord } from '../types/domain';

test('exact minor-unit arithmetic avoids floating point drift on USD and JPY', () => {
  // Classic JS float trap: 0.1 + 0.2 === 0.30000000000000004
  assert.equal(addMoney(0.1, 0.2, 'USD'), 0.3);
  assert.equal(subtractMoney(19.99, 10.1, 'USD'), 9.89);
  assert.equal(calculateLineItemTotal(1.33, 14.95, 'USD'), 19.88);
  assert.equal(calculateLineItemTotal(2.5, 1300, 'JPY'), 3250);
});

test('volumetric weight and chargeable weight choose max(actual, volumetric)', () => {
  const vol = calculateVolumetricWeightKg({ length: 40, width: 30, height: 25 });
  assert.equal(vol, 6); // 30000 / 5000 = 6.00 kg
  assert.equal(resolveChargeableWeightKg(4.5, vol), 6);
  assert.equal(resolveChargeableWeightKg(7.25, vol), 7.25);
  assert.equal(calculateVolumetricWeightKg({ length: 0, width: 20, height: 10 }), 0);
});

test('computeInvoiceTotals calculates flat/percent discount, tax, partial, and paid states', () => {
  const baseLines = [
    {
      id: 'l1',
      description: 'Air Cargo 5 kg',
      category: 'freight' as const,
      quantity: 5,
      unit: 'kg',
      unitPrice: 12.5,
      lineTotal: 62.5,
    },
    {
      id: 'l2',
      description: 'Repackaging',
      category: 'repackaging' as const,
      quantity: 1,
      unit: 'box',
      unitPrice: 7.5,
      lineTotal: 7.5,
    },
  ];

  const pctInv = computeInvoiceTotals({
    lineItems: baseLines,
    currency: 'USD',
    discountType: 'percent',
    discountValue: 10, // $7.00 off $70.00 -> $63.00
    taxRatePercent: 5, // 5% of $63.00 -> $3.15
    paidAmount: 20,
  });
  assert.equal(pctInv.subtotal, 70);
  assert.equal(pctInv.discountAmount, 7);
  assert.equal(pctInv.taxAmount, 3.15);
  assert.equal(pctInv.grandTotal, 66.15);
  assert.equal(pctInv.paidAmount, 20);
  assert.equal(pctInv.balanceDue, 46.15);
  assert.equal(pctInv.status, 'partial');

  const settled = computeInvoiceTotals({
    lineItems: baseLines,
    currency: 'USD',
    discountType: 'flat',
    discountValue: 10,
    taxRatePercent: 0,
    paidAmount: 60,
  });
  assert.equal(settled.grandTotal, 60);
  assert.equal(settled.balanceDue, 0);
  assert.equal(settled.status, 'paid');

  const voided = computeInvoiceTotals({
    lineItems: baseLines,
    currency: 'USD',
    discountType: 'flat',
    discountValue: 0,
    taxRatePercent: 0,
    paidAmount: 0,
    isVoid: true,
  });
  assert.equal(voided.status, 'void');
});

test('calculateWeightVariance detects overweight top-up and underweight credit cleanly', () => {
  const topUp = calculateWeightVariance({
    estimatedKg: 2.0,
    actualKg: 3.4,
    unitRatePerKg: 150,
    currency: 'THB',
  });
  assert.equal(topUp.hasVariance, true);
  assert.equal(topUp.isTopUp, true);
  assert.equal(topUp.deltaKg, 1.4);
  assert.equal(topUp.deltaAmount, 210);
  assert.ok(topUp.suggestedLineItem);

  const credit = calculateWeightVariance({
    estimatedKg: 5.0,
    actualKg: 4.2,
    unitRatePerKg: 10,
    currency: 'USD',
  });
  assert.equal(credit.hasVariance, true);
  assert.equal(credit.isCredit, true);
  assert.equal(credit.deltaKg, -0.8);
  assert.equal(credit.deltaAmount, -8);

  const match = calculateWeightVariance({
    estimatedKg: 3.0,
    actualKg: 3.0,
    unitRatePerKg: 10,
    currency: 'USD',
  });
  assert.equal(match.hasVariance, false);
});

test('validateSplitPayment verifies parts sum exactly to tender total', () => {
  assert.equal(
    validateSplitPayment(
      [
        { method: 'cash', amount: 10.1 },
        { method: 'card', amount: 9.89 },
      ],
      19.99,
      'USD',
    ).ok,
    true,
  );
  assert.equal(
    validateSplitPayment(
      [
        { method: 'cash', amount: 10 },
        { method: 'card', amount: 5 },
      ],
      19.99,
      'USD',
    ).ok,
    false,
  );
});

test('computeShiftSummary computes cash collected, refunds, petty cash, and variance', () => {
  const tally = computeShiftSummary({
    openingFloat: 50000,
    currency: 'MMK',
    shiftId: 'shift-1',
    payments: [
      {
        amount: 30000,
        method: 'cash',
        isRefund: false,
        shiftId: 'shift-1',
        currency: 'MMK',
      },
      {
        amount: 45000,
        method: 'split',
        splitParts: [
          { method: 'cash', amount: 20000 },
          { method: 'bank_transfer', amount: 25000 },
        ],
        isRefund: false,
        shiftId: 'shift-1',
        currency: 'MMK',
      },
      {
        amount: 5000,
        method: 'cash',
        isRefund: true,
        shiftId: 'shift-1',
        currency: 'MMK',
      },
    ],
    expenses: [
      { amount: 8000, shiftId: 'shift-1', currency: 'MMK' },
    ],
    actualClosingCash: 86500,
  });

  // 50,000 + 30,000 + 20,000 - 5,000 - 8,000 = 87,000
  assert.equal(tally.cashCollected, 50000);
  assert.equal(tally.transferCollected, 25000);
  assert.equal(tally.cashRefunds, 5000);
  assert.equal(tally.pettyCashTotal, 8000);
  assert.equal(tally.expectedClosingCash, 87000);
  assert.equal(tally.variance, -500);
});

test('computeFinanceAnalytics computes KPIs, A/R, and trip profitability accurately', () => {
  const seed = createSeedState();
  const trip = seed.trips[0];
  const invoices: Invoice[] = [
    {
      id: 'inv-1',
      invoiceNumber: formatInvoiceNumber(1, new Date('2026-12-27T00:00:00Z')),
      bookingId: seed.bookings[0].id,
      trackingCode: seed.bookings[0].trackingCode,
      tripId: trip.id,
      userId: seed.bookings[0].userId,
      customerName: 'Aung',
      customerPhone: '+959111',
      bookingSource: 'walk_in',
      currency: 'THB',
      mmkFxRateSnapshot: 130,
      lineItems: [],
      subtotal: 1000,
      discountType: 'flat',
      discountValue: 0,
      discountAmount: 0,
      taxRatePercent: 0,
      taxAmount: 0,
      grandTotal: 1000,
      paidAmount: 600,
      balanceDue: 400,
      status: 'partial',
      createdByAdminId: 'admin-1',
      createdByAdminName: 'Admin',
      createdAt: '2026-12-27T02:00:00Z',
      updatedAt: '2026-12-27T02:00:00Z',
    },
  ];
  const payments: PaymentRecord[] = [
    {
      id: 'pay-1',
      receiptNumber: 'RCPT-0001',
      invoiceId: 'inv-1',
      invoiceNumber: 'INV-2612-0001',
      bookingId: seed.bookings[0].id,
      trackingCode: seed.bookings[0].trackingCode,
      tripId: trip.id,
      userId: seed.bookings[0].userId,
      customerName: 'Aung',
      currency: 'THB',
      mmkFxRateSnapshot: 130,
      amount: 600,
      amountMmkSnapshot: 78000,
      method: 'cash',
      isRefund: false,
      receivedByAdminId: 'admin-1',
      receivedByAdminName: 'Admin',
      paidAt: '2026-12-27T03:00:00Z',
      createdAt: '2026-12-27T03:00:00Z',
    },
  ];
  const expenses: ExpenseRecord[] = [
    {
      id: 'exp-1',
      category: 'air_sea_linehaul',
      description: 'Cargo fee',
      amount: 300,
      currency: 'THB',
      mmkFxRateSnapshot: 130,
      amountMmkSnapshot: 39000,
      tripId: trip.id,
      tripCode: trip.tripCode,
      incurredAt: '2026-12-27',
      createdByAdminId: 'admin-1',
      createdByAdminName: 'Admin',
      createdAt: '2026-12-27T04:00:00Z',
      updatedAt: '2026-12-27T04:00:00Z',
    },
  ];

  const result = computeFinanceAnalytics({
    invoices,
    payments,
    expenses,
    bookings: seed.bookings,
    trips: seed.trips,
    referenceNow: new Date('2026-12-27T12:00:00Z'),
  });

  assert.equal(result.kpis.todaysCollectionsMmk, 78000);
  assert.equal(result.kpis.totalRevenueMmk, 130000);
  assert.equal(result.kpis.accountsReceivableMmk, 52000);
  assert.equal(result.kpis.totalExpensesMmk, 39000);
  assert.equal(result.kpis.netProfitMmk, 91000);
  assert.equal(result.revenueByMethodMmk.cash, 78000);

  const row = result.tripPnl.find((r) => r.tripId === trip.id)!;
  assert.equal(row.netProfitMmk, 91000);
});

test('CSV escaping prevents spreadsheet formula injection and round-trips quoted fields', () => {
  assert.equal(escapeCsvCell('=CMD|calc'), "'=CMD|calc");
  assert.equal(escapeCsvCell('+SUM(A1)'), "'+SUM(A1)");
  assert.equal(escapeCsvCell('-450'), '-450'); // plain negative number stays numeric
  const csv = buildCsvDocument(['Name', 'Note'], [['Alice, Bob', 'Line "A"']]);
  const parsed = parseCsvText(csv);
  assert.deepEqual(parsed.headers, ['Name', 'Note']);
  assert.deepEqual(parsed.rows[0], ['Alice, Bob', 'Line "A"']);
});

test('CSV bulk import validators flag duplicate tracking IDs, invalid dates, and bad numbers', () => {
  const seed = createSeedState();
  const existingTripCode = seed.trips[0].tripCode;
  const bookingCsv = [
    'trackingCode,tripCode,customerName,customerPhone,itemType,weightKg,unitRate,source',
    `DS-NEW-9001,${existingTripCode},Su Su,+95912345,Shoes,2.5,140,phone`,
    `DS-EXISTING-1,${existingTripCode},No Phone,,Shoes,-1,10,walk_in`,
  ].join('\n');

  const parsedBookings = validateBookingCsvImport(bookingCsv, seed.trips, ['DS-EXISTING-1']);
  assert.equal(parsedBookings.length, 2);
  assert.equal(parsedBookings[0].valid, true);
  assert.equal(parsedBookings[1].valid, false);
  assert.ok(parsedBookings[1].errors.some((e) => e.includes('Duplicate')));
  assert.ok(parsedBookings[1].errors.some((e) => e.includes('weightKg')));

  const expenseCsv = [
    'date,category,description,amount,currency,tripCode',
    `2026-12-27,customs,Duty fee,250,USD,${existingTripCode}`,
    `bad-date,invalid_cat,,0,XYZ,UNKNOWN-TRIP`,
  ].join('\n');
  const parsedExpenses = validateExpenseCsvImport(expenseCsv, seed.trips);
  assert.equal(parsedExpenses[0].valid, true);
  assert.equal(parsedExpenses[1].valid, false);
  assert.equal(parsedExpenses[1].errors.length, 6);

  assert.ok(OFFLINE_BOOKINGS_TEMPLATE_CSV.includes('trackingCode'));
  const exportCsv = generateAccountingExportCsv({
    preset: 'package_manifest',
    invoices: [],
    payments: [],
    expenses: [],
    bookings: seed.bookings,
    trips: seed.trips,
  });
  assert.ok(exportCsv.includes('Tracking ID'));
});

test('derivePosIntakeStage resolves full warehouse-to-pickup lifecycle', () => {
  assert.equal(
    derivePosIntakeStage({ status: 'booked', pricingConfirmed: false }),
    'booked',
  );
  assert.equal(
    derivePosIntakeStage({
      status: 'received',
      pricingConfirmed: false,
      intakeStage: 'received_warehouse',
    }),
    'received_warehouse',
  );
  assert.equal(
    derivePosIntakeStage({
      status: 'received',
      pricingConfirmed: true,
      paymentStatus: 'unpaid',
    }),
    'weighed_invoiced',
  );
  assert.equal(
    derivePosIntakeStage({
      status: 'received',
      pricingConfirmed: true,
      paymentStatus: 'paid',
    }),
    'paid',
  );
  assert.equal(
    derivePosIntakeStage({
      status: 'cancelled',
      pricingConfirmed: false,
    }),
    'cancelled',
  );
});
