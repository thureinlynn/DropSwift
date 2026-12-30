import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isPermissionDeniedError,
  OperationType,
} from '../lib/firebase';
import type {
  AuditActionType,
  AuditLogEntry,
  BookingAddOn,
  BookingSource,
  CashShift,
  CurrencyCode,
  DiscountType,
  ExpenseCategory,
  ExpenseRecord,
  Invoice,
  InvoiceLineItem,
  InvoiceStatus,
  LoyaltyConfig,
  PackageBooking,
  PackageItem,
  PaymentMethod,
  PaymentRecord,
  PaymentSplitPart,
  PosIntakeStage,
  VolumetricDimensions,
} from '../types/domain';
import { convertToMmk } from '../utils/currency';
import { calculateNextBookingPointsAward, normalizeLoyaltyConfig } from '../utils/loyalty';
import {
  addMoney,
  computeInvoiceTotals,
  derivePosIntakeStage,
  formatSequentialDocNumber,
  mapPosStageToPackageStatus,
  roundCurrencyAmount,
  subtractMoney,
} from '../utils/posAccounting';
import {
  clampRecentTimeline,
  normalizePhoneForFirestoreRule,
} from '../utils/firestoreDiagnostics';

function sanitizeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.map((item) =>
        item &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        Object.getPrototypeOf(item) === Object.prototype
          ? stripUndefined(item as Record<string, unknown>)
          : item,
      );
    } else if (
      v &&
      typeof v === 'object' &&
      !(v instanceof Timestamp) &&
      Object.getPrototypeOf(v) === Object.prototype
    ) {
      out[k] = stripUndefined(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function normalizePhoneForRule(rawPhone?: string | null): string {
  return normalizePhoneForFirestoreRule(rawPhone);
}

function makeUniqueId(prefix: string): string {
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  return sanitizeId(`${prefix}-${Date.now()}-${rand}`);
}

function requireActor(): { uid: string; name: string } {
  const user = auth.currentUser;
  if (!user?.uid) {
    throw new Error('Admin authentication required.');
  }
  return {
    uid: sanitizeId(user.uid),
    name: (user.displayName || user.email || 'Admin Staff').trim().slice(0, 120),
  };
}

function mapInvoiceDoc(id: string, data: Record<string, unknown>): Invoice {
  return {
    id,
    invoiceNumber: String(data.invoiceNumber || ''),
    bookingId: String(data.bookingId || ''),
    trackingCode: String(data.trackingCode || ''),
    tripId: String(data.tripId || ''),
    userId: String(data.userId || ''),
    customerName: String(data.customerName || ''),
    customerPhone: String(data.customerPhone || ''),
    ...(data.customerEmail ? { customerEmail: String(data.customerEmail) } : {}),
    bookingSource: (data.bookingSource as BookingSource) || 'app',
    currency: (data.currency as CurrencyCode) || 'USD',
    mmkFxRateSnapshot: Number(data.mmkFxRateSnapshot) || 1,
    lineItems: (Array.isArray(data.lineItems) ? data.lineItems : []) as InvoiceLineItem[],
    subtotal: Number(data.subtotal) || 0,
    discountType: (data.discountType as DiscountType) || 'flat',
    discountValue: Number(data.discountValue) || 0,
    discountAmount: Number(data.discountAmount) || 0,
    taxRatePercent: Number(data.taxRatePercent) || 0,
    taxAmount: Number(data.taxAmount) || 0,
    grandTotal: Number(data.grandTotal) || 0,
    paidAmount: Number(data.paidAmount) || 0,
    balanceDue: Number(data.balanceDue) || 0,
    status: (data.status as InvoiceStatus) || 'unpaid',
    ...(data.dueDate ? { dueDate: String(data.dueDate) } : {}),
    ...(data.notes ? { notes: String(data.notes) } : {}),
    createdByAdminId: String(data.createdByAdminId || ''),
    createdByAdminName: String(data.createdByAdminName || 'Admin'),
    ...(data.updatedByAdminId ? { updatedByAdminId: String(data.updatedByAdminId) } : {}),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapPaymentDoc(id: string, data: Record<string, unknown>): PaymentRecord {
  return {
    id,
    receiptNumber: String(data.receiptNumber || ''),
    invoiceId: String(data.invoiceId || ''),
    invoiceNumber: String(data.invoiceNumber || ''),
    bookingId: String(data.bookingId || ''),
    trackingCode: String(data.trackingCode || ''),
    tripId: String(data.tripId || ''),
    userId: String(data.userId || ''),
    customerName: String(data.customerName || ''),
    currency: (data.currency as CurrencyCode) || 'USD',
    mmkFxRateSnapshot: Number(data.mmkFxRateSnapshot) || 1,
    amount: Number(data.amount) || 0,
    amountMmkSnapshot: Number(data.amountMmkSnapshot) || 0,
    method: (data.method as PaymentMethod) || 'cash',
    ...(Array.isArray(data.splitParts) ? { splitParts: data.splitParts as PaymentSplitPart[] } : {}),
    ...(data.referenceNumber ? { referenceNumber: String(data.referenceNumber) } : {}),
    ...(data.shiftId ? { shiftId: String(data.shiftId) } : {}),
    isRefund: Boolean(data.isRefund),
    ...(data.notes ? { notes: String(data.notes) } : {}),
    receivedByAdminId: String(data.receivedByAdminId || ''),
    receivedByAdminName: String(data.receivedByAdminName || 'Admin'),
    paidAt: String(data.paidAt || toIsoString(data.createdAt)),
    createdAt: toIsoString(data.createdAt),
  };
}

function mapExpenseDoc(id: string, data: Record<string, unknown>): ExpenseRecord {
  return {
    id,
    category: (data.category as ExpenseCategory) || 'misc',
    description: String(data.description || ''),
    amount: Number(data.amount) || 0,
    currency: (data.currency as CurrencyCode) || 'MMK',
    mmkFxRateSnapshot: Number(data.mmkFxRateSnapshot) || 1,
    amountMmkSnapshot: Number(data.amountMmkSnapshot) || 0,
    ...(data.tripId ? { tripId: String(data.tripId) } : {}),
    ...(data.tripCode ? { tripCode: String(data.tripCode) } : {}),
    ...(data.shiftId ? { shiftId: String(data.shiftId) } : {}),
    ...(data.vendor ? { vendor: String(data.vendor) } : {}),
    ...(data.referenceNumber ? { referenceNumber: String(data.referenceNumber) } : {}),
    incurredAt: String(data.incurredAt || toIsoString(data.createdAt)),
    createdByAdminId: String(data.createdByAdminId || ''),
    createdByAdminName: String(data.createdByAdminName || 'Admin'),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapShiftDoc(id: string, data: Record<string, unknown>): CashShift {
  return {
    id,
    registerName: String(data.registerName || 'Main Counter'),
    currency: (data.currency as CurrencyCode) || 'MMK',
    openedByAdminId: String(data.openedByAdminId || ''),
    openedByAdminName: String(data.openedByAdminName || 'Admin'),
    openedAt: String(data.openedAt || toIsoString(data.createdAt)),
    openingFloat: Number(data.openingFloat) || 0,
    status: data.status === 'closed' ? 'closed' : 'open',
    ...(data.closedByAdminId ? { closedByAdminId: String(data.closedByAdminId) } : {}),
    ...(data.closedByAdminName ? { closedByAdminName: String(data.closedByAdminName) } : {}),
    ...(data.closedAt ? { closedAt: String(data.closedAt) } : {}),
    ...(typeof data.expectedClosingCash === 'number'
      ? { expectedClosingCash: data.expectedClosingCash }
      : {}),
    ...(typeof data.actualClosingCash === 'number'
      ? { actualClosingCash: data.actualClosingCash }
      : {}),
    ...(typeof data.variance === 'number' ? { variance: data.variance } : {}),
    cashCollected: Number(data.cashCollected) || 0,
    transferCollected: Number(data.transferCollected) || 0,
    cardCollected: Number(data.cardCollected) || 0,
    walletCollected: Number(data.walletCollected) || 0,
    cashRefunds: Number(data.cashRefunds) || 0,
    pettyCashTotal: Number(data.pettyCashTotal) || 0,
    ...(data.notes ? { notes: String(data.notes) } : {}),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapAuditLogDoc(id: string, data: Record<string, unknown>): AuditLogEntry {
  return {
    id,
    action: (data.action as AuditActionType) || 'package_status_changed',
    entityType: (data.entityType as AuditLogEntry['entityType']) || 'booking',
    entityId: String(data.entityId || ''),
    entityLabel: String(data.entityLabel || ''),
    actorAdminId: String(data.actorAdminId || ''),
    actorAdminName: String(data.actorAdminName || 'Admin'),
    summary: String(data.summary || ''),
    ...(data.details ? { details: String(data.details) } : {}),
    createdAt: toIsoString(data.createdAt),
  };
}

export function subscribeAdminFinanceData(callbacks: {
  onInvoices: (invoices: Invoice[]) => void;
  onPayments: (payments: PaymentRecord[]) => void;
  onExpenses: (expenses: ExpenseRecord[]) => void;
  onShifts: (shifts: CashShift[]) => void;
  onAuditLogs: (auditLogs: AuditLogEntry[]) => void;
  onSynced?: (allHealthy: boolean) => void;
  onError?: (
    error: unknown,
    info?: { permissionDenied: boolean; deniedCollections: string[] },
  ) => void;
}): Unsubscribe {
  const unsubs: Unsubscribe[] = [];
  const deniedCollections = new Set<string>();
  let loggedRulesWarning = false;

  const handleSuccess = (collectionName: string) => {
    deniedCollections.delete(collectionName);
    callbacks.onSynced?.(deniedCollections.size === 0);
  };

  const handleListenerError = (collectionName: string, label: string, err: unknown) => {
    if (isPermissionDeniedError(err)) {
      deniedCollections.add(collectionName);
      if (!loggedRulesWarning) {
        loggedRulesWarning = true;
        console.warn(
          'POS & Finance Firestore collections require publishing the updated firestore.rules to your Firebase project.',
        );
      }
      callbacks.onError?.(err, {
        permissionDenied: true,
        deniedCollections: Array.from(deniedCollections),
      });
      return;
    }
    console.error(`${label} listener error:`, err);
    callbacks.onError?.(err, {
      permissionDenied: false,
      deniedCollections: Array.from(deniedCollections),
    });
  };

  unsubs.push(
    onSnapshot(
      query(collection(db, 'invoices'), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapInvoiceDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        callbacks.onInvoices(list);
        handleSuccess('invoices');
      },
      (err) => handleListenerError('invoices', 'Invoices', err),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'payments'), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapPaymentDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.paidAt).getTime() - new Date(a.paidAt).getTime());
        callbacks.onPayments(list);
        handleSuccess('payments');
      },
      (err) => handleListenerError('payments', 'Payments', err),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'expenses'), limit(500)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapExpenseDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.incurredAt).getTime() - new Date(a.incurredAt).getTime());
        callbacks.onExpenses(list);
        handleSuccess('expenses');
      },
      (err) => handleListenerError('expenses', 'Expenses', err),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'shifts'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapShiftDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
        callbacks.onShifts(list);
        handleSuccess('shifts');
      },
      (err) => handleListenerError('shifts', 'Shifts', err),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'auditLogs'), limit(300)),
      (snap) => {
        const list = snap.docs
          .map((d) => mapAuditLogDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        callbacks.onAuditLogs(list);
        handleSuccess('auditLogs');
      },
      (err) => handleListenerError('auditLogs', 'Audit logs', err),
    ),
  );

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

