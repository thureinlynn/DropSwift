import type {
  BookingSource,
  CurrencyCode,
  DiscountType,
  ExpenseCategory,
  ExpenseRecord,
  Invoice,
  InvoiceLineItem,
  InvoiceStatus,
  PackageBooking,
  PackageStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentSplitPart,
  PosIntakeStage,
  ShipmentTrip,
  VolumetricDimensions,
} from '../types/domain';
import { CURRENCY_META, convertToMmk } from './currency';

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  air_sea_linehaul: 'Air / Sea Linehaul',
  customs: 'Customs & Clearance',
  packaging: 'Packaging Materials',
  fuel: 'Fuel & Local Delivery',
  staff: 'Staff & Labor',
  rent: 'Warehouse & Rent',
  misc: 'Miscellaneous',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
  card: 'Card',
  mobile_wallet: 'Mobile Wallet',
  split: 'Split Payment',
};

export const BOOKING_SOURCE_LABELS: Record<BookingSource, string> = {
  app: 'Customer App',
  walk_in: 'Walk-in Counter',
  phone: 'Phone Call',
  social_media: 'Messenger / Viber',
};

export const POS_INTAKE_STAGE_ORDER: PosIntakeStage[] = [
  'booked',
  'received_warehouse',
  'weighed_invoiced',
  'paid',
  'in_transit',
  'arrived',
  'ready_for_pickup',
  'delivered',
  'cancelled',
];