function buildAuditPayload(params: {
  id: string;
  action: AuditActionType;
  entityType: AuditLogEntry['entityType'];
  entityId: string;
  entityLabel: string;
  actorAdminId: string;
  actorAdminName: string;
  summary: string;
  details?: string;
}) {
  return stripUndefined({
    id: sanitizeId(params.id),
    action: params.action,
    entityType: params.entityType,
    entityId: sanitizeId(params.entityId),
    entityLabel: params.entityLabel.trim().slice(0, 160),
    actorAdminId: sanitizeId(params.actorAdminId),
    actorAdminName: params.actorAdminName.trim().slice(0, 120),
    summary: params.summary.trim().slice(0, 400),
    details: params.details?.trim() ? params.details.trim().slice(0, 1200) : undefined,
    createdAt: serverTimestamp(),
  });
}

function convertPaymentAmountForShift(
  amount: number,
  paymentCurrency: CurrencyCode,
  mmkFxRateSnapshot: number,
  shiftCurrency: CurrencyCode,
): number {
  if (paymentCurrency === shiftCurrency) return roundCurrencyAmount(amount, shiftCurrency);
  if (shiftCurrency === 'MMK') {
    return convertToMmk(amount, paymentCurrency, mmkFxRateSnapshot);
  }
  return 0;
}

function applyPaymentToShiftBuckets(
  shift: CashShift,
  params: {
    amount: number;
    method: PaymentMethod;
    splitParts?: PaymentSplitPart[];
    currency: CurrencyCode;
    mmkFxRateSnapshot: number;
    isRefund: boolean;
  },
) {
  let { cashCollected, transferCollected, cardCollected, walletCollected, cashRefunds } = shift;
  const parts: PaymentSplitPart[] =
    params.method === 'split' && params.splitParts && params.splitParts.length > 0
      ? params.splitParts
      : [
          {
            method: params.method === 'split' ? 'cash' : params.method,
            amount: params.amount,
          },
        ];

  for (const part of parts) {
    const shiftAmt = convertPaymentAmountForShift(
      part.amount,
      params.currency,
      params.mmkFxRateSnapshot,
      shift.currency,
    );
    if (shiftAmt <= 0) continue;
    if (params.isRefund) {
      if (part.method === 'cash') {
        cashRefunds = addMoney(cashRefunds, shiftAmt, shift.currency);
      } else if (part.method === 'bank_transfer') {
        transferCollected = Math.max(0, subtractMoney(transferCollected, shiftAmt, shift.currency));
      } else if (part.method === 'card') {
        cardCollected = Math.max(0, subtractMoney(cardCollected, shiftAmt, shift.currency));
      } else if (part.method === 'mobile_wallet') {
        walletCollected = Math.max(0, subtractMoney(walletCollected, shiftAmt, shift.currency));
      }
    } else {
      if (part.method === 'cash') {
        cashCollected = addMoney(cashCollected, shiftAmt, shift.currency);
      } else if (part.method === 'bank_transfer') {
        transferCollected = addMoney(transferCollected, shiftAmt, shift.currency);
      } else if (part.method === 'card') {
        cardCollected = addMoney(cardCollected, shiftAmt, shift.currency);
      } else if (part.method === 'mobile_wallet') {
        walletCollected = addMoney(walletCollected, shiftAmt, shift.currency);
      }
    }
  }

  return {
    cashCollected,
    transferCollected,
    cardCollected,
    walletCollected,
    cashRefunds,
  };
}