export const POS_INTAKE_STAGE_LABELS: Record<PosIntakeStage, string> = {
  booked: 'Booked',
  received_warehouse: 'Received at Warehouse',
  weighed_invoiced: 'Weighed / Invoiced',
  paid: 'Paid',
  in_transit: 'In Transit',
  arrived: 'Arrived',
  ready_for_pickup: 'Ready for Pickup',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function mapPosStageToPackageStatus(stage: PosIntakeStage): PackageStatus {
  switch (stage) {
    case 'booked':
      return 'booked';
    case 'received_warehouse':
    case 'weighed_invoiced':
    case 'paid':
      return 'received';
    case 'in_transit':
      return 'in_transit';
    case 'arrived':
    case 'ready_for_pickup':
      return 'ready_for_pickup';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
      return 'cancelled';
  }
}

export function derivePosIntakeStage(
  booking: Pick<
    PackageBooking,
    'status' | 'intakeStage' | 'pricingConfirmed' | 'paymentStatus' | 'invoiceId'
  >,
  linkedInvoice?: Pick<Invoice, 'status'> | null,
): PosIntakeStage {
  if (booking.status === 'cancelled' || booking.intakeStage === 'cancelled') {
    return 'cancelled';
  }
  if (booking.status === 'delivered') return 'delivered';
  if (booking.status === 'ready_for_pickup') {
    return booking.intakeStage === 'arrived' ? 'arrived' : 'ready_for_pickup';
  }
  if (booking.status === 'in_transit') return 'in_transit';

  const invStatus = linkedInvoice?.status ?? booking.paymentStatus;
  if (booking.status === 'received') {
    if (invStatus === 'paid') return 'paid';
    if (booking.pricingConfirmed || Boolean(booking.invoiceId) || invStatus === 'partial' || invStatus === 'unpaid') {
      if (booking.intakeStage === 'received_warehouse' && !booking.pricingConfirmed && !booking.invoiceId) {
        return 'received_warehouse';
      }
      return 'weighed_invoiced';
    }
    return 'received_warehouse';
  }
  return 'booked';
}

export function getCurrencyScale(currency: CurrencyCode): number {
  const decimals = CURRENCY_META[currency]?.decimals ?? 2;
  return decimals === 0 ? 1 : 100;
}

export function toMinorUnits(amount: number, currency: CurrencyCode): number {
  if (!Number.isFinite(amount)) return 0;
  const scale = getCurrencyScale(currency);
  return Math.round((amount + Number.EPSILON * Math.sign(amount)) * scale);
}

export function fromMinorUnits(units: number, currency: CurrencyCode): number {
  if (!Number.isFinite(units)) return 0;
  const scale = getCurrencyScale(currency);
  return scale === 1 ? Math.round(units) : Number((units / scale).toFixed(2));
}

export function roundCurrencyAmount(amount: number, currency: CurrencyCode): number {
  return fromMinorUnits(toMinorUnits(amount, currency), currency);
}

export function addMoney(a: number, b: number, currency: CurrencyCode): number {
  return fromMinorUnits(toMinorUnits(a, currency) + toMinorUnits(b, currency), currency);
}

export function subtractMoney(a: number, b: number, currency: CurrencyCode): number {
  return fromMinorUnits(toMinorUnits(a, currency) - toMinorUnits(b, currency), currency);
}

export function calculateVolumetricWeightKg(
  dims?: Partial<VolumetricDimensions> | null,
  divisor: number = 5000,
): number {
  if (!dims) return 0;
  const l = Math.max(0, Number(dims.length) || 0);
  const w = Math.max(0, Number(dims.width) || 0);
  const h = Math.max(0, Number(dims.height) || 0);
  if (l <= 0 || w <= 0 || h <= 0 || divisor <= 0) return 0;
  return Number(((l * w * h) / divisor).toFixed(2));
}

export function resolveChargeableWeightKg(actualKg: number, volumetricKg: number): number {
  const safeActual = Math.max(0, Number(actualKg) || 0);
  const safeVol = Math.max(0, Number(volumetricKg) || 0);
  return Number(Math.max(safeActual, safeVol).toFixed(2));
}

export function calculateLineItemTotal(
  quantity: number,
  unitPrice: number,
  currency: CurrencyCode,
): number {
  const safeQty = Number.isFinite(quantity) ? quantity : 0;
  const safePrice = Number.isFinite(unitPrice) ? unitPrice : 0;
  const scale = getCurrencyScale(currency);
  // Exact integer scaling from quantity (up to 3 decimal kg precision) * minor unit price
  const qtyMilli = Math.round(safeQty * 1000);
  const unitMinor = Math.round(safePrice * scale);
  const rawMinor = Math.round((qtyMilli * unitMinor) / 1000);
  return fromMinorUnits(rawMinor, currency);
}

export interface ComputedInvoiceTotals {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
}

export function computeInvoiceTotals(params: {
  lineItems: InvoiceLineItem[];
  currency: CurrencyCode;
  discountType: DiscountType;
  discountValue: number;
  taxRatePercent: number;
  paidAmount: number;
  isVoid?: boolean;
  isRefunded?: boolean;
}): ComputedInvoiceTotals {
  const {
    lineItems,
    currency,
    discountType,
    discountValue,
    taxRatePercent,
    paidAmount,
    isVoid,
    isRefunded,
  } = params;

  const subtotalUnits = lineItems.reduce(
    (sum, line) => sum + toMinorUnits(line.lineTotal, currency),
    0,
  );
  const nonNegativeSubtotalUnits = Math.max(0, subtotalUnits);

  let discountUnits = 0;
  const safeDiscountVal = Math.max(0, Number(discountValue) || 0);
  if (discountType === 'percent') {
    const pct = Math.min(100, safeDiscountVal);
    discountUnits = Math.round((nonNegativeSubtotalUnits * pct) / 100);
  } else {
    discountUnits = Math.min(nonNegativeSubtotalUnits, toMinorUnits(safeDiscountVal, currency));
  }

  const taxableBaseUnits = Math.max(0, nonNegativeSubtotalUnits - discountUnits);
  const safeTaxPct = Math.min(100, Math.max(0, Number(taxRatePercent) || 0));
  const taxUnits = Math.round((taxableBaseUnits * safeTaxPct) / 100);
  const grandTotalUnits = Math.max(0, taxableBaseUnits + taxUnits);

  const paidUnits = Math.max(0, toMinorUnits(paidAmount, currency));
  const balanceUnits = Math.max(0, grandTotalUnits - paidUnits);

  let status: InvoiceStatus;
  if (isVoid) {
    status = 'void';
  } else if (isRefunded) {
    status = 'refunded';
  } else if (grandTotalUnits > 0 && balanceUnits === 0) {
    status = 'paid';
  } else if (paidUnits > 0 && balanceUnits > 0) {
    status = 'partial';
  } else if (grandTotalUnits === 0 && paidUnits > 0) {
    status = 'paid';
  } else {
    status = 'unpaid';
  }

  return {
    subtotal: fromMinorUnits(subtotalUnits, currency),
    discountAmount: fromMinorUnits(discountUnits, currency),
    taxAmount: fromMinorUnits(taxUnits, currency),
    grandTotal: fromMinorUnits(grandTotalUnits, currency),
    paidAmount: fromMinorUnits(paidUnits, currency),
    balanceDue: fromMinorUnits(balanceUnits, currency),
    status,
  };
}

export function formatSequentialDocNumber(
  prefix: string,
  seq: number,
  date: Date = new Date(),
): string {
  const yy = String(date.getUTCFullYear()).slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const num = String(Math.max(1, Math.floor(seq))).padStart(4, '0');
  return `${prefix.toUpperCase()}-${yy}${mm}-${num}`;
}

export function formatInvoiceNumber(seq: number, date: Date = new Date()): string {
  return formatSequentialDocNumber('INV', seq, date);
}

export function formatReceiptNumber(seqOrStamp: number | string): string {
  const cleaned = String(seqOrStamp).replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase();
  return `RCPT-${cleaned || '0001'}`;
}

export interface WeightVarianceResult {
  hasVariance: boolean;
  deltaKg: number;
  deltaAmount: number;
  isTopUp: boolean;
  isCredit: boolean;
  suggestedLineItem: InvoiceLineItem | null;
}

export function calculateWeightVariance(params: {
  estimatedKg: number;
  actualKg: number;
  unitRatePerKg: number;
  currency: CurrencyCode;
}): WeightVarianceResult {
  const est = Math.max(0, Number(params.estimatedKg) || 0);
  const act = Math.max(0, Number(params.actualKg) || 0);
  const diffKg = Number((act - est).toFixed(2));
  if (Math.abs(diffKg) < 0.01) {
    return {
      hasVariance: false,
      deltaKg: 0,
      deltaAmount: 0,
      isTopUp: false,
      isCredit: false,
      suggestedLineItem: null,
    };
  }
  const deltaAmount = calculateLineItemTotal(diffKg, Math.max(0, params.unitRatePerKg), params.currency);
  const isTopUp = diffKg > 0;
  return {
    hasVariance: true,
    deltaKg: diffKg,
    deltaAmount,
    isTopUp,
    isCredit: !isTopUp,
    suggestedLineItem: {
      id: `wdiff-${Date.now()}`,
      category: 'weight_adjustment',
      description: isTopUp
        ? `Actual weight top-up (+${diffKg.toFixed(2)} kg over ${est.toFixed(2)} kg est.)`
        : `Actual weight credit (${diffKg.toFixed(2)} kg under ${est.toFixed(2)} kg est.)`,
      quantity: diffKg,
      unit: 'kg',
      unitPrice: Math.max(0, params.unitRatePerKg),
      lineTotal: deltaAmount,
      taxable: true,
    },
  };
}

export function validateSplitPayment(
  parts: PaymentSplitPart[],
  expectedTotal: number,
  currency: CurrencyCode,
): { ok: boolean; error?: string } {
  if (!Array.isArray(parts) || parts.length === 0) {
    return { ok: false, error: 'Add at least one payment tender line.' };
  }
  let sumUnits = 0;
  for (const part of parts) {
    const units = toMinorUnits(part.amount, currency);
    if (units <= 0) {
      return { ok: false, error: 'Each split tender amount must be greater than 0.' };
    }
    sumUnits += units;
  }
  const expectedUnits = toMinorUnits(expectedTotal, currency);
  if (sumUnits !== expectedUnits) {
    return {
      ok: false,
      error: `Split tender parts (${fromMinorUnits(sumUnits, currency)}) must equal payment total (${fromMinorUnits(expectedUnits, currency)}).`,
    };
  }
  return { ok: true };
}

export interface ShiftTally {
  cashCollected: number;
  transferCollected: number;
  cardCollected: number;
  walletCollected: number;
  cashRefunds: number;
  pettyCashTotal: number;
  expectedClosingCash: number;
  variance: number | null;
}

export function computeShiftSummary(params: {
  openingFloat: number;
  currency: CurrencyCode;
  payments: Pick<PaymentRecord, 'amount' | 'method' | 'splitParts' | 'isRefund' | 'shiftId' | 'currency'>[];
  expenses: Pick<ExpenseRecord, 'amount' | 'shiftId' | 'currency'>[];
  shiftId: string;
  actualClosingCash?: number;
}): ShiftTally {
  const { openingFloat, currency, payments, expenses, shiftId, actualClosingCash } = params;
  let cashIn = 0;
  let transferIn = 0;
  let cardIn = 0;
  let walletIn = 0;
  let cashOutRefund = 0;

  for (const p of payments) {
    if (p.shiftId !== shiftId || p.currency !== currency) continue;
    if (p.isRefund) {
      const amt = Math.abs(toMinorUnits(p.amount, currency));
      if (p.method === 'cash') {
        cashOutRefund += amt;
      } else if (p.method === 'split' && p.splitParts) {
        for (const sp of p.splitParts) {
          if (sp.method === 'cash') cashOutRefund += Math.abs(toMinorUnits(sp.amount, currency));
        }
      }
      continue;
    }

    if (p.method === 'split' && p.splitParts && p.splitParts.length > 0) {
      for (const sp of p.splitParts) {
        const u = Math.max(0, toMinorUnits(sp.amount, currency));
        if (sp.method === 'cash') cashIn += u;
        else if (sp.method === 'bank_transfer') transferIn += u;
        else if (sp.method === 'card') cardIn += u;
        else if (sp.method === 'mobile_wallet') walletIn += u;
      }
    } else {
      const u = Math.max(0, toMinorUnits(p.amount, currency));
      if (p.method === 'cash') cashIn += u;
      else if (p.method === 'bank_transfer') transferIn += u;
      else if (p.method === 'card') cardIn += u;
      else if (p.method === 'mobile_wallet') walletIn += u;
    }
  }

  let pettyUnits = 0;
  for (const exp of expenses) {
    if (exp.shiftId === shiftId && exp.currency === currency) {
      pettyUnits += Math.max(0, toMinorUnits(exp.amount, currency));
    }
  }

  const floatUnits = Math.max(0, toMinorUnits(openingFloat, currency));
  const expectedUnits = floatUnits + cashIn - cashOutRefund - pettyUnits;
  const varianceUnits =
    typeof actualClosingCash === 'number' && Number.isFinite(actualClosingCash)
      ? toMinorUnits(actualClosingCash, currency) - expectedUnits
      : null;

  return {
    cashCollected: fromMinorUnits(cashIn, currency),
    transferCollected: fromMinorUnits(transferIn, currency),
    cardCollected: fromMinorUnits(cardIn, currency),
    walletCollected: fromMinorUnits(walletIn, currency),
    cashRefunds: fromMinorUnits(cashOutRefund, currency),
    pettyCashTotal: fromMinorUnits(pettyUnits, currency),
    expectedClosingCash: fromMinorUnits(expectedUnits, currency),
    variance: varianceUnits !== null ? fromMinorUnits(varianceUnits, currency) : null,
  };
}

export interface FinanceKpis {
  todaysCollectionsMmk: number;
  totalRevenueMmk: number;
  accountsReceivableMmk: number;
  totalExpensesMmk: number;
  netProfitMmk: number;
  packagesHandled: number;
  totalWeightKg: number;
  avgRevenuePerKgMmk: number;
  unpaidInvoiceCount: number;
}

export interface TripProfitabilityRow {
  tripId: string;
  tripCode: string;
  routeLabel: string;
  packageCount: number;
  invoicedRevenueMmk: number;
  collectedMmk: number;
  receivableMmk: number;
  expenseMmk: number;
  netProfitMmk: number;
}

export interface DailyRevenuePoint {
  dateKey: string;
  collectedMmk: number;
  expenseMmk: number;
}

export function computeFinanceAnalytics(params: {
  invoices: Invoice[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  bookings: PackageBooking[];
  trips: ShipmentTrip[];
  referenceNow?: Date;
}): {
  kpis: FinanceKpis;
  tripPnl: TripProfitabilityRow[];
  revenueByMethodMmk: Record<Exclude<PaymentMethod, 'split'>, number>;
  dailyTrend: DailyRevenuePoint[];
} {
  const { invoices, payments, expenses, bookings, trips, referenceNow = new Date() } = params;
  const todayStr = referenceNow.toISOString().slice(0, 10);

  let todaysCollectionsMmk = 0;
  const revenueByMethodMmk: Record<Exclude<PaymentMethod, 'split'>, number> = {
    cash: 0,
    bank_transfer: 0,
    card: 0,
    mobile_wallet: 0,
  };
  const dailyMap = new Map<string, { collectedMmk: number; expenseMmk: number }>();

  for (const p of payments) {
    const sign = p.isRefund ? -1 : 1;
    const mmkAmt = sign * Math.abs(Math.round(p.amountMmkSnapshot || convertToMmk(p.amount, p.currency, p.mmkFxRateSnapshot)));
    if ((p.paidAt || '').slice(0, 10) === todayStr) {
      todaysCollectionsMmk += mmkAmt;
    }
    const dayKey = (p.paidAt || p.createdAt || '').slice(0, 10);
    if (dayKey) {
      const entry = dailyMap.get(dayKey) || { collectedMmk: 0, expenseMmk: 0 };
      entry.collectedMmk += mmkAmt;
      dailyMap.set(dayKey, entry);
    }

    if (p.method === 'split' && p.splitParts && p.splitParts.length > 0) {
      for (const sp of p.splitParts) {
        const spMmk = sign * Math.abs(convertToMmk(sp.amount, p.currency, p.mmkFxRateSnapshot));
        revenueByMethodMmk[sp.method] += spMmk;
      }
    } else if (p.method !== 'split') {
      revenueByMethodMmk[p.method] += mmkAmt;
    }
  }

  let totalRevenueMmk = 0;
  let accountsReceivableMmk = 0;
  let unpaidInvoiceCount = 0;
  const invoiceByTrip = new Map<string, { rev: number; col: number; ar: number }>();

  for (const inv of invoices) {
    if (inv.status === 'void') continue;
    const netGrand = inv.status === 'refunded' ? 0 : convertToMmk(inv.grandTotal, inv.currency, inv.mmkFxRateSnapshot);
    const paidMmk = inv.status === 'refunded' ? 0 : convertToMmk(inv.paidAmount, inv.currency, inv.mmkFxRateSnapshot);
    const arMmk =
      inv.status === 'unpaid' || inv.status === 'partial'
        ? convertToMmk(inv.balanceDue, inv.currency, inv.mmkFxRateSnapshot)
        : 0;
    totalRevenueMmk += netGrand;
    accountsReceivableMmk += arMmk;
    if (inv.status === 'unpaid' || inv.status === 'partial') {
      unpaidInvoiceCount += 1;
    }
    if (inv.tripId) {
      const cur = invoiceByTrip.get(inv.tripId) || { rev: 0, col: 0, ar: 0 };
      cur.rev += netGrand;
      cur.col += paidMmk;
      cur.ar += arMmk;
      invoiceByTrip.set(inv.tripId, cur);
    }
  }

  let totalExpensesMmk = 0;
  const expenseByTrip = new Map<string, number>();
  for (const exp of expenses) {
    const mmk = Math.round(exp.amountMmkSnapshot || convertToMmk(exp.amount, exp.currency, exp.mmkFxRateSnapshot));
    totalExpensesMmk += mmk;
    if (exp.tripId) {
      expenseByTrip.set(exp.tripId, (expenseByTrip.get(exp.tripId) || 0) + mmk);
    }
    const dayKey = (exp.incurredAt || exp.createdAt || '').slice(0, 10);
    if (dayKey) {
      const entry = dailyMap.get(dayKey) || { collectedMmk: 0, expenseMmk: 0 };
      entry.expenseMmk += mmk;
      dailyMap.set(dayKey, entry);
    }
  }

  let packagesHandled = 0;
  let totalWeightKg = 0;
  for (const b of bookings) {
    if (b.status === 'cancelled') continue;
    packagesHandled += 1;
    if (typeof b.confirmedWeightKg === 'number' && b.confirmedWeightKg > 0) {
      totalWeightKg += b.confirmedWeightKg;
    } else {
      for (const item of b.items) {
        if (item.unit === 'kg') totalWeightKg += Number(item.quantity) || 0;
      }
    }
  }
  totalWeightKg = Number(totalWeightKg.toFixed(2));
  const avgRevenuePerKgMmk =
    totalWeightKg > 0 ? Math.round(totalRevenueMmk / totalWeightKg) : 0;

  const tripPnl: TripProfitabilityRow[] = trips.map((trip) => {
    const invTotals = invoiceByTrip.get(trip.id) || { rev: 0, col: 0, ar: 0 };
    const expMmk = expenseByTrip.get(trip.id) || 0;
    const pkgCount = bookings.filter((b) => b.tripId === trip.id && b.status !== 'cancelled').length;
    return {
      tripId: trip.id,
      tripCode: trip.tripCode,
      routeLabel: `${trip.originCity} → ${trip.destinationCity}`,
      packageCount: pkgCount,
      invoicedRevenueMmk: invTotals.rev,
      collectedMmk: invTotals.col,
      receivableMmk: invTotals.ar,
      expenseMmk: expMmk,
      netProfitMmk: invTotals.rev - expMmk,
    };
  });

  const dailyTrend = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([dateKey, vals]) => ({
      dateKey,
      collectedMmk: vals.collectedMmk,
      expenseMmk: vals.expenseMmk,
    }));

  return {
    kpis: {
      todaysCollectionsMmk,
      totalRevenueMmk,
      accountsReceivableMmk,
      totalExpensesMmk,
      netProfitMmk: totalRevenueMmk - totalExpensesMmk,
      packagesHandled,
      totalWeightKg,
      avgRevenuePerKgMmk,
      unpaidInvoiceCount,
    },
    tripPnl,
    revenueByMethodMmk,
    dailyTrend,
  };
}

// ────────────────────────────────────────────────────────────────────
// CSV Utilities (Formula-Injection Safe Export + Bulk Import Validation)
// ────────────────────────────────────────────────────────────────────

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(str) && !/^-[0-9]+(\.[0-9]+)?$/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  // Prefix UTF-8 BOM for clean Excel compatibility with Myanmar/Unicode text
  return `\uFEFF${[headerLine, ...bodyLines].join('\r\n')}`;
}

export const ACCOUNTING_LEDGER_HEADERS = [
  'Invoice #',
  'Date',
  'Trip ID',
  'Customer',
  'Source',
  'Gross Amount',
  'Discount',
  'Tax',
  'Net Total',
  'Paid Amount',
  'Balance Due',
  'Payment Method',
  'Ref #',
  'Cost Category',
  'Admin User',
  'Status',
];

export type CsvExportPreset =
  | 'sales_invoices'
  | 'payment_receipts'
  | 'expenses_report'
  | 'ar_aging'
  | 'trip_pnl'
  | 'package_manifest';

export function generateAccountingExportCsv(params: {
  preset: CsvExportPreset;
  invoices: Invoice[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  bookings: PackageBooking[];
  trips: ShipmentTrip[];
  dateFrom?: string;
  dateTo?: string;
  tripId?: string;
  paymentStatus?: 'all' | InvoiceStatus;
  paymentMethod?: 'all' | PaymentMethod;
}): string {
  const {
    preset,
    invoices,
    payments,
    expenses,
    bookings,
    trips,
    dateFrom,
    dateTo,
    tripId,
    paymentStatus = 'all',
    paymentMethod = 'all',
  } = params;

  const tripsById = new Map(trips.map((t) => [t.id, t]));
  const inDateRange = (iso?: string) => {
    const day = (iso || '').slice(0, 10);
    if (!day) return true;
    if (dateFrom && day < dateFrom) return false;
    if (dateTo && day > dateTo) return false;
    return true;
  };

  if (preset === 'sales_invoices' || preset === 'ar_aging') {
    const filtered = invoices.filter((inv) => {
      if (!inDateRange(inv.createdAt)) return false;
      if (tripId && tripId !== 'ALL' && inv.tripId !== tripId) return false;
      if (preset === 'ar_aging' && inv.status !== 'unpaid' && inv.status !== 'partial') {
        return false;
      }
      if (paymentStatus !== 'all' && inv.status !== paymentStatus) return false;
      return true;
    });

    const rows = filtered.map((inv) => {
      const invPayments = payments.filter((p) => p.invoiceId === inv.id && !p.isRefund);
      const lastPay = invPayments[invPayments.length - 1];
      if (paymentMethod !== 'all' && lastPay?.method !== paymentMethod) {
        return null;
      }
      const trip = tripsById.get(inv.tripId);
      return [
        inv.invoiceNumber,
        inv.createdAt.slice(0, 10),
        trip?.tripCode || inv.tripId,
        inv.customerName,
        BOOKING_SOURCE_LABELS[inv.bookingSource] || inv.bookingSource,
        `${inv.subtotal} ${inv.currency}`,
        `${inv.discountAmount} ${inv.currency}`,
        `${inv.taxAmount} ${inv.currency}`,
        `${inv.grandTotal} ${inv.currency}`,
        `${inv.paidAmount} ${inv.currency}`,
        `${inv.balanceDue} ${inv.currency}`,
        lastPay ? PAYMENT_METHOD_LABELS[lastPay.method] : '-',
        lastPay?.referenceNumber || '-',
        'Cargo Revenue',
        inv.createdByAdminName,
        inv.status.toUpperCase(),
      ];
    }).filter((r): r is string[] => r !== null);

    return buildCsvDocument(ACCOUNTING_LEDGER_HEADERS, rows);
  }

  if (preset === 'payment_receipts') {
    const filtered = payments.filter((p) => {
      if (!inDateRange(p.paidAt || p.createdAt)) return false;
      if (tripId && tripId !== 'ALL' && p.tripId !== tripId) return false;
      if (paymentMethod !== 'all' && p.method !== paymentMethod) return false;
      return true;
    });
    const rows = filtered.map((p) => {
      const trip = tripsById.get(p.tripId);
      return [
        p.invoiceNumber,
        (p.paidAt || p.createdAt).slice(0, 10),
        trip?.tripCode || p.tripId,
        p.customerName,
        'POS Payment',
        `${p.amount} ${p.currency}`,
        '0',
        '0',
        `${p.amount} ${p.currency}`,
        `${p.amount} ${p.currency}`,
        '0',
        PAYMENT_METHOD_LABELS[p.method],
        p.referenceNumber || p.receiptNumber,
        p.isRefund ? 'Refund' : 'Payment Receipt',
        p.receivedByAdminName,
        p.isRefund ? 'REFUNDED' : 'RECEIVED',
      ];
    });
    return buildCsvDocument(ACCOUNTING_LEDGER_HEADERS, rows);
  }

  if (preset === 'expenses_report') {
    const filtered = expenses.filter((e) => {
      if (!inDateRange(e.incurredAt || e.createdAt)) return false;
      if (tripId && tripId !== 'ALL' && e.tripId !== tripId) return false;
      return true;
    });
    const rows = filtered.map((e) => [
      e.referenceNumber || e.id.slice(-8).toUpperCase(),
      (e.incurredAt || e.createdAt).slice(0, 10),
      e.tripCode || e.tripId || 'GENERAL',
      e.vendor || 'Operations',
      'Admin Expense',
      `${e.amount} ${e.currency}`,
      '0',
      '0',
      `${e.amount} ${e.currency}`,
      `${e.amount} ${e.currency}`,
      '0',
      e.shiftId ? 'Cash Drawer' : 'Operations',
      e.referenceNumber || '-',
      EXPENSE_CATEGORY_LABELS[e.category],
      e.createdByAdminName,
      'POSTED',
    ]);
    return buildCsvDocument(ACCOUNTING_LEDGER_HEADERS, rows);
  }

  if (preset === 'trip_pnl') {
    const analytics = computeFinanceAnalytics({
      invoices,
      payments,
      expenses,
      bookings,
      trips: tripId && tripId !== 'ALL' ? trips.filter((t) => t.id === tripId) : trips,
    });
    return buildCsvDocument(
      [
        'Trip ID',
        'Route',
        'Packages',
        'Invoiced Revenue (MMK)',
        'Collected (MMK)',
        'Accounts Receivable (MMK)',
        'Expenses (MMK)',
        'Net Profit (MMK)',
      ],
      analytics.tripPnl.map((row) => [
        row.tripCode,
        row.routeLabel,
        row.packageCount,
        row.invoicedRevenueMmk,
        row.collectedMmk,
        row.receivableMmk,
        row.expenseMmk,
        row.netProfitMmk,
      ]),
    );
  }

  // package_manifest
  const filteredBookings = bookings.filter((b) => {
    if (!inDateRange(b.createdAt)) return false;
    if (tripId && tripId !== 'ALL' && b.tripId !== tripId) return false;
    return true;
  });
  return buildCsvDocument(
    [
      'Tracking ID',
      'Date',
      'Trip ID',
      'Customer',
      'Phone',
      'Source',
      'Items',
      'Confirmed Weight (kg)',
      'Total Amount',
      'Payment Status',
      'Lifecycle Status',
    ],
    filteredBookings.map((b) => {
      const trip = tripsById.get(b.tripId);
      return [
        b.trackingCode,
        b.createdAt.slice(0, 10),
        trip?.tripCode || b.tripId,
        b.recipientName,
        b.recipientPhone,
        b.bookingSource ? BOOKING_SOURCE_LABELS[b.bookingSource] : 'Customer App',
        b.items.map((i) => `${i.itemType} (${i.quantity} ${i.unit})`).join('; '),
        b.confirmedWeightKg ?? '',
        `${b.totalAmount} ${b.currency}`,
        (b.paymentStatus || 'unpaid').toUpperCase(),
        b.status.toUpperCase(),
      ];
    }),
  );
}

export function parseCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const clean = csvText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) records.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) records.push(row);

  if (records.length === 0) return { headers: [], rows: [] };
  return { headers: records[0], rows: records.slice(1) };
}