export interface CreateAdminProxyBookingParams {
  booking: PackageBooking;
  lineItems: InvoiceLineItem[];
  discountType: DiscountType;
  discountValue: number;
  taxRatePercent: number;
  dueDate?: string;
  invoiceNotes?: string;
  initialPayment?: {
    amount: number;
    method: PaymentMethod;
    splitParts?: PaymentSplitPart[];
    referenceNumber?: string;
    notes?: string;
  };
  activeShiftId?: string;
  actorNameOverride?: string;
}

export async function createAdminProxyBookingTransaction(
  params: CreateAdminProxyBookingParams,
): Promise<{
  booking: PackageBooking;
  invoice: Invoice;
  payment?: PaymentRecord;
}> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const bookingId = sanitizeId(params.booking.id || makeUniqueId('pkg'));
  const invoiceId = makeUniqueId('inv');
  const hasPayment = Boolean(params.initialPayment && params.initialPayment.amount > 0);
  const paymentId = hasPayment ? makeUniqueId('pay') : '';
  const nowIso = new Date().toISOString();

  const totals = computeInvoiceTotals({
    lineItems: params.lineItems,
    currency: params.booking.currency,
    discountType: params.discountType,
    discountValue: params.discountValue,
    taxRatePercent: params.taxRatePercent,
    paidAmount: hasPayment ? params.initialPayment!.amount : 0,
  });

  let finalBooking!: PackageBooking;
  let finalInvoice!: Invoice;
  let finalPayment: PaymentRecord | undefined;

  try {
    await runTransaction(db, async (tx) => {
      const invCounterRef = doc(db, 'counters', 'invoices');
      const recCounterRef = doc(db, 'counters', 'receipts');
      const shiftRef =
        hasPayment && params.activeShiftId
          ? doc(db, 'shifts', sanitizeId(params.activeShiftId))
          : null;

      // ALL reads before writes
      const invCounterSnap = await tx.get(invCounterRef);
      const recCounterSnap = hasPayment ? await tx.get(recCounterRef) : null;
      const shiftSnap = shiftRef ? await tx.get(shiftRef) : null;

      const prevInvSeq = invCounterSnap.exists() ? Number(invCounterSnap.data().seq) || 0 : 0;
      const nextInvSeq = prevInvSeq + 1;
      const invoiceNumber = formatSequentialDocNumber('INV', nextInvSeq);

      let receiptNumber = '';
      let nextRecSeq = 0;
      if (hasPayment) {
        const prevRecSeq = recCounterSnap?.exists() ? Number(recCounterSnap.data().seq) || 0 : 0;
        nextRecSeq = prevRecSeq + 1;
        receiptNumber = formatSequentialDocNumber('RCP', nextRecSeq);
      }

      const bookingIntakeStage: PosIntakeStage =
        totals.status === 'paid' && params.booking.status === 'received'
          ? 'paid'
          : params.booking.intakeStage ||
            derivePosIntakeStage(
              {
                status: params.booking.status,
                intakeStage: params.booking.intakeStage,
                pricingConfirmed: params.booking.pricingConfirmed,
                paymentStatus: totals.status,
                invoiceId,
              },
              { status: totals.status },
            );

      finalBooking = {
        ...params.booking,
        id: bookingId,
        createdByAdminId: actor.uid,
        bookingSource: params.booking.bookingSource || 'walk_in',
        totalAmount: totals.grandTotal,
        totalMmkSnapshot: convertToMmk(
          totals.grandTotal,
          params.booking.currency,
          params.booking.mmkFxRateSnapshot,
        ),
        invoiceId,
        paymentStatus: totals.status,
        intakeStage: bookingIntakeStage,
        updatedAt: nowIso,
      };

      finalInvoice = {
        id: invoiceId,
        invoiceNumber,
        bookingId,
        trackingCode: finalBooking.trackingCode,
        tripId: sanitizeId(finalBooking.tripId),
        userId: sanitizeId(finalBooking.userId),
        customerName: finalBooking.recipientName.trim().slice(0, 120),
        customerPhone: normalizePhoneForRule(finalBooking.recipientPhone),
        ...(finalBooking.customerEmail ? { customerEmail: finalBooking.customerEmail.trim().slice(0, 160) } : {}),
        bookingSource: finalBooking.bookingSource || 'walk_in',
        currency: finalBooking.currency,
        mmkFxRateSnapshot: finalBooking.mmkFxRateSnapshot,
        lineItems: params.lineItems.slice(0, 60),
        subtotal: totals.subtotal,
        discountType: params.discountType,
        discountValue: params.discountValue,
        discountAmount: totals.discountAmount,
        taxRatePercent: params.taxRatePercent,
        taxAmount: totals.taxAmount,
        grandTotal: totals.grandTotal,
        paidAmount: totals.paidAmount,
        balanceDue: totals.balanceDue,
        status: totals.status,
        ...(params.dueDate ? { dueDate: params.dueDate.slice(0, 40) } : {}),
        ...(params.invoiceNotes?.trim() ? { notes: params.invoiceNotes.trim().slice(0, 800) } : {}),
        createdByAdminId: actor.uid,
        createdByAdminName: actorName,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      // ALL writes
      tx.set(invCounterRef, {
        id: 'invoices',
        seq: nextInvSeq,
        updatedAt: serverTimestamp(),
      });

      if (hasPayment && params.initialPayment) {
        tx.set(recCounterRef, {
          id: 'receipts',
          seq: nextRecSeq,
          updatedAt: serverTimestamp(),
        });
      }

      const bookingPayload = stripUndefined({
        id: bookingId,
        trackingCode: finalBooking.trackingCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40),
        tripId: sanitizeId(finalBooking.tripId),
        facilityId: sanitizeId(finalBooking.facilityId),
        userId: sanitizeId(finalBooking.userId),
        recipientName: finalBooking.recipientName.trim().slice(0, 120),
        recipientPhone: normalizePhoneForRule(finalBooking.recipientPhone),
        deliveryNotes: finalBooking.deliveryNotes?.trim() ? finalBooking.deliveryNotes.trim().slice(0, 600) : undefined,
        currency: finalBooking.currency,
        mmkFxRateSnapshot: finalBooking.mmkFxRateSnapshot,
        items: finalBooking.items.slice(0, 50) as unknown as PackageItem[],
        subtotal: finalBooking.subtotal,
        subtotalAmount: finalBooking.subtotalAmount ?? finalBooking.subtotal,
        handlingFee: finalBooking.handlingFee,
        tierDiscountPercent: finalBooking.tierDiscountPercent ?? 0,
        tierDiscountAmount: finalBooking.tierDiscountAmount ?? 0,
        promoCodeUsed: finalBooking.promoCodeUsed,
        promoDiscountAmount: finalBooking.promoDiscountAmount ?? 0,
        finalTotalAmount: finalBooking.finalTotalAmount ?? finalBooking.totalAmount,
        totalAmount: finalBooking.totalAmount,
        totalMmkSnapshot: finalBooking.totalMmkSnapshot,
        pointsEarned: 0,
        pointsAwarded: false,
        pricingConfirmed: Boolean(finalBooking.pricingConfirmed),
        confirmedWeightKg: finalBooking.confirmedWeightKg,
        confirmedAt: finalBooking.confirmedAt?.slice(0, 40),
        confirmedBy: finalBooking.confirmedBy?.slice(0, 120),
        status: finalBooking.status,
        timeline: finalBooking.timeline.slice(0, 50),
        bookingSource: finalBooking.bookingSource,
        createdByAdminId: actor.uid,
        isWalkInCustomer: Boolean(finalBooking.isWalkInCustomer),
        customerEmail: finalBooking.customerEmail?.trim() ? finalBooking.customerEmail.trim().slice(0, 160) : undefined,
        customerAddress: finalBooking.customerAddress?.trim() ? finalBooking.customerAddress.trim().slice(0, 400) : undefined,
        declaredValue: typeof finalBooking.declaredValue === 'number' ? finalBooking.declaredValue : undefined,
        dimensionsCm: finalBooking.dimensionsCm as VolumetricDimensions | undefined,
        volumetricWeightKg: typeof finalBooking.volumetricWeightKg === 'number' ? finalBooking.volumetricWeightKg : undefined,
        addOns: finalBooking.addOns?.slice(0, 20) as BookingAddOn[] | undefined,
        adminNotes: finalBooking.adminNotes?.trim() ? finalBooking.adminNotes.trim().slice(0, 800) : undefined,
        invoiceId,
        paymentStatus: totals.status,
        intakeStage: bookingIntakeStage,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'bookings', bookingId), bookingPayload);

      const invoicePayload = stripUndefined({
        ...finalInvoice,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'invoices', invoiceId), invoicePayload);

      if (hasPayment && params.initialPayment) {
        const payAmount = roundCurrencyAmount(params.initialPayment.amount, finalBooking.currency);
        const payMmk = convertToMmk(payAmount, finalBooking.currency, finalBooking.mmkFxRateSnapshot);
        finalPayment = {
          id: paymentId,
          receiptNumber,
          invoiceId,
          invoiceNumber,
          bookingId,
          trackingCode: finalBooking.trackingCode,
          tripId: sanitizeId(finalBooking.tripId),
          userId: sanitizeId(finalBooking.userId),
          customerName: finalBooking.recipientName.trim().slice(0, 120),
          currency: finalBooking.currency,
          mmkFxRateSnapshot: finalBooking.mmkFxRateSnapshot,
          amount: payAmount,
          amountMmkSnapshot: payMmk,
          method: params.initialPayment.method,
          ...(params.initialPayment.splitParts ? { splitParts: params.initialPayment.splitParts } : {}),
          ...(params.initialPayment.referenceNumber?.trim()
            ? { referenceNumber: params.initialPayment.referenceNumber.trim().slice(0, 120) }
            : {}),
          ...(shiftSnap?.exists() && shiftSnap.data().status === 'open'
            ? { shiftId: sanitizeId(params.activeShiftId!) }
            : {}),
          isRefund: false,
          ...(params.initialPayment.notes?.trim()
            ? { notes: params.initialPayment.notes.trim().slice(0, 600) }
            : {}),
          receivedByAdminId: actor.uid,
          receivedByAdminName: actorName,
          paidAt: nowIso,
          createdAt: nowIso,
        };
        tx.set(
          doc(db, 'payments', paymentId),
          stripUndefined({
            ...finalPayment,
            createdAt: serverTimestamp(),
          }),
        );

        if (shiftSnap?.exists() && shiftSnap.data().status === 'open') {
          const shiftObj = mapShiftDoc(shiftSnap.id, shiftSnap.data() as Record<string, unknown>);
          const nextBuckets = applyPaymentToShiftBuckets(shiftObj, {
            amount: payAmount,
            method: params.initialPayment.method,
            splitParts: params.initialPayment.splitParts,
            currency: finalBooking.currency,
            mmkFxRateSnapshot: finalBooking.mmkFxRateSnapshot,
            isRefund: false,
          });
          tx.update(shiftRef!, {
            ...nextBuckets,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const bookingAuditId = makeUniqueId('aud');
      tx.set(
        doc(db, 'auditLogs', bookingAuditId),
        buildAuditPayload({
          id: bookingAuditId,
          action: 'proxy_booking_created',
          entityType: 'booking',
          entityId: bookingId,
          entityLabel: `${finalBooking.trackingCode} · ${finalBooking.recipientName}`,
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `Created proxy booking ${finalBooking.trackingCode} (${invoiceNumber}) for ${finalBooking.recipientName}${hasPayment ? ` with ${totals.paidAmount} ${finalBooking.currency} upfront payment` : ''}.`,
        }),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `bookings/${bookingId}`);
  }

  return { booking: finalBooking, invoice: finalInvoice, payment: finalPayment };
}

export async function savePosInvoiceTransaction(params: {
  booking: PackageBooking;
  existingInvoice?: Invoice | null;
  lineItems: InvoiceLineItem[];
  discountType: DiscountType;
  discountValue: number;
  taxRatePercent: number;
  dueDate?: string;
  notes?: string;
  confirmedWeightKg?: number;
  actorNameOverride?: string;
}): Promise<Invoice> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const bookingId = sanitizeId(params.booking.id);
  const isNew = !params.existingInvoice;
  const invoiceId = params.existingInvoice ? sanitizeId(params.existingInvoice.id) : makeUniqueId('inv');
  const nowIso = new Date().toISOString();

  const existingPaid = params.existingInvoice?.paidAmount ?? 0;
  const totals = computeInvoiceTotals({
    lineItems: params.lineItems,
    currency: params.booking.currency,
    discountType: params.discountType,
    discountValue: params.discountValue,
    taxRatePercent: params.taxRatePercent,
    paidAmount: existingPaid,
    isVoid: params.existingInvoice?.status === 'void',
    isRefunded: params.existingInvoice?.status === 'refunded',
  });

  let savedInvoice!: Invoice;

  try {
    await runTransaction(db, async (tx) => {
      const bookingRef = doc(db, 'bookings', bookingId);
      const invoiceRef = doc(db, 'invoices', invoiceId);
      const counterRef = doc(db, 'counters', 'invoices');

      const bookingSnap = await tx.get(bookingRef);
      const invoiceSnap = isNew ? null : await tx.get(invoiceRef);
      const counterSnap = isNew ? await tx.get(counterRef) : null;

      if (!bookingSnap.exists()) {
        throw new Error('Linked booking could not be found.');
      }

      let invoiceNumber = params.existingInvoice?.invoiceNumber || '';
      let nextSeq = 0;
      if (isNew) {
        const prevSeq = counterSnap?.exists() ? Number(counterSnap.data().seq) || 0 : 0;
        nextSeq = prevSeq + 1;
        invoiceNumber = formatSequentialDocNumber('INV', nextSeq);
      }

      const prevDiscountAmount = params.existingInvoice?.discountAmount ?? 0;
      const discountChanged = totals.discountAmount !== prevDiscountAmount;

      savedInvoice = {
        id: invoiceId,
        invoiceNumber,
        bookingId,
        trackingCode: params.booking.trackingCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40),
        tripId: sanitizeId(params.booking.tripId),
        userId: sanitizeId(params.booking.userId),
        customerName: params.booking.recipientName.trim().slice(0, 120) || 'Customer',
        customerPhone: normalizePhoneForRule(params.booking.recipientPhone),
        ...(params.booking.customerEmail?.trim()
          ? { customerEmail: params.booking.customerEmail.trim().slice(0, 160) }
          : {}),
        bookingSource: params.booking.bookingSource || 'app',
        currency: params.booking.currency,
        mmkFxRateSnapshot: params.booking.mmkFxRateSnapshot,
        lineItems: params.lineItems.slice(0, 60),
        subtotal: totals.subtotal,
        discountType: params.discountType,
        discountValue: params.discountValue,
        discountAmount: totals.discountAmount,
        taxRatePercent: params.taxRatePercent,
        taxAmount: totals.taxAmount,
        grandTotal: totals.grandTotal,
        paidAmount: totals.paidAmount,
        balanceDue: totals.balanceDue,
        status: totals.status,
        ...(params.dueDate ? { dueDate: params.dueDate.slice(0, 40) } : {}),
        ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, 800) } : {}),
        createdByAdminId: params.existingInvoice?.createdByAdminId || actor.uid,
        createdByAdminName: params.existingInvoice?.createdByAdminName || actorName,
        updatedByAdminId: actor.uid,
        createdAt: params.existingInvoice?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      if (isNew) {
        tx.set(counterRef, {
          id: 'invoices',
          seq: nextSeq,
          updatedAt: serverTimestamp(),
        });
        tx.set(
          invoiceRef,
          stripUndefined({
            ...savedInvoice,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        );
      } else {
        const preservedCreatedAt = invoiceSnap?.exists()
          ? invoiceSnap.data().createdAt
          : serverTimestamp();
        tx.set(
          invoiceRef,
          stripUndefined({
            ...savedInvoice,
            createdAt: preservedCreatedAt,
            updatedAt: serverTimestamp(),
          }),
        );
      }

      const nextStage: PosIntakeStage =
        totals.status === 'paid' && (params.booking.status === 'booked' || params.booking.status === 'received')
          ? 'paid'
          : params.booking.status === 'booked' || params.booking.status === 'received'
            ? 'weighed_invoiced'
            : params.booking.intakeStage || derivePosIntakeStage(params.booking, { status: totals.status });

      const nextBookingStatus =
        params.booking.status === 'booked'
          ? 'received'
          : params.booking.status;

      const updatedTimeline =
        params.booking.status === 'booked'
          ? [
              ...params.booking.timeline,
              {
                status: 'received' as const,
                timestamp: nowIso,
                location: 'POS Weigh-In Desk',
                note: `Weighed and invoiced (${invoiceNumber}): ${totals.grandTotal} ${params.booking.currency}.`,
              },
            ]
          : params.booking.timeline;

      tx.update(
        bookingRef,
        stripUndefined({
          totalAmount: totals.grandTotal,
          totalMmkSnapshot: convertToMmk(
            totals.grandTotal,
            params.booking.currency,
            params.booking.mmkFxRateSnapshot,
          ),
          pricingConfirmed: true,
          ...(params.confirmedWeightKg !== undefined &&
          Number.isFinite(params.confirmedWeightKg) &&
          params.confirmedWeightKg >= 0
            ? { confirmedWeightKg: params.confirmedWeightKg }
            : {}),
          confirmedAt: (params.booking.confirmedAt || nowIso).slice(0, 40),
          confirmedBy: (params.booking.confirmedBy || actorName).slice(0, 120),
          status: nextBookingStatus,
          intakeStage: nextStage,
          invoiceId,
          paymentStatus: totals.status,
          timeline: clampRecentTimeline(updatedTimeline, 50),
          updatedAt: serverTimestamp(),
        }),
      );

      const auditId = makeUniqueId('aud');
      tx.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: isNew
            ? 'invoice_created'
            : discountChanged && totals.discountAmount > 0
              ? 'invoice_discounted'
              : 'invoice_updated',
          entityType: 'invoice',
          entityId: invoiceId,
          entityLabel: `${invoiceNumber} · ${params.booking.trackingCode}`,
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `${isNew ? 'Issued' : 'Updated'} ${invoiceNumber} for ${params.booking.trackingCode}: Total ${totals.grandTotal} ${params.booking.currency}, Discount ${totals.discountAmount}.`,
        }),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `invoices/${invoiceId}`);
  }

  return savedInvoice;
}

export async function recordPosPaymentTransaction(params: {
  invoice: Invoice;
  booking: PackageBooking;
  amount: number;
  method: PaymentMethod;
  splitParts?: PaymentSplitPart[];
  referenceNumber?: string;
  shiftId?: string;
  isRefund?: boolean;
  notes?: string;
  actorNameOverride?: string;
}): Promise<{ invoice: Invoice; payment: PaymentRecord }> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const invoiceId = sanitizeId(params.invoice.id);
  const bookingId = sanitizeId(params.booking.id);
  const paymentId = makeUniqueId('pay');
  const isRefund = Boolean(params.isRefund);
  const nowIso = new Date().toISOString();
  const cleanAmount = roundCurrencyAmount(Math.abs(params.amount), params.invoice.currency);

  if (cleanAmount <= 0) {
    throw new Error('Payment amount must be greater than 0.');
  }

  let updatedInvoice!: Invoice;
  let createdPayment!: PaymentRecord;

  try {
    await runTransaction(db, async (tx) => {
      const invoiceRef = doc(db, 'invoices', invoiceId);
      const bookingRef = doc(db, 'bookings', bookingId);
      const counterRef = doc(db, 'counters', 'receipts');
      const shiftRef = params.shiftId ? doc(db, 'shifts', sanitizeId(params.shiftId)) : null;

      // ALL reads first
      const invSnap = await tx.get(invoiceRef);
      const bookingSnap = await tx.get(bookingRef);
      const counterSnap = await tx.get(counterRef);
      const shiftSnap = shiftRef ? await tx.get(shiftRef) : null;

      if (!invSnap.exists()) throw new Error('Invoice no longer exists.');

      const liveInv = mapInvoiceDoc(invSnap.id, invSnap.data() as Record<string, unknown>);
      if (liveInv.status === 'void') {
        throw new Error('Cannot record payments against a voided invoice.');
      }

      if (isRefund && cleanAmount > liveInv.paidAmount) {
        throw new Error('Refund cannot exceed total amount already paid.');
      }

      const prevSeq = counterSnap.exists() ? Number(counterSnap.data().seq) || 0 : 0;
      const nextSeq = prevSeq + 1;
      const receiptNumber = formatSequentialDocNumber(isRefund ? 'RFD' : 'RCP', nextSeq);

      const nextPaidAmount = isRefund
        ? Math.max(0, subtractMoney(liveInv.paidAmount, cleanAmount, liveInv.currency))
        : addMoney(liveInv.paidAmount, cleanAmount, liveInv.currency);

      const totals = computeInvoiceTotals({
        lineItems: liveInv.lineItems,
        currency: liveInv.currency,
        discountType: liveInv.discountType,
        discountValue: liveInv.discountValue,
        taxRatePercent: liveInv.taxRatePercent,
        paidAmount: nextPaidAmount,
        isRefunded: isRefund && nextPaidAmount === 0,
      });

      updatedInvoice = {
        ...liveInv,
        paidAmount: totals.paidAmount,
        balanceDue: totals.balanceDue,
        status: totals.status,
        updatedByAdminId: actor.uid,
        updatedAt: nowIso,
      };

      const payMmk = convertToMmk(cleanAmount, liveInv.currency, liveInv.mmkFxRateSnapshot);
      const shiftOpen = Boolean(shiftSnap?.exists() && shiftSnap.data().status === 'open');

      createdPayment = {
        id: paymentId,
        receiptNumber,
        invoiceId,
        invoiceNumber: liveInv.invoiceNumber,
        bookingId,
        trackingCode: liveInv.trackingCode,
        tripId: liveInv.tripId,
        userId: liveInv.userId,
        customerName: liveInv.customerName,
        currency: liveInv.currency,
        mmkFxRateSnapshot: liveInv.mmkFxRateSnapshot,
        amount: cleanAmount,
        amountMmkSnapshot: payMmk,
        method: params.method,
        ...(params.splitParts ? { splitParts: params.splitParts } : {}),
        ...(params.referenceNumber?.trim()
          ? { referenceNumber: params.referenceNumber.trim().slice(0, 120) }
          : {}),
        ...(shiftOpen && params.shiftId ? { shiftId: sanitizeId(params.shiftId) } : {}),
        isRefund,
        ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, 600) } : {}),
        receivedByAdminId: actor.uid,
        receivedByAdminName: actorName,
        paidAt: nowIso,
        createdAt: nowIso,
      };

      // ALL writes
      tx.set(counterRef, {
        id: 'receipts',
        seq: nextSeq,
        updatedAt: serverTimestamp(),
      });

      tx.set(
        doc(db, 'payments', paymentId),
        stripUndefined({
          ...createdPayment,
          createdAt: serverTimestamp(),
        }),
      );

      tx.update(invoiceRef, {
        paidAmount: totals.paidAmount,
        balanceDue: totals.balanceDue,
        status: totals.status,
        updatedByAdminId: actor.uid,
        updatedAt: serverTimestamp(),
      });

      if (bookingSnap.exists()) {
        const bookingData = bookingSnap.data() as Record<string, unknown>;
        const currentStage = bookingData.intakeStage as PosIntakeStage | undefined;
        const currentStatus = (bookingData.status as PackageBooking['status']) || 'booked';
        const nextStage: PosIntakeStage =
          totals.status === 'paid' && (currentStatus === 'booked' || currentStatus === 'received')
            ? 'paid'
            : currentStage ||
              derivePosIntakeStage(
                {
                  status: currentStatus,
                  intakeStage: currentStage,
                  pricingConfirmed: Boolean(bookingData.pricingConfirmed),
                  paymentStatus: totals.status,
                  invoiceId,
                },
                { status: totals.status },
              );
        tx.update(bookingRef, {
          paymentStatus: totals.status,
          intakeStage: nextStage,
          updatedAt: serverTimestamp(),
        });
      }

      if (shiftOpen && shiftSnap && shiftRef) {
        const shiftObj = mapShiftDoc(shiftSnap.id, shiftSnap.data() as Record<string, unknown>);
        const nextBuckets = applyPaymentToShiftBuckets(shiftObj, {
          amount: cleanAmount,
          method: params.method,
          splitParts: params.splitParts,
          currency: liveInv.currency,
          mmkFxRateSnapshot: liveInv.mmkFxRateSnapshot,
          isRefund,
        });
        tx.update(shiftRef, {
          ...nextBuckets,
          updatedAt: serverTimestamp(),
        });
      }

      const auditId = makeUniqueId('aud');
      tx.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: isRefund ? 'payment_refunded' : 'payment_recorded',
          entityType: 'payment',
          entityId: paymentId,
          entityLabel: `${receiptNumber} · ${liveInv.invoiceNumber}`,
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `${isRefund ? 'Refunded' : 'Recorded'} ${cleanAmount} ${liveInv.currency} (${params.method}) on ${liveInv.invoiceNumber} (${liveInv.trackingCode}). New status: ${totals.status.toUpperCase()}.`,
        }),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payments/${paymentId}`);
  }

  return { invoice: updatedInvoice, payment: createdPayment };
}

export async function voidPosInvoiceTransaction(params: {
  invoice: Invoice;
  reason?: string;
  actorNameOverride?: string;
}): Promise<void> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const invoiceId = sanitizeId(params.invoice.id);
  const bookingId = sanitizeId(params.invoice.bookingId);

  try {
    await runTransaction(db, async (tx) => {
      const invoiceRef = doc(db, 'invoices', invoiceId);
      const bookingRef = doc(db, 'bookings', bookingId);
      const invSnap = await tx.get(invoiceRef);
      const bookingSnap = await tx.get(bookingRef);
      if (!invSnap.exists()) throw new Error('Invoice not found.');
      const liveInv = mapInvoiceDoc(invSnap.id, invSnap.data() as Record<string, unknown>);
      if (liveInv.paidAmount > 0) {
        throw new Error('Issue a refund for paid funds before voiding this invoice.');
      }

      tx.update(invoiceRef, {
        status: 'void',
        balanceDue: 0,
        updatedByAdminId: actor.uid,
        ...(params.reason?.trim() ? { notes: params.reason.trim().slice(0, 800) } : {}),
        updatedAt: serverTimestamp(),
      });

      if (bookingSnap.exists()) {
        tx.update(bookingRef, {
          paymentStatus: 'void',
          updatedAt: serverTimestamp(),
        });
      }

      const auditId = makeUniqueId('aud');
      tx.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: 'invoice_voided',
          entityType: 'invoice',
          entityId: invoiceId,
          entityLabel: `${liveInv.invoiceNumber} · ${liveInv.trackingCode}`,
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `Voided invoice ${liveInv.invoiceNumber} (${liveInv.trackingCode}).${params.reason ? ` Reason: ${params.reason}` : ''}`,
        }),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `invoices/${invoiceId}`);
  }
}

export async function updateBookingPosStageTransaction(params: {
  booking: PackageBooking;
  stage: PosIntakeStage;
  location: string;
  note?: string;
  confirmedWeightKg?: number;
  actorNameOverride?: string;
}): Promise<{ awardedPoints: number }> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const bookingId = sanitizeId(params.booking.id);
  const nextStatus = mapPosStageToPackageStatus(params.stage);
  const nowIso = new Date().toISOString();

  const stageLabelMap: Record<PosIntakeStage, string> = {
    booked: 'Booked',
    received_warehouse: 'Received at Warehouse',
    weighed_invoiced: 'Weighed / Invoiced',
    paid: 'Paid',
    in_transit: 'In Transit',
    arrived: 'Arrived at Destination Hub',
    ready_for_pickup: 'Ready for Pickup',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  };

  let awardedPoints = 0;

  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'bookings', bookingId);
      const isDeliveredStage = params.stage === 'delivered';
      const isEligibleCustomer =
        isDeliveredStage &&
        Boolean(params.booking.userId) &&
        !params.booking.isWalkInCustomer &&
        !params.booking.userId.startsWith('walkin') &&
        !params.booking.userId.startsWith('walk-in');
      const userRef = isEligibleCustomer
        ? doc(db, 'users', sanitizeId(params.booking.userId))
        : null;
      const settingsRef = isDeliveredStage ? doc(db, 'settings', 'global') : null;

      // ALL reads first
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Booking not found.');
      const userSnap = userRef ? await tx.get(userRef) : null;
      const settingsSnap = settingsRef ? await tx.get(settingsRef) : null;

      const liveBookingData = snap.data() as Record<string, unknown>;
      const livePointsAwarded = liveBookingData.pointsAwarded === true;
      const liveConfig =
        settingsSnap?.exists() && settingsSnap.data()?.loyaltyConfig
          ? normalizeLoyaltyConfig(settingsSnap.data().loyaltyConfig as Partial<LoyaltyConfig>)
          : normalizeLoyaltyConfig();

      awardedPoints =
        isDeliveredStage && !livePointsAwarded && userSnap?.exists()
          ? calculateNextBookingPointsAward(
              {
                userId: params.booking.userId,
                pointsAwarded: livePointsAwarded,
                isWalkInCustomer: params.booking.isWalkInCustomer,
              },
              liveConfig,
            )
          : 0;

      const nextEvent = {
        status: nextStatus,
        timestamp: nowIso,
        location: params.location.trim() || 'Operations Counter',
        note: params.note?.trim() || `Stage updated to ${stageLabelMap[params.stage]}.`,
      };

      const timeline = clampRecentTimeline([...params.booking.timeline, nextEvent], 50);
      const pricingConfirmed =
        params.stage === 'booked' || params.stage === 'cancelled'
          ? params.booking.pricingConfirmed
          : true;

      const bookingUpdatePatch: Record<string, unknown> = {
        status: nextStatus,
        intakeStage: params.stage,
        pricingConfirmed,
        ...(params.confirmedWeightKg !== undefined &&
        Number.isFinite(params.confirmedWeightKg) &&
        params.confirmedWeightKg >= 0
          ? { confirmedWeightKg: params.confirmedWeightKg }
          : {}),
        confirmedAt: (params.booking.confirmedAt || (pricingConfirmed ? nowIso : undefined))?.slice(0, 40),
        confirmedBy: (params.booking.confirmedBy || (pricingConfirmed ? actorName : undefined))?.slice(0, 120),
        timeline,
        updatedAt: serverTimestamp(),
      };

      if (awardedPoints > 0 && userRef && userSnap?.exists()) {
        const currentPts = Math.max(0, Math.floor(Number(userSnap.data().points) || 0));
        bookingUpdatePatch.pointsAwarded = true;
        bookingUpdatePatch.pointsEarned = awardedPoints;

        tx.update(userRef, {
          points: currentPts + awardedPoints,
          updatedAt: serverTimestamp(),
        });

        const txId = makeUniqueId('ptx');
        tx.set(
          doc(db, 'pointTransactions', txId),
          stripUndefined({
            id: txId,
            userId: sanitizeId(params.booking.userId),
            bookingId,
            trackingCode: params.booking.trackingCode.trim().toUpperCase().slice(0, 40),
            points: awardedPoints,
            reason: `Shipment delivered (${params.booking.trackingCode}) · POS completed by ${actorName}`.slice(0, 300),
            type: 'earned',
            createdAt: serverTimestamp(),
          }),
        );
      }

      tx.update(ref, stripUndefined(bookingUpdatePatch));

      const auditId = makeUniqueId('aud');
      tx.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: 'package_status_changed',
          entityType: 'booking',
          entityId: bookingId,
          entityLabel: params.booking.trackingCode,
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `Moved ${params.booking.trackingCode} to ${stageLabelMap[params.stage]}${params.confirmedWeightKg ? ` (${params.confirmedWeightKg} kg)` : ''}${awardedPoints > 0 ? ` (+${awardedPoints} pts)` : ''}.`,
        }),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${bookingId}`);
  }
  return { awardedPoints };
}