export interface CsvImportBookingRow {
  rowNumber: number;
  trackingCode: string;
  tripCode: string;
  tripId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  itemType: string;
  weightKg: number;
  unitRate: number;
  source: BookingSource;
  notes?: string;
  errors: string[];
  valid: boolean;
}

export interface CsvImportExpenseRow {
  rowNumber: number;
  incurredAt: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  tripCode?: string;
  tripId?: string;
  vendor?: string;
  referenceNumber?: string;
  errors: string[];
  valid: boolean;
}

export const OFFLINE_BOOKINGS_TEMPLATE_CSV = buildCsvDocument(
  [
    'trackingCode',
    'tripCode',
    'customerName',
    'customerPhone',
    'customerEmail',
    'customerAddress',
    'itemType',
    'weightKg',
    'unitRate',
    'source',
    'notes',
  ],
  [
    [
      'DS-OFFLINE-1001',
      'BKK-261224-01',
      'Kyaw Zin Htet',
      '+95977123456',
      'kyaw@example.com',
      'Sanchaung, Yangon',
      'General Cargo',
      '3.5',
      '150',
      'walk_in',
      'Fragile tape applied',
    ],
  ],
);

export const EXPENSES_TEMPLATE_CSV = buildCsvDocument(
  ['date', 'category', 'description', 'amount', 'currency', 'tripCode', 'vendor', 'refNumber'],
  [
    [
      '2026-12-27',
      'air_sea_linehaul',
      'Bangkok-Yangon flight pallet fee',
      '4500',
      'THB',
      'BKK-261224-01',
      'Air Cargo Carrier',
      'AWB-99412',
    ],
  ],
);

export function validateBookingCsvImport(
  csvText: string,
  trips: ShipmentTrip[],
  existingTrackingCodes: string[],
): CsvImportBookingRow[] {
  const { headers, rows } = parseCsvText(csvText);
  if (headers.length === 0) return [];
  const headerIdx = new Map(headers.map((h, idx) => [h.toLowerCase().trim(), idx]));
  const getCol = (r: string[], name: string) => {
    const idx = headerIdx.get(name.toLowerCase());
    return idx !== undefined ? (r[idx] || '').trim() : '';
  };

  const tripByCode = new Map(trips.map((t) => [t.tripCode.toUpperCase(), t]));
  const existingSet = new Set(existingTrackingCodes.map((c) => c.toUpperCase()));
  const seenInCsv = new Set<string>();

  return rows.map((r, i) => {
    const rowNumber = i + 2;
    const errors: string[] = [];
    const rawTracking = getCol(r, 'trackingCode').toUpperCase();
    const tripCode = getCol(r, 'tripCode').toUpperCase();
    const customerName = getCol(r, 'customerName');
    const customerPhone = getCol(r, 'customerPhone');
    const customerEmail = getCol(r, 'customerEmail');
    const customerAddress = getCol(r, 'customerAddress');
    const itemType = getCol(r, 'itemType') || 'General Cargo';
    const weightKg = Number(getCol(r, 'weightKg'));
    const unitRateRaw = getCol(r, 'unitRate');
    const parsedRate = Number(unitRateRaw);
    const rawSource = getCol(r, 'source').toLowerCase();
    const source: BookingSource =
      rawSource === 'phone' || rawSource === 'social_media' || rawSource === 'walk_in' || rawSource === 'app'
        ? rawSource
        : 'walk_in';
    const notes = getCol(r, 'notes');

    if (!rawTracking || rawTracking.length < 4 || !/^[A-Z0-9-]+$/.test(rawTracking)) {
      errors.push('Invalid trackingCode (4+ A-Z/0-9/- chars required)');
    } else if (existingSet.has(rawTracking) || seenInCsv.has(rawTracking)) {
      errors.push(`Duplicate trackingCode: ${rawTracking}`);
    } else {
      seenInCsv.add(rawTracking);
    }

    const matchedTrip = tripByCode.get(tripCode);
    if (!tripCode || !matchedTrip) {
      errors.push(`Unknown tripCode: ${tripCode || '(empty)'}`);
    }
    if (!customerName) errors.push('Missing customerName');
    if (!customerPhone || customerPhone.length < 3) errors.push('Invalid customerPhone');
    if (!Number.isFinite(weightKg) || weightKg <= 0) errors.push('weightKg must be > 0');

    const fallbackRate = matchedTrip?.rateCard[0]?.rate ?? 0;
    const unitRate = unitRateRaw === '' ? fallbackRate : parsedRate;
    if (!Number.isFinite(unitRate) || unitRate < 0) errors.push('unitRate must be >= 0');

    return {
      rowNumber,
      trackingCode: rawTracking,
      tripCode,
      tripId: matchedTrip?.id,
      customerName,
      customerPhone,
      customerEmail: customerEmail || undefined,
      customerAddress: customerAddress || undefined,
      itemType,
      weightKg: Number.isFinite(weightKg) ? weightKg : 0,
      unitRate: Number.isFinite(unitRate) ? unitRate : 0,
      source,
      notes: notes || undefined,
      errors,
      valid: errors.length === 0,
    };
  });
}