export async function openCashShiftTransaction(params: {
  registerName: string;
  currency: CurrencyCode;
  openingFloat: number;
  notes?: string;
  actorNameOverride?: string;
}): Promise<CashShift> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const shiftId = makeUniqueId('shf');
  const nowIso = new Date().toISOString();
  const openingFloat = roundCurrencyAmount(Math.max(0, params.openingFloat), params.currency);

  const shift: CashShift = {
    id: shiftId,
    registerName: params.registerName.trim().slice(0, 80) || 'Main Counter',
    currency: params.currency,
    openedByAdminId: actor.uid,
    openedByAdminName: actorName,
    openedAt: nowIso,
    openingFloat,
    status: 'open',
    cashCollected: 0,
    transferCollected: 0,
    cardCollected: 0,
    walletCollected: 0,
    cashRefunds: 0,
    pettyCashTotal: 0,
    ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, 600) } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const batch = writeBatch(db);
  batch.set(
    doc(db, 'shifts', shiftId),
    stripUndefined({
      ...shift,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
  const auditId = makeUniqueId('aud');
  batch.set(
    doc(db, 'auditLogs', auditId),
    buildAuditPayload({
      id: auditId,
      action: 'shift_opened',
      entityType: 'shift',
      entityId: shiftId,
      entityLabel: shift.registerName,
      actorAdminId: actor.uid,
      actorAdminName: actorName,
      summary: `Opened register "${shift.registerName}" with opening float ${openingFloat} ${shift.currency}.`,
    }),
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shifts/${shiftId}`);
  }
  return shift;
}

export async function closeCashShiftTransaction(params: {
  shift: CashShift;
  actualClosingCash: number;
  notes?: string;
  actorNameOverride?: string;
}): Promise<CashShift> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const shiftId = sanitizeId(params.shift.id);
  const nowIso = new Date().toISOString();

  let closedShift!: CashShift;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'shifts', shiftId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Shift record not found.');
      const live = mapShiftDoc(snap.id, snap.data() as Record<string, unknown>);
      if (live.status === 'closed') throw new Error('This shift is already closed.');

      const expectedClosingCash = Math.max(
        0,
        subtractMoney(
          addMoney(live.openingFloat, live.cashCollected, live.currency),
          addMoney(live.cashRefunds, live.pettyCashTotal, live.currency),
          live.currency,
        ),
      );
      const cleanActual = roundCurrencyAmount(Math.max(0, params.actualClosingCash), live.currency);
      const variance = subtractMoney(cleanActual, expectedClosingCash, live.currency);

      closedShift = {
        ...live,
        status: 'closed',
        closedByAdminId: actor.uid,
        closedByAdminName: actorName,
        closedAt: nowIso,
        expectedClosingCash,
        actualClosingCash: cleanActual,
        variance,
        ...(params.notes?.trim() ? { notes: params.notes.trim().slice(0, 600) } : {}),
        updatedAt: nowIso,
      };

      tx.update(
        ref,
        stripUndefined({
          status: 'closed',
          closedByAdminId: actor.uid,
          closedByAdminName: actorName,
          closedAt: nowIso,
          expectedClosingCash,
          actualClosingCash: cleanActual,
          variance,
          notes: closedShift.notes,
          updatedAt: serverTimestamp(),
        }),
      );

      const auditId = makeUniqueId('aud');
      tx.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: 'shift_closed',
          entityType: 'shift',
          entityId: shiftId,
          entityLabel: live.registerName,
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `Closed "${live.registerName}". Expected cash ${expectedClosingCash} ${live.currency}, Counted ${cleanActual} ${live.currency}, Variance ${variance}.`,
        }),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `shifts/${shiftId}`);
  }
  return closedShift;
}

export async function saveExpenseTransaction(params: {
  id?: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  mmkFxRateSnapshot: number;
  tripId?: string;
  tripCode?: string;
  shiftId?: string;
  vendor?: string;
  referenceNumber?: string;
  incurredAt: string;
  actorNameOverride?: string;
}): Promise<ExpenseRecord> {
  const actor = requireActor();
  const actorName = (params.actorNameOverride || actor.name).trim().slice(0, 120);
  const expenseId = params.id ? sanitizeId(params.id) : makeUniqueId('exp');
  const isNew = !params.id;
  const nowIso = new Date().toISOString();
  const cleanAmount = roundCurrencyAmount(Math.max(0.01, params.amount), params.currency);
  const fx = params.currency === 'MMK' ? 1 : Math.max(0.01, params.mmkFxRateSnapshot || 1);
  const mmkSnapshot = convertToMmk(cleanAmount, params.currency, fx);

  let saved!: ExpenseRecord;

  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'expenses', expenseId);
      const shiftRef =
        isNew && params.shiftId ? doc(db, 'shifts', sanitizeId(params.shiftId)) : null;

      const existingSnap = isNew ? null : await tx.get(ref);
      const shiftSnap = shiftRef ? await tx.get(shiftRef) : null;

      saved = {
        id: expenseId,
        category: params.category,
        description: params.description.trim().slice(0, 300),
        amount: cleanAmount,
        currency: params.currency,
        mmkFxRateSnapshot: fx,
        amountMmkSnapshot: mmkSnapshot,
        ...(params.tripId ? { tripId: sanitizeId(params.tripId) } : {}),
        ...(params.tripCode ? { tripCode: params.tripCode.trim().slice(0, 40) } : {}),
        ...(params.shiftId && shiftSnap?.exists() && shiftSnap.data().status === 'open'
          ? { shiftId: sanitizeId(params.shiftId) }
          : {}),
        ...(params.vendor?.trim() ? { vendor: params.vendor.trim().slice(0, 120) } : {}),
        ...(params.referenceNumber?.trim()
          ? { referenceNumber: params.referenceNumber.trim().slice(0, 120) }
          : {}),
        incurredAt: params.incurredAt.slice(0, 40),
        createdByAdminId: existingSnap?.exists()
          ? String(existingSnap.data().createdByAdminId || actor.uid)
          : actor.uid,
        createdByAdminName: existingSnap?.exists()
          ? String(existingSnap.data().createdByAdminName || actorName)
          : actorName,
        createdAt: existingSnap?.exists() ? toIsoString(existingSnap.data().createdAt) : nowIso,
        updatedAt: nowIso,
      };

      tx.set(
        ref,
        stripUndefined({
          ...saved,
          createdAt: existingSnap?.exists() ? existingSnap.data().createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );

      if (isNew && shiftSnap?.exists() && shiftSnap.data().status === 'open' && shiftRef) {
        const shiftObj = mapShiftDoc(shiftSnap.id, shiftSnap.data() as Record<string, unknown>);
        const shiftAmt = convertPaymentAmountForShift(
          cleanAmount,
          params.currency,
          fx,
          shiftObj.currency,
        );
        if (shiftAmt > 0) {
          tx.update(shiftRef, {
            pettyCashTotal: addMoney(shiftObj.pettyCashTotal, shiftAmt, shiftObj.currency),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const auditId = makeUniqueId('aud');
      tx.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: 'expense_logged',
          entityType: 'expense',
          entityId: expenseId,
          entityLabel: saved.description.slice(0, 80),
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `${isNew ? 'Logged' : 'Updated'} expense (${saved.category}): ${cleanAmount} ${saved.currency} — ${saved.description}`,
        }),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `expenses/${expenseId}`);
  }

  return saved;
}

export async function deleteExpenseTransaction(
  expense: ExpenseRecord,
  actorNameOverride?: string,
): Promise<void> {
  const actor = requireActor();
  const actorName = (actorNameOverride || actor.name).trim().slice(0, 120);
  const expenseId = sanitizeId(expense.id);

  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
    const auditId = makeUniqueId('aud');
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'auditLogs', auditId),
      buildAuditPayload({
        id: auditId,
        action: 'expense_deleted',
        entityType: 'expense',
        entityId: expenseId,
        entityLabel: expense.description.slice(0, 80),
        actorAdminId: actor.uid,
        actorAdminName: actorName,
        summary: `Deleted expense (${expense.category}): ${expense.amount} ${expense.currency} — ${expense.description}`,
      }),
    );
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `expenses/${expenseId}`);
  }
}

export async function bulkImportOfflineBookingsBatch(
  bookings: PackageBooking[],
  actorNameOverride?: string,
): Promise<number> {
  if (bookings.length === 0) return 0;
  const actor = requireActor();
  const actorName = (actorNameOverride || actor.name).trim().slice(0, 120);

  const chunkSize = 200;
  for (let i = 0; i < bookings.length; i += chunkSize) {
    const slice = bookings.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const b of slice) {
      const id = sanitizeId(b.id || makeUniqueId('pkg'));
      batch.set(
        doc(db, 'bookings', id),
        stripUndefined({
          id,
          trackingCode: b.trackingCode.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40),
          tripId: sanitizeId(b.tripId),
          facilityId: sanitizeId(b.facilityId),
          userId: sanitizeId(b.userId),
          recipientName: b.recipientName.trim().slice(0, 120) || 'Customer',
          recipientPhone: normalizePhoneForRule(b.recipientPhone),
          deliveryNotes: b.deliveryNotes?.trim() ? b.deliveryNotes.trim().slice(0, 600) : undefined,
          currency: b.currency,
          mmkFxRateSnapshot: b.mmkFxRateSnapshot,
          items: b.items.slice(0, 50),
          subtotal: b.subtotal,
          handlingFee: b.handlingFee,
          totalAmount: b.totalAmount,
          totalMmkSnapshot: b.totalMmkSnapshot,
          pricingConfirmed: Boolean(b.pricingConfirmed),
          status: b.status,
          timeline: clampRecentTimeline(b.timeline, 50),
          bookingSource: b.bookingSource || 'walk_in',
          createdByAdminId: actor.uid,
          isWalkInCustomer: Boolean(b.isWalkInCustomer),
          customerEmail: b.customerEmail?.trim() ? b.customerEmail.trim().slice(0, 160) : undefined,
          customerAddress: b.customerAddress?.trim() ? b.customerAddress.trim().slice(0, 400) : undefined,
          adminNotes: b.adminNotes?.trim() ? b.adminNotes.trim().slice(0, 800) : undefined,
          intakeStage: b.intakeStage || 'booked',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
    if (i + chunkSize >= bookings.length) {
      const auditId = makeUniqueId('aud');
      batch.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: 'bulk_csv_imported',
          entityType: 'import',
          entityId: `import-${Date.now()}`,
          entityLabel: 'Offline Bookings CSV',
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `Bulk imported ${bookings.length} offline booking(s) via CSV.`,
        }),
      );
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'bookings');
    }
  }
  return bookings.length;
}

export async function bulkImportExpensesBatch(
  expenses: ExpenseRecord[],
  actorNameOverride?: string,
): Promise<number> {
  if (expenses.length === 0) return 0;
  const actor = requireActor();
  const actorName = (actorNameOverride || actor.name).trim().slice(0, 120);

  const chunkSize = 200;
  for (let i = 0; i < expenses.length; i += chunkSize) {
    const slice = expenses.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const exp of slice) {
      const id = sanitizeId(exp.id || makeUniqueId('exp'));
      batch.set(
        doc(db, 'expenses', id),
        stripUndefined({
          ...exp,
          id,
          createdByAdminId: actor.uid,
          createdByAdminName: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }
    if (i + chunkSize >= expenses.length) {
      const auditId = makeUniqueId('aud');
      batch.set(
        doc(db, 'auditLogs', auditId),
        buildAuditPayload({
          id: auditId,
          action: 'bulk_csv_imported',
          entityType: 'import',
          entityId: `import-${Date.now()}`,
          entityLabel: 'Expenses CSV',
          actorAdminId: actor.uid,
          actorAdminName: actorName,
          summary: `Bulk imported ${expenses.length} expense record(s) via CSV.`,
        }),
      );
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'expenses');
    }
  }
  return expenses.length;
}