const VALID_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  'air_sea_linehaul',
  'customs',
  'packaging',
  'fuel',
  'staff',
  'rent',
  'misc',
]);

const VALID_CURRENCIES = new Set<CurrencyCode>([
  'USD',
  'EUR',
  'JPY',
  'KRW',
  'SGD',
  'CNY',
  'THB',
  'MMK',
]);

export function validateExpenseCsvImport(
  csvText: string,
  trips: ShipmentTrip[],
): CsvImportExpenseRow[] {
  const { headers, rows } = parseCsvText(csvText);
  if (headers.length === 0) return [];
  const headerIdx = new Map(headers.map((h, idx) => [h.toLowerCase().trim(), idx]));
  const getCol = (r: string[], name: string) => {
    const idx = headerIdx.get(name.toLowerCase());
    return idx !== undefined ? (r[idx] || '').trim() : '';
  };

  const tripByCode = new Map(trips.map((t) => [t.tripCode.toUpperCase(), t]));

  return rows.map((r, i) => {
    const rowNumber = i + 2;
    const errors: string[] = [];
    const incurredAt = getCol(r, 'date');
    const rawCat = getCol(r, 'category').toLowerCase() as ExpenseCategory;
    const description = getCol(r, 'description');
    const amount = Number(getCol(r, 'amount'));
    const currency = (getCol(r, 'currency').toUpperCase() || 'MMK') as CurrencyCode;
    const tripCode = getCol(r, 'tripCode').toUpperCase();
    const vendor = getCol(r, 'vendor');
    const referenceNumber = getCol(r, 'refNumber');

    if (!/^\d{4}-\d{2}-\d{2}$/.test(incurredAt) || Number.isNaN(new Date(`${incurredAt}T00:00:00Z`).getTime())) {
      errors.push('Invalid date (expected YYYY-MM-DD)');
    }
    const category: ExpenseCategory = VALID_EXPENSE_CATEGORIES.has(rawCat) ? rawCat : 'misc';
    if (!VALID_EXPENSE_CATEGORIES.has(rawCat)) {
      errors.push(`Invalid category: ${rawCat || '(empty)'}`);
    }
    if (!description) errors.push('Missing description');
    if (!Number.isFinite(amount) || amount <= 0) errors.push('amount must be > 0');
    if (!VALID_CURRENCIES.has(currency)) errors.push(`Unsupported currency: ${currency}`);

    let tripId: string | undefined;
    if (tripCode) {
      const t = tripByCode.get(tripCode);
      if (!t) errors.push(`Unknown tripCode: ${tripCode}`);
      else tripId = t.id;
    }

    return {
      rowNumber,
      incurredAt,
      category,
      description,
      amount: Number.isFinite(amount) ? roundCurrencyAmount(amount, VALID_CURRENCIES.has(currency) ? currency : 'MMK') : 0,
      currency: VALID_CURRENCIES.has(currency) ? currency : 'MMK',
      tripCode: tripCode || undefined,
      tripId,
      vendor: vendor || undefined,
      referenceNumber: referenceNumber || undefined,
      errors,
      valid: errors.length === 0,
    };
  });
}
