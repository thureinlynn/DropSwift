import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Building2,
  Calculator,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Lock,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Tag,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useI18n } from '../i18n/translations';
import {
  applyBookingDraftUpdates,
  buildAiAppContext,
  clearAiSessionMessages,
  detectToolStatusLabel,
  formatToolLabel,
  loadAiSessionMessages,
  saveAiSessionMessages,
  savePendingAiDraft,
  sendAiAssistantMessage,
  trimAiHistory,
  type AiActionCard,
  type AiAdminBulkArriveCard,
  type AiAdminBulkDispatchCard,
  type AiAdminExpenseCard,
  type AiAdminFxUpdateCard,
  type AiAdminPaymentCard,
  type AiAdminSectionTarget,
  type AiAdminShiftCard,
  type AiAdminStatusCard,
  type AiAdminTripCard,
  type AiBookingDraftCard,
  type AiChatMessage,
  type AiClientEffect,
  type AiEditBookingCard,
  type AiTabTarget,
  type AiUserRole,
} from '../lib/aiAssistant';
import type { CurrencyCode, Facility, PackageStatus, ShipmentTrip } from '../types/domain';
import { formatDateTime, formatShortDate, STATUS_LABELS } from '../utils/cargoLogic';
import { formatMoney, formatPricePair } from '../utils/currency';
import { AdminAiActionCards } from './ai/AdminAiActionCards';
import { CopyButton } from './CopyButton';
import { CountryFlag } from './CountryFlag';
import { DropSwiftBotMascot } from './DropSwiftBotMascot';

interface AiAssistantDrawerProps {
  variant?: 'customer' | 'admin';
  onNavigateTab?: (tab: AiTabTarget) => void;
  onAdminNavigateSection?: (section: AiAdminSectionTarget, bookingSearch?: string) => void;
  onOpenProxyBooking?: (tripId?: string) => void;
  onOpenAuth?: (reason: string, afterAuth?: { type: 'tab'; tab: AiTabTarget } | { type: 'draft'; draft: AiBookingDraftCard }) => void;
  onOpenBookingForm?: (trip: ShipmentTrip, facility: Facility, draft?: AiBookingDraftCard) => void;
  onViewPackage?: (trackingCode: string) => void;
  onBookingCreated?: (trackingCode: string) => void;
  onAdminToast?: (message: string) => void;
}

const STATUS_BADGE_CLASS: Record<PackageStatus, string> = {
  booked: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-700/40',
  received: 'bg-sky-50 text-[#0A7EA4] ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-700/40',
  in_transit: 'bg-orange-50 text-[#DC501F] ring-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:ring-orange-700/40',
  ready_for_pickup: 'bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:ring-teal-700/40',
  delivered: 'bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:ring-emerald-700/40',
  cancelled: 'bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:ring-rose-700/40',
};

function sanitizePhoneDigits(raw: string): string {
  return raw.replace(/[^\d+]/g, '');
}

function renderFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function createWelcomeMessage(isAdmin: boolean, lang: 'en' | 'my'): AiChatMessage {
  const content =
    lang === 'my'
      ? isAdmin
        ? 'မင်္ဂလာပါ Admin! ကျွန်ုပ်သည် **DropSwift Ops AI** ဖြစ်ပါတယ်။ နေ့စဉ်လုပ်ငန်းအကျဉ်းချုပ်၊ ငွေလဲနှုန်းပြင်ဆင်ခြင်း၊ ပါဆယ်အခြေအနေ/အလေးချိန်ပြောင်းခြင်း၊ ငွေပေးချေမှု/အသုံးစရိတ်မှတ်ခြင်း၊ Cash Shift ဖွင့်/ပိတ်၊ ခရီးစဉ် Dispatch/Arrive နှင့် Customer စာတိုများကို တိုက်ရိုက် ကူညီပေးနိုင်ပါတယ်။'
        : 'မင်္ဂလာပါ! ကျွန်ုပ်သည် **DropSwift AI** ဖြစ်ပါတယ်။ ခရီးစဉ်ကြည့်ခြင်း၊ ဂိုဒေါင်လိပ်စာ ကူးယူခြင်း၊ ပို့ဆောင်ခ တွက်ချက်ခြင်း၊ ဘွတ်ကင်တင်ခြင်းနှင့် ပါဆယ်ခြေရာခံခြင်းတို့ကို မြန်မာ/အင်္ဂလိပ်လို မေးမြန်းနိုင်ပါတယ်။'
      : isAdmin
        ? "Hi Admin! I'm **DropSwift Ops AI**. Ask me to run live briefings, search customers/invoices, update FX rates, mark packages received with weight, record POS payments, log expenses, manage cash shifts, create trips, dispatch/arrive cargo, or draft Viber pickup slips."
        : "Hi! I'm **DropSwift AI**, your cargo co-pilot. Ask me for upcoming trips, warehouse addresses, shipping estimates, booking drafts, or package tracking — in **English** or **Myanmar Unicode**!";
  return {
    id: 'welcome-ai',
    role: 'assistant',
    content,
    timestamp: new Date().toISOString(),
  };
}

export function AiAssistantDrawer({
  variant = 'customer',
  onNavigateTab,
  onAdminNavigateSection,
  onOpenProxyBooking,
  onOpenAuth,
  onOpenBookingForm,
  onViewPackage,
  onBookingCreated,
  onAdminToast,
}: AiAssistantDrawerProps) {
  const {
    currentUser,
    state,
    facilitiesById,
    promoCodes,
    loyaltyConfig,
    invoices,
    payments,
    expenses,
    shifts,
    activeShift,
    updateSettings,
    updateFxRate,
    updateAllFxRates,
    createBooking,
    updateBookingDetails,
    updatePackageStatus,
    updateBookingPosStage,
    bulkDispatchTrip,
    bulkArriveTrip,
    recordPosPayment,
    saveExpense,
    openCashShift,
    closeCashShift,
    saveTrip,
  } = useApp();
  const { t, language } = useI18n();

  const isAuthenticated = Boolean(currentUser);
  const isAdmin = currentUser?.role === 'admin';
  const userRole: AiUserRole = !isAuthenticated ? 'guest' : isAdmin ? 'admin' : 'user';

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('');
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiChatMessage[]>(() => {
    const saved = loadAiSessionMessages();
    return saved.length > 0 ? saved : [createWelcomeMessage(isAdmin, language)];
  });

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    saveAiSessionMessages(messages);
  }, [messages]);

  useEffect(() => {
    if (!isOpen) return;
    const id = window.setTimeout(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [isOpen, messages, isLoading]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && variant === 'admin' && isAdmin) {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, isAdmin, variant]);

  useEffect(() => {
    if (isOpen) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 140);
      return () => window.clearTimeout(id);
    }
  }, [isOpen]);

  const quickChips = useMemo(() => {
    if (language === 'my') {
      if (variant === 'admin' && isAdmin) {
        return [
          'ဒီနေ့ လုပ်ငန်းအကျဉ်းချုပ် ပြပါ',
          'ငွေမပေးရသေးတဲ့ ဘောင်ချာများ',
          'ငွေလဲနှုန်း ပြင်မယ်',
          'အသုံးစရိတ် မှတ်မယ်',
          activeShift ? 'Cash shift ပိတ်မယ်' : 'Cash shift ဖွင့်မယ်',
        ];
      }
      return [
        'ထွက်မည့် ခရီးစဉ်များ',
        'ကျွန်ုပ်၏ အမှတ်နှင့် ပရိုမိုများ',
        'Thailand 2kg ပို့ဆောင်ခ တွက်ပေးပါ',
        'ပါဆယ် ဘွတ်ကင်တင်မယ်',
        'ကျွန်ုပ်၏ ပါဆယ်ခြေရာခံမယ်',
      ];
    }
    if (variant === 'admin' && isAdmin) {
      const nextDispatch = state.trips.find(
        (tr) =>
          (tr.status === 'scheduled' || tr.status === 'boarding') &&
          state.bookings.some((b) => b.tripId === tr.id && b.status === 'received'),
      );
      const nextArrive = state.trips.find(
        (tr) =>
          tr.status === 'departed' &&
          state.bookings.some((b) => b.tripId === tr.id && b.status === 'in_transit'),
      );
      return [
        'Daily ops briefing',
        ...(nextDispatch ? [`Bulk dispatch ${nextDispatch.tripCode}`] : []),
        ...(nextArrive ? [`Mark trip ${nextArrive.tripCode} arrived`] : []),
        'Unpaid invoices',
        'New booking on behalf',
        activeShift ? 'Close cash shift' : 'Open cash shift',
      ].slice(0, 5);
    }
    return [
      'Upcoming trips',
      'My points & promos',
      'Estimate 2kg from Thailand',
      'Book a parcel',
      'Track my packages',
    ];
  }, [activeShift, isAdmin, language, state.bookings, state.trips, variant]);

  const updateCardInMessages = useCallback(
    (cardId: string, updater: (card: AiActionCard) => AiActionCard) => {
      setMessages((prev) =>
        prev.map((msg) => {
          if (!msg.actionCards?.some((c) => c.id === cardId)) return msg;
          return {
            ...msg,
            actionCards: msg.actionCards.map((c) => (c.id === cardId ? updater(c) : c)),
          };
        }),
      );
    },
    [],
  );

  const appendAssistantNote = useCallback((content: string, isError = false) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        content,
        timestamp: new Date().toISOString(),
        isError,
      },
    ]);
  }, []);

  const applyClientEffects = useCallback(
    (effects: AiClientEffect[]) => {
      for (const eff of effects) {
        if (eff.type === 'update_preferences') {
          updateSettings(eff.patch);
        } else if (eff.type === 'navigate_to_tab') {
          if (eff.tab === 'admin' && !isAdmin) continue;
          if ((eff.tab === 'package' || eff.tab === 'profile') && !isAuthenticated) {
            onOpenAuth?.(`Sign in to open ${eff.tab === 'package' ? 'My Packages' : 'Profile'}.`, {
              type: 'tab',
              tab: eff.tab,
            });
            continue;
          }
          onNavigateTab?.(eff.tab);
        } else if (eff.type === 'admin_navigate' && isAdmin) {
          onAdminNavigateSection?.(eff.section, eff.bookingSearch);
        } else if (eff.type === 'admin_open_proxy_booking' && isAdmin) {
          onOpenProxyBooking?.(eff.tripId);
        }
      }
    },
    [isAdmin, isAuthenticated, onAdminNavigateSection, onNavigateTab, onOpenAuth, onOpenProxyBooking, updateSettings],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isLoading) return;

      const userMsg: AiChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        timestamp: new Date().toISOString(),
      };

      setInput('');
      setMessages((prev) => [...prev, userMsg]);
      setIsLoading(true);
      setLoadingLabel(detectToolStatusLabel(text, language));

      try {
        const appContext = buildAiAppContext(
          state,
          currentUser,
          isAdmin
            ? { invoices, payments, expenses, shifts, users: state.users }
            : undefined,
          { promoCodes, loyaltyConfig },
        );
        const response = await sendAiAssistantMessage({
          message: text,
          history: trimAiHistory(messages),
          appContext,
          userRole,
          isAuthenticated,
        });

        applyClientEffects(response.clientEffects);

        const aiMsg: AiChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: response.reply,
          timestamp: new Date().toISOString(),
          actionCards: response.actionCards,
          toolNamesUsed: response.toolNamesUsed,
          source: response.source,
        };
        setMessages((prev) => [...prev, aiMsg]);
      } catch (err) {
        appendAssistantNote(
          err instanceof Error ? err.message : 'Unable to reach DropSwift AI right now.',
          true,
        );
      } finally {
        setIsLoading(false);
        setLoadingLabel('');
      }
    },
    [
      appendAssistantNote,
      applyClientEffects,
      currentUser,
      expenses,
      invoices,
      isAdmin,
      isAuthenticated,
      isLoading,
      language,
      loyaltyConfig,
      messages,
      payments,
      promoCodes,
      shifts,
      state,
      userRole,
    ],
  );

  const handleConfirmBookingDraft = async (card: AiBookingDraftCard) => {
    const trip = state.trips.find((tr) => tr.id === card.tripId);
    const facility = facilitiesById[card.facilityId];
    if (!trip || !facility) {
      appendAssistantNote('That trip is no longer available. Ask me for upcoming trips!', true);
      return;
    }

    if (!currentUser) {
      savePendingAiDraft(card);
      setIsOpen(false);
      onOpenAuth?.(t('authReasonBook', { tripCode: trip.tripCode }), {
        type: 'draft',
        draft: card,
      });
      return;
    }

    // If user profile lacks phone, open pre-filled booking form so validation stays airtight
    if (!currentUser.phone.trim()) {
      updateCardInMessages(card.id, (c) =>
        c.type === 'booking_draft' ? { ...c, status: 'opened_in_form' } : c,
      );
      setIsOpen(false);
      onOpenBookingForm?.(trip, facility, card);
      return;
    }

    setBusyCardId(card.id);
    try {
      const res = await createBooking({
        tripId: trip.id,
        recipientName: currentUser.name,
        recipientPhone: currentUser.phone,
        deliveryNotes: 'Created via DropSwift AI',
        promoCode: card.promoCodeUsed,
        items: card.items.map((item) => ({
          id: item.id,
          rateCardItemId: item.rateCardItemId,
          itemType: item.itemType,
          unit: item.unit,
          quantity: item.quantity,
          unitRate: item.unitRate,
          lineTotal: item.lineTotal,
          description: item.description,
        })),
      });
      if (!res.ok || !res.booking) {
        appendAssistantNote(res.error || 'Could not create booking. Try editing in the form.', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'booking_draft'
          ? { ...c, status: 'confirmed', createdTrackingCode: res.booking!.trackingCode }
          : c,
      );
      appendAssistantNote(
        `Booking confirmed! Your tracking code is **${res.booking.trackingCode}**. Final weight and due price will be confirmed once your parcel arrives at the hub.`,
      );
      onBookingCreated?.(res.booking.trackingCode);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleEditDraftInForm = (card: AiBookingDraftCard) => {
    const trip = state.trips.find((tr) => tr.id === card.tripId);
    const facility = facilitiesById[card.facilityId];
    if (!trip || !facility) return;
    if (!currentUser) {
      savePendingAiDraft(card);
      setIsOpen(false);
      onOpenAuth?.(t('authReasonBook', { tripCode: trip.tripCode }), {
        type: 'draft',
        draft: card,
      });
      return;
    }
    updateCardInMessages(card.id, (c) =>
      c.type === 'booking_draft' ? { ...c, status: 'opened_in_form' } : c,
    );
    setIsOpen(false);
    onOpenBookingForm?.(trip, facility, card);
  };

  const handleConfirmEditBooking = async (card: AiEditBookingCard) => {
    const booking = state.bookings.find((b) => b.id === card.bookingId);
    if (!booking) {
      appendAssistantNote('Booking not found anymore.', true);
      return;
    }
    const trip = state.trips.find((tr) => tr.id === booking.tripId);
    const patched = applyBookingDraftUpdates(booking, trip?.rateCard || [], card.updates);
    setBusyCardId(card.id);
    try {
      const res = await updateBookingDetails(booking.id, {
        recipientName: booking.recipientName,
        recipientPhone: booking.recipientPhone,
        deliveryNotes: patched.deliveryNotes,
        items: patched.items,
      });
      if (!res.ok) {
        appendAssistantNote(res.error || 'Could not update booking.', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'edit_booking_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      appendAssistantNote(`Updated booking **${booking.trackingCode}** successfully.`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminStatus = async (card: AiAdminStatusCard) => {
    if (!isAdmin) return;
    const booking = state.bookings.find((b) => b.id === card.bookingId);
    const fac = booking ? facilitiesById[booking.facilityId] : undefined;
    const location = fac?.city || 'Hub';
    const note = card.note || `Status updated to ${STATUS_LABELS[card.newStatus]} via DropSwift Ops AI`;
    setBusyCardId(card.id);
    try {
      const res = card.posStage
        ? await updateBookingPosStage(
            card.bookingId,
            card.posStage,
            location,
            note,
            card.confirmedWeightKg,
          )
        : await updatePackageStatus(
            card.bookingId,
            card.newStatus,
            location,
            note,
            card.confirmedWeightKg
              ? { confirmedWeightKg: card.confirmedWeightKg }
              : undefined,
          );
      if (!res.ok) {
        appendAssistantNote(res.error || 'Could not update package status.', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'admin_status_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      const msg = `Package **${card.trackingCode}** updated to **${STATUS_LABELS[card.newStatus]}**${
        card.confirmedWeightKg ? ` (${card.confirmedWeightKg} kg confirmed)` : ''
      }.`;
      appendAssistantNote(msg);
      onAdminToast?.(`Updated ${card.trackingCode} → ${STATUS_LABELS[card.newStatus]}`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminBulkDispatch = async (card: AiAdminBulkDispatchCard) => {
    if (!isAdmin) return;
    setBusyCardId(card.id);
    try {
      const res = await bulkDispatchTrip(card.tripId);
      if (!res) {
        appendAssistantNote('Trip cannot be dispatched (it may already be departed or arrived).', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'admin_bulk_dispatch_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      appendAssistantNote(
        `Dispatched **${res.tripCode}** — marked **Departed** and moved **${res.dispatchedCount}** received package${res.dispatchedCount === 1 ? '' : 's'} to In Transit.`,
      );
      onAdminToast?.(`Dispatched ${res.tripCode} (${res.dispatchedCount} pkgs)`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminBulkArrive = async (card: AiAdminBulkArriveCard) => {
    if (!isAdmin) return;
    setBusyCardId(card.id);
    try {
      const res = await bulkArriveTrip(card.tripId);
      if (!res) {
        appendAssistantNote('Trip cannot be marked arrived right now.', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'admin_bulk_arrive_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      appendAssistantNote(
        `Trip **${res.tripCode}** marked **Arrived** — **${res.arrivedCount}** package${res.arrivedCount === 1 ? '' : 's'} moved to **Ready for Pickup**.`,
      );
      onAdminToast?.(`Trip ${res.tripCode} arrived (${res.arrivedCount} ready)`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminFxUpdate = async (card: AiAdminFxUpdateCard) => {
    if (!isAdmin) return;
    setBusyCardId(card.id);
    try {
      if (card.updates.length === 1) {
        const u = card.updates[0];
        await updateFxRate(u.currency, u.newRate);
      } else {
        const merged: Record<Exclude<CurrencyCode, 'MMK'>, number> = {
          ...state.settings.customFxToMmk,
        };
        for (const u of card.updates) {
          merged[u.currency] = u.newRate;
        }
        const res = await updateAllFxRates(merged);
        if (!res.ok) {
          appendAssistantNote(res.error || 'Could not update exchange rates.', true);
          return;
        }
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'admin_fx_update_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      const summary = card.updates.map((u) => `${u.currency}=${u.newRate}`).join(', ');
      appendAssistantNote(`Exchange rates updated & synced across hubs: **${summary}**.`);
      onAdminToast?.(`Updated FX rates: ${summary}`);
    } catch (err) {
      appendAssistantNote(err instanceof Error ? err.message : 'FX rate update failed.', true);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminPayment = async (card: AiAdminPaymentCard) => {
    if (!isAdmin) return;
    setBusyCardId(card.id);
    try {
      const res = await recordPosPayment({
        invoiceId: card.invoiceId,
        amount: card.amount,
        method: card.method,
        referenceNumber: card.referenceNumber,
        isRefund: card.isRefund,
        shiftId: activeShift?.id,
        notes: card.notes || `Recorded via DropSwift Ops AI`,
      });
      if (!res.ok) {
        appendAssistantNote(res.error || 'Could not record payment.', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'admin_payment_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      appendAssistantNote(
        `${card.isRefund ? 'Refund' : 'Payment'} of **${formatMoney(card.amount, card.currency)}** recorded for **${card.invoiceNumber}** (${res.payment?.receiptNumber || 'receipt issued'}).`,
      );
      onAdminToast?.(`Payment recorded for ${card.invoiceNumber}`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminExpense = async (card: AiAdminExpenseCard) => {
    if (!isAdmin) return;
    setBusyCardId(card.id);
    try {
      const res = await saveExpense({
        category: card.category,
        description: card.description,
        amount: card.amount,
        currency: card.currency,
        tripId: card.tripId,
        shiftId: card.shiftId,
        vendor: card.vendor,
        referenceNumber: card.referenceNumber,
        incurredAt: new Date().toISOString(),
      });
      if (!res.ok) {
        appendAssistantNote(res.error || 'Could not log expense.', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'admin_expense_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      appendAssistantNote(
        `Expense logged: **${formatMoney(card.amount, card.currency)}** — ${card.description}${card.tripCode ? ` (${card.tripCode})` : ''}.`,
      );
      onAdminToast?.(`Logged expense: ${formatMoney(card.amount, card.currency)}`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminShift = async (card: AiAdminShiftCard) => {
    if (!isAdmin) return;
    setBusyCardId(card.id);
    try {
      if (card.action === 'open') {
        const res = await openCashShift({
          registerName: card.registerName,
          currency: card.currency,
          openingFloat: card.openingFloat ?? 0,
          notes: card.notes,
        });
        if (!res.ok) {
          appendAssistantNote(res.error || 'Could not open cash shift.', true);
          return;
        }
        updateCardInMessages(card.id, (c) =>
          c.type === 'admin_shift_confirm' ? { ...c, status: 'confirmed' } : c,
        );
        appendAssistantNote(
          `Cash shift opened for **${card.registerName}** with **${formatMoney(card.openingFloat ?? 0, card.currency)}** float.`,
        );
        onAdminToast?.(`Opened shift: ${card.registerName}`);
      } else {
        if (!card.shiftId) {
          appendAssistantNote('Shift ID missing.', true);
          return;
        }
        const res = await closeCashShift({
          shiftId: card.shiftId,
          actualClosingCash: card.actualClosingCash ?? 0,
          notes: card.notes,
        });
        if (!res.ok) {
          appendAssistantNote(res.error || 'Could not close cash shift.', true);
          return;
        }
        updateCardInMessages(card.id, (c) =>
          c.type === 'admin_shift_confirm' ? { ...c, status: 'confirmed' } : c,
        );
        appendAssistantNote(
          `Cash shift **${card.registerName}** closed. Actual counted: **${formatMoney(card.actualClosingCash ?? 0, card.currency)}**.`,
        );
        onAdminToast?.(`Closed shift: ${card.registerName}`);
      }
    } finally {
      setBusyCardId(null);
    }
  };

  const handleConfirmAdminTrip = async (card: AiAdminTripCard) => {
    if (!isAdmin) return;
    setBusyCardId(card.id);
    try {
      const tripPayload: ShipmentTrip = {
        id: card.mode === 'update' && card.tripId ? card.tripId : `trip-${Date.now()}`,
        tripCode: card.tripCode,
        facilityId: card.facilityId,
        originCity: card.originCity,
        destinationCity: card.destinationCity,
        departureDate: card.departureDate,
        cutoffDate: card.cutoffDate,
        estimatedDurationDays: card.estimatedDurationDays,
        status: card.tripStatus,
        rateCard: card.rateCard,
      };
      const res = await saveTrip(tripPayload);
      if (!res.ok) {
        appendAssistantNote(res.error || 'Could not save trip.', true);
        return;
      }
      updateCardInMessages(card.id, (c) =>
        c.type === 'admin_trip_confirm' ? { ...c, status: 'confirmed' } : c,
      );
      appendAssistantNote(
        `Trip **${card.tripCode}** ${card.mode === 'create' ? 'created' : 'updated'} successfully.`,
      );
      onAdminToast?.(`${card.mode === 'create' ? 'Created' : 'Updated'} trip ${card.tripCode}`);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleResetChat = () => {
    clearAiSessionMessages();
    setMessages([createWelcomeMessage(isAdmin, language)]);
  };

  const renderActionCard = (card: AiActionCard) => {
    if (card.type === 'trips') {
      return (
        <div key={card.id} className="mt-2.5 space-y-2">
          {card.trips.map((trip) => {
            const firstRate = trip.rateCardPreview[0];
            const pair = firstRate
              ? formatPricePair(firstRate.rate, trip.currency, trip.mmkFxRate, state.settings)
              : null;
            return (
              <div
                key={trip.tripId}
                className="rounded-xl border border-slate-200 bg-white p-3 dark:border-sky-300/15 dark:bg-[#0D2134]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D] dark:text-sky-200">
                      <CountryFlag region={trip.originRegion} className="h-3 w-4.5" />
                      <span className="truncate">
                        {trip.originCountry} → {trip.destinationCity}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-slate-500 tabular-nums dark:text-slate-400">
                      {trip.tripCode} · Dep {formatShortDate(trip.departureDate)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      trip.status === 'boarding'
                        ? 'bg-orange-50 text-[#DC501F] dark:bg-orange-950/60 dark:text-orange-300'
                        : 'bg-sky-50 text-[#0A7EA4] dark:bg-sky-950/60 dark:text-sky-300'
                    }`}
                  >
                    {trip.status === 'boarding' ? 'Closing Soon' : 'Open'}
                  </span>
                </div>

                <div className="mt-2 flex items-end justify-between gap-2 border-t border-slate-100 pt-2 dark:border-sky-300/10">
                  <div className="min-w-0 text-[11px] text-slate-600 dark:text-slate-300">
                    <p className="truncate font-mono tabular-nums">
                      Cutoff {formatShortDate(trip.cutoffDate)} · {trip.estimatedDurationDays}
                    </p>
                    {pair && firstRate && (
                      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-1 font-mono font-semibold text-[#1B365D] tabular-nums dark:text-slate-100">
                        <span className="whitespace-nowrap">
                          {pair.primary}/{firstRate.unit}
                        </span>
                        {pair.mmkEquivalent && (
                          <span className="whitespace-nowrap font-normal text-slate-500 dark:text-slate-400">
                            ({pair.mmkEquivalent})
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const liveTrip = state.trips.find((tr) => tr.id === trip.tripId);
                      const liveFac = facilitiesById[trip.facilityId];
                      if (!liveTrip || !liveFac) return;
                      if (!currentUser) {
                        setIsOpen(false);
                        onOpenAuth?.(t('authReasonBook', { tripCode: liveTrip.tripCode }));
                        return;
                      }
                      setIsOpen(false);
                      onOpenBookingForm?.(liveTrip, liveFac);
                    }}
                    className="pressable inline-flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#F26430] px-2.5 text-[11px] font-bold text-white hover:bg-[#DC501F]"
                  >
                    Book this trip
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    if (card.type === 'facility' || card.type === 'copy_address') {
      const f = card.facility;
      const viberDigits = sanitizePhoneDigits(f.viber || f.phone);
      const waDigits = sanitizePhoneDigits(f.whatsapp || f.phone).replace(/^\+/, '');
      const telDigits = sanitizePhoneDigits(f.phone);
      return (
        <div
          key={card.id}
          className="mt-2.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-sky-300/15 dark:bg-[#0D2134]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <CountryFlag region={f.region} className="h-4 w-6" />
              <div>
                <p className="text-xs font-bold text-[#1B365D] dark:text-white">{f.name}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {f.country} · Currency: {f.currency}
                </p>
              </div>
            </div>
            <Building2 className="h-4 w-4 shrink-0 text-[#0A7EA4]" aria-hidden="true" />
          </div>

          <div className="mt-2.5 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 dark:bg-[#112A42] dark:text-slate-200">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Online Shopping Checkout Address
            </p>
            <p className="mt-1 whitespace-pre-line font-medium leading-relaxed">{f.facilityAddress}</p>
            <div className="mt-2">
              <CopyButton text={f.facilityAddress} label="Copy Address" copiedLabel="Copied!" />
            </div>
          </div>

          {f.pickupAddress && (
            <div className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">
              <span className="font-bold text-slate-700 dark:text-slate-200">Local Pickup: </span>
              {f.pickupAddress}
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5 dark:border-sky-300/10">
            {telDigits && (
              <a
                href={`tel:${telDigits}`}
                className="pressable inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-bold text-[#1B365D] hover:bg-slate-100 dark:border-sky-300/15 dark:bg-[#112A42] dark:text-sky-200"
              >
                <Phone className="h-3 w-3" aria-hidden="true" />
                Call
              </a>
            )}
            {viberDigits && (
              <a
                href={`viber://chat?number=${encodeURIComponent(viberDigits)}`}
                className="pressable inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2.5 text-[11px] font-bold text-violet-800 hover:bg-violet-100 dark:border-violet-700/40 dark:bg-violet-950/50 dark:text-violet-200"
              >
                <MessageCircle className="h-3 w-3" aria-hidden="true" />
                Viber
              </a>
            )}
            {waDigits && (
              <a
                href={`https://wa.me/${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="pressable inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700/40 dark:bg-emerald-950/50 dark:text-emerald-200"
              >
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                WhatsApp
              </a>
            )}
          </div>
        </div>
      );
    }

    if (card.type === 'estimate') {
      const pair = formatPricePair(card.totalAmount, card.currency, card.mmkFxRate, state.settings);
      const hasDiscount = (card.tierDiscountAmount ?? 0) > 0 || (card.promoDiscountAmount ?? 0) > 0;
      return (
        <div
          key={card.id}
          className="mt-2.5 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-sky-300/15 dark:bg-[#0D2134]"
        >
          <div className="flex items-center justify-between bg-[#1B365D]/6 px-3 py-2 dark:bg-sky-950/40">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D] dark:text-sky-200">
              <Calculator className="h-3.5 w-3.5 text-[#0A7EA4]" aria-hidden="true" />
              Estimate · {card.tripCode}
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {card.originCity} → {card.destinationCity}
            </span>
          </div>
          <div className="divide-y divide-slate-100 px-3 text-xs dark:divide-sky-300/10">
            {card.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                    {item.itemType}
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                    {item.quantity} {item.unit} × {formatMoney(item.unitRate, card.currency)}
                  </p>
                </div>
                <span className="shrink-0 font-mono font-bold text-[#1B365D] tabular-nums dark:text-slate-100">
                  {formatMoney(item.lineTotal, card.currency)}
                </span>
              </div>
            ))}
          </div>
          {hasDiscount && (
            <div className="space-y-1 border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-[11px] dark:border-sky-300/10 dark:bg-[#10263B]">
              {card.subtotalAmount !== undefined && (
                <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatMoney(card.subtotalAmount, card.currency)}</span>
                </div>
              )}
              {(card.tierDiscountAmount ?? 0) > 0 && (
                <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                  <span>Tier Discount (-{card.tierDiscountPercent ?? 0}%)</span>
                  <span className="font-mono tabular-nums">-{formatMoney(card.tierDiscountAmount!, card.currency)}</span>
                </div>
              )}
              {(card.promoDiscountAmount ?? 0) > 0 && card.promoCodeUsed && (
                <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                  <span>Promo ({card.promoCodeUsed})</span>
                  <span className="font-mono tabular-nums">-{formatMoney(card.promoDiscountAmount!, card.currency)}</span>
                </div>
              )}
            </div>
          )}
          {card.promoFeedback && (
            <p className="border-t border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-700/40 dark:bg-amber-950/40 dark:text-amber-200">
              {card.promoFeedback}
            </p>
          )}
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-sky-300/15 dark:bg-[#112A42]">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Estimated Total
            </span>
            <div className="text-right font-mono tabular-nums">
              <p className="text-sm font-extrabold text-[#1B365D] dark:text-white">{pair.primary}</p>
              {pair.mmkEquivalent && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{pair.mmkEquivalent}</p>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (card.type === 'booking_draft') {
      const pair = formatPricePair(card.totalAmount, card.currency, card.mmkFxRate, state.settings);
      const hasDiscount = (card.tierDiscountAmount ?? 0) > 0 || (card.promoDiscountAmount ?? 0) > 0;
      const isBusy = busyCardId === card.id;
      const done = card.status !== 'pending';
      return (
        <div
          key={card.id}
          className="mt-2.5 overflow-hidden rounded-xl border-2 border-[#1B365D]/20 bg-white dark:border-sky-400/25 dark:bg-[#0D2134]"
        >
          <div className="flex items-center justify-between bg-[#1B365D] px-3 py-2 text-white">
            <span className="text-xs font-bold">Review &amp; Confirm Booking</span>
            <span className="font-mono text-[11px] text-sky-200">{card.tripCode}</span>
          </div>
          <div className="space-y-2 p-3 text-xs">
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              {card.originCity} → {card.destinationCity} · Dep {formatShortDate(card.departureDate)}
            </p>
            <div className="space-y-1 rounded-lg bg-slate-50 p-2 dark:bg-[#112A42]">
              {card.items.map((item) => (
                <div key={item.id} className="flex justify-between gap-2">
                  <span className="truncate text-slate-700 dark:text-slate-200">
                    {item.description ? `${item.description} (${item.itemType})` : item.itemType} ·{' '}
                    {item.quantity} {item.unit}
                  </span>
                  <span className="shrink-0 font-mono font-bold text-[#1B365D] tabular-nums dark:text-white">
                    {formatMoney(item.lineTotal, card.currency)}
                  </span>
                </div>
              ))}
            </div>
            {hasDiscount && (
              <div className="space-y-1 rounded-lg border border-emerald-200/70 bg-emerald-50/50 px-2.5 py-1.5 text-[11px] dark:border-emerald-700/35 dark:bg-emerald-950/25">
                {card.subtotalAmount !== undefined && (
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">{formatMoney(card.subtotalAmount, card.currency)}</span>
                  </div>
                )}
                {(card.tierDiscountAmount ?? 0) > 0 && (
                  <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                    <span>Tier Discount (-{card.tierDiscountPercent ?? 0}%)</span>
                    <span className="font-mono tabular-nums">-{formatMoney(card.tierDiscountAmount!, card.currency)}</span>
                  </div>
                )}
                {(card.promoDiscountAmount ?? 0) > 0 && card.promoCodeUsed && (
                  <div className="flex items-center justify-between font-semibold text-emerald-700 dark:text-emerald-300">
                    <span>Promo ({card.promoCodeUsed})</span>
                    <span className="font-mono tabular-nums">-{formatMoney(card.promoDiscountAmount!, card.currency)}</span>
                  </div>
                )}
              </div>
            )}
            {card.promoFeedback && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-700/40 dark:bg-amber-950/40 dark:text-amber-200">
                {card.promoFeedback}
              </p>
            )}
            <div className="flex items-center justify-between gap-3 pt-0.5">
              <span className="text-[11px] font-semibold leading-snug text-slate-500 dark:text-slate-400">
                Estimated Total
                <span className="block text-[10px] font-normal">(finalized at hub)</span>
              </span>
              <div className="shrink-0 text-right font-mono tabular-nums">
                <p className="whitespace-nowrap text-sm font-extrabold text-[#1B365D] dark:text-white">
                  {pair.primary}
                </p>
                {pair.mmkEquivalent && (
                  <p className="whitespace-nowrap text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {pair.mmkEquivalent}
                  </p>
                )}
              </div>
            </div>

            {card.status === 'confirmed' && (
              <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-2 font-bold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Confirmed · {card.createdTrackingCode}
              </p>
            )}
            {card.status === 'opened_in_form' && (
              <p className="rounded-lg bg-sky-50 px-2.5 py-2 font-semibold text-[#0A7EA4] dark:bg-sky-950/50 dark:text-sky-300">
                Opened pre-filled in Booking Form.
              </p>
            )}
            {card.status === 'cancelled' && (
              <p className="text-slate-500 dark:text-slate-400">Draft cancelled.</p>
            )}

            {!done && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleConfirmBookingDraft(card)}
                  className="pressable inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl bg-[#F26430] px-3 text-xs font-bold text-white hover:bg-[#DC501F] disabled:opacity-60"
                >
                  {isBusy ? 'Confirming...' : currentUser ? 'Confirm Booking' : 'Sign In & Confirm'}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleEditDraftInForm(card)}
                  className="pressable inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-[#1B365D] hover:bg-slate-50 dark:border-sky-300/20 dark:bg-[#0A1A2A] dark:text-sky-200"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit in Form
                </button>
              </div>
            )}
          </div>
        </div>
      );
    }

    if (card.type === 'loyalty_promo') {
      return (
        <div
          key={card.id}
          className="mt-2.5 overflow-hidden rounded-xl border border-[#1B365D]/20 bg-white dark:border-sky-300/20 dark:bg-[#0D2134]"
        >
          <div className="flex items-center justify-between bg-[#1B365D] px-3 py-2 text-white">
            <span className="flex items-center gap-1.5 text-xs font-bold">
              <Award className="h-3.5 w-3.5 text-[#FF8C3B]" aria-hidden="true" />
              Loyalty &amp; Promo Codes
            </span>
            <span className="font-mono text-[11px] font-bold text-sky-200 tabular-nums">
              {card.tier} · {card.discountPercent}% OFF
            </span>
          </div>

          <div className="space-y-2.5 p-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#112A42]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-base font-extrabold text-[#1B365D] tabular-nums dark:text-white">
                  {card.points.toLocaleString('en-US')} pts
                </span>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300">
                  +{card.pointsPerDelivery} pts / delivered parcel
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-[#F26430]"
                  style={{ width: `${Math.max(4, Math.min(100, card.progressPercent))}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                {card.nextTier
                  ? `${card.pointsToNextTier} more pts to reach ${card.nextTier} Tier`
                  : 'Maximum VIP tier unlocked'}
              </p>
            </div>

            {card.checkedPromo && (
              <div
                className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                  card.checkedPromo.valid
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-700/40 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-700/40 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                <p className="font-bold">
                  {card.checkedPromo.valid ? 'Valid Promo: ' : 'Promo Check: '}
                  <span className="font-mono">{card.checkedPromo.code}</span>
                </p>
                <p className="mt-0.5">
                  {card.checkedPromo.valid
                    ? `${card.checkedPromo.discountType === 'percentage' ? `${card.checkedPromo.value}% OFF` : `${card.checkedPromo.value?.toLocaleString('en-US')} MMK OFF`} · ${card.checkedPromo.facilityLabel || 'All hubs'}${card.checkedPromo.description ? ` — ${card.checkedPromo.description}` : ''}`
                    : card.checkedPromo.reason}
                </p>
              </div>
            )}

            {card.activePromos.length > 0 && (
              <div className="space-y-1.5">
                <p className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Tag className="h-3 w-3 text-[#0A7EA4]" aria-hidden="true" />
                  Active Promo Codes ({card.activePromos.length})
                </p>
                {card.activePromos.map((p) => (
                  <div
                    key={p.code}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-1.5 dark:border-sky-300/15 dark:bg-[#112A42]"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-extrabold text-[#1B365D] dark:text-sky-200">
                        {p.code}{' '}
                        <span className="font-sans text-[11px] font-bold text-[#F26430] dark:text-[#FF8C3B]">
                          {p.discountType === 'percentage'
                            ? `${p.value}% OFF`
                            : `${p.value.toLocaleString('en-US')} MMK OFF`}
                        </span>
                      </p>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {p.facilityLabel || 'All hubs'}
                        {p.minOrderMmk ? ` · Min ${p.minOrderMmk.toLocaleString('en-US')} MMK` : ''}
                      </p>
                    </div>
                    <CopyButton text={p.code} label="Copy" copiedLabel="Copied" />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (card.type === 'tracking') {
      if (card.packages.length === 0) return null;
      return (
        <div key={card.id} className="mt-2.5 space-y-2">
          {card.packages.map((pkg) => (
            <div
              key={pkg.bookingId}
              className="rounded-xl border border-slate-200 bg-white p-3 dark:border-sky-300/15 dark:bg-[#0D2134]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-extrabold text-[#1B365D] tabular-nums dark:text-white">
                    {pkg.trackingCode}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {pkg.itemSummary}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ring-1 ${STATUS_BADGE_CLASS[pkg.status]}`}
                >
                  {STATUS_LABELS[pkg.status]}
                </span>
              </div>
              {pkg.latestEvent && (
                <p className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-[#112A42] dark:text-slate-300">
                  <span className="font-semibold">{pkg.latestEvent.location}</span> ·{' '}
                  {formatDateTime(pkg.latestEvent.timestamp)} — {pkg.latestEvent.note}
                </p>
              )}
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onViewPackage?.(pkg.trackingCode);
                  }}
                  className="pressable inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#E9F5FA] px-2.5 text-[11px] font-bold text-[#1B365D] hover:bg-[#1B365D] hover:text-white dark:bg-sky-950/60 dark:text-sky-200"
                >
                  <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  View Details
                </button>
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (card.type === 'edit_booking_confirm') {
      const isBusy = busyCardId === card.id;
      return (
        <div
          key={card.id}
          className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3 text-xs dark:border-amber-600/40 dark:bg-amber-950/30"
        >
          <p className="font-bold text-amber-900 dark:text-amber-200">
            Confirm Edit · {card.trackingCode}
          </p>
          <p className="mt-1 text-amber-900/90 dark:text-amber-100/90">
            Action: <strong>{card.updates.action || 'add'}</strong>
            {card.updates.description ? ` — ${card.updates.description}` : ''}
            {card.updates.quantity ? ` (${card.updates.quantity})` : ''}
          </p>
          {card.status === 'pending' ? (
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleConfirmEditBooking(card)}
                className="pressable min-h-[34px] flex-1 rounded-lg bg-[#1B365D] px-3 font-bold text-white hover:bg-[#0B2239] disabled:opacity-60"
              >
                {isBusy ? 'Saving...' : 'Confirm Edit'}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  updateCardInMessages(card.id, (c) =>
                    c.type === 'edit_booking_confirm' ? { ...c, status: 'cancelled' } : c,
                  )
                }
                className="pressable min-h-[34px] rounded-lg border border-slate-300 bg-white px-3 font-bold text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
            </div>
          ) : (
            <p className="mt-2 font-bold text-emerald-700 dark:text-emerald-300">
              {card.status === 'confirmed' ? 'Changes applied.' : 'Cancelled.'}
            </p>
          )}
        </div>
      );
    }

    if (card.type === 'auth_required') {
      return (
        <div
          key={card.id}
          className="mt-2.5 rounded-xl border border-[#1B365D]/20 bg-[#E9F5FA]/70 p-3 text-xs dark:border-sky-400/20 dark:bg-sky-950/40"
        >
          <p className="flex items-center gap-1.5 font-bold text-[#1B365D] dark:text-sky-200">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {card.reason}
          </p>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
              onOpenAuth?.(
                card.reason,
                card.targetTab ? { type: 'tab', tab: card.targetTab } : undefined,
              );
            }}
            className="pressable mt-2 inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#1B365D] px-3 font-bold text-white hover:bg-[#0B2239]"
          >
            Sign In to Continue
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      );
    }

    if (card.type === 'preferences_updated') {
      return (
        <div
          key={card.id}
          className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800 dark:border-emerald-700/40 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Preferences updated live
          {card.patch.displayCurrency ? ` · ${card.patch.displayCurrency}` : ''}
          {typeof card.patch.showMmkEquivalent === 'boolean'
            ? ` · MMK ${card.patch.showMmkEquivalent ? 'ON' : 'OFF'}`
            : ''}
        </div>
      );
    }

    if (card.type === 'navigation') {
      return (
        <div
          key={card.id}
          className="mt-2 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] font-bold text-[#1B365D] dark:border-sky-700/40 dark:bg-sky-950/40 dark:text-sky-200"
        >
          <Navigation className="h-3.5 w-3.5 shrink-0 text-[#0A7EA4]" aria-hidden="true" />
          Opened {card.tab === 'package' ? 'My Packages' : card.tab.charAt(0).toUpperCase() + card.tab.slice(1)}
        </div>
      );
    }

    if (isAdmin && card.type.startsWith('admin_')) {
      return (
        <AdminAiActionCards
          key={card.id}
          card={card as never}
          busy={busyCardId === card.id}
          onCancel={(cardId) =>
            updateCardInMessages(cardId, (c) =>
              'status' in c && c.status === 'pending' ? { ...c, status: 'cancelled' } : c,
            )
          }
          onConfirmStatus={(c) => void handleConfirmAdminStatus(c)}
          onConfirmBulkDispatch={(c) => void handleConfirmAdminBulkDispatch(c)}
          onConfirmBulkArrive={(c) => void handleConfirmAdminBulkArrive(c)}
          onConfirmFxUpdate={(c) => void handleConfirmAdminFxUpdate(c)}
          onConfirmPayment={(c) => void handleConfirmAdminPayment(c)}
          onConfirmExpense={(c) => void handleConfirmAdminExpense(c)}
          onConfirmShift={(c) => void handleConfirmAdminShift(c)}
          onConfirmTrip={(c) => void handleConfirmAdminTrip(c)}
          onOpenProxyBooking={(tripId) => {
            setIsOpen(false);
            onOpenProxyBooking?.(tripId);
          }}
          onAdminNavigate={(section, bookingSearch) => {
            onAdminNavigateSection?.(section, bookingSearch);
          }}
          onQuickPrompt={(prompt) => void sendMessage(prompt)}
        />
      );
    }

    return null;
  };

  const launcherPositionClass =
    variant === 'admin'
      ? 'bottom-[calc(84px+env(safe-area-inset-bottom))] right-3 lg:bottom-6 lg:right-6'
      : 'bottom-[calc(82px+env(safe-area-inset-bottom))] right-3 md:bottom-6 md:right-6';

  const panelClass =
    variant === 'admin'
      ? 'animate-ai-drawer lg:animate-ai-panel fixed inset-x-2 bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] z-50 flex max-h-[84dvh] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-[#F4F8FB] shadow-2xl dark:border-sky-300/20 dark:bg-[#081928] lg:inset-y-0 lg:inset-x-auto lg:left-auto lg:right-0 lg:max-h-none lg:w-[450px] lg:rounded-none lg:rounded-l-2xl'
      : 'animate-ai-drawer fixed inset-x-2 bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] z-50 flex max-h-[82dvh] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-[#F4F8FB] shadow-2xl dark:border-sky-300/20 dark:bg-[#081928] md:inset-x-auto md:bottom-6 md:right-6 md:h-[640px] md:max-h-[calc(100dvh-3rem)] md:w-[410px] md:rounded-2xl';

  return (
    <>
      {/* Floating Animated DropSwift AI Bot Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open DropSwift AI Assistant"
          data-testid="ai-launcher-btn"
          className={`group fixed z-40 flex flex-col items-center justify-center rounded-full p-0.5 touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1B365D] ${launcherPositionClass}`}
        >
          {/* Soft breathing pulse ring behind floating mascot */}
          <span
            aria-hidden="true"
            className="animate-ai-ring pointer-events-none absolute inset-1.5 rounded-full bg-sky-400/28"
          />
          <DropSwiftBotMascot
            mood="idle"
            size={60}
            showSparkles
            showShadow
            className="transition-transform duration-200 group-hover:scale-110 group-active:scale-95"
          />
        </button>
      )}

      {/* Slide-up Drawer (Mobile) / Floating Panel or Admin Side Panel (Desktop) */}
      {isOpen && (
        <>
          <div
            className={`animate-backdrop-in fixed inset-0 z-40 bg-[#072942]/45 backdrop-blur-[1.5px] dark:bg-black/60 ${
              variant === 'admin' ? 'lg:bg-black/20' : 'md:hidden'
            }`}
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />

          <section
            role="dialog"
            aria-modal="true"
            aria-label="DropSwift AI Assistant"
            data-testid="ai-assistant-drawer"
            className={panelClass}
          >
            {/* Header (#1B365D primary color as requested) */}
            <header className="flex shrink-0 items-center justify-between gap-3 bg-[#1B365D] px-4 py-3 text-white">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="-my-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
                  <DropSwiftBotMascot mood={isLoading ? 'thinking' : 'mini'} size={44} />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate font-display text-sm font-extrabold tracking-tight text-white">
                    DropSwift <span className="text-[#FF8C3B]">AI</span>
                  </h2>
                  <p className="truncate text-[11px] text-sky-200">
                    {isLoading
                      ? loadingLabel || 'Working...'
                      : variant === 'admin' && isAdmin
                        ? 'Ops Copilot · Ctrl+K'
                        : 'English & Myanmar Cargo Co-Pilot'}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetChat}
                  aria-label="Reset conversation"
                  title="New chat"
                  className="pressable flex h-9 w-9 items-center justify-center rounded-xl text-sky-200 hover:bg-white/10 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close DropSwift AI"
                  className="pressable flex h-9 w-9 items-center justify-center rounded-xl text-sky-200 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* Chat Message List */}
            <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  {msg.role === 'assistant' && msg.toolNamesUsed && msg.toolNamesUsed.length > 0 && isAdmin && (
                    <div className="mb-1 flex flex-wrap gap-1 px-1">
                      {Array.from(new Set(msg.toolNamesUsed)).slice(0, 4).map((tn) => (
                        <span
                          key={tn}
                          className="rounded-md bg-[#E9F5FA] px-1.5 py-0.5 text-[10px] font-bold text-[#0A7EA4] dark:bg-sky-950/70 dark:text-sky-300"
                        >
                          {formatToolLabel(tn)}
                        </span>
                      ))}
                    </div>
                  )}
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                      msg.role === 'user'
                        ? 'rounded-br-sm bg-[#1B365D] text-white'
                        : msg.isError
                          ? 'rounded-bl-sm border border-red-200 bg-red-50 text-red-800 dark:border-red-700/40 dark:bg-red-950/50 dark:text-red-200'
                          : 'rounded-bl-sm border border-slate-200/80 bg-white text-slate-800 dark:border-sky-300/15 dark:bg-[#0D2134] dark:text-slate-100'
                    }`}
                  >
                    <p className="whitespace-pre-line">
                      {msg.role === 'user' ? msg.content : renderFormattedText(msg.content)}
                    </p>
                  </div>

                  {msg.actionCards && msg.actionCards.length > 0 && (
                    <div className="w-full max-w-[96%]">
                      {msg.actionCards.map((card) => renderActionCard(card))}
                    </div>
                  )}
                </div>
              ))}

              {/* Tool-running / typing indicator */}
              {isLoading && (
                <div
                  role="status"
                  className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-3 py-2.5 text-xs font-semibold text-[#1B365D] dark:border-sky-300/15 dark:bg-[#0D2134] dark:text-sky-200"
                >
                  <DropSwiftBotMascot mood="thinking" size={30} />
                  <span>{loadingLabel || 'Thinking...'}</span>
                </div>
              )}

              <div ref={scrollEndRef} />
            </div>

            {/* Quick-action chips + input bar */}
            <div className="shrink-0 border-t border-slate-200/80 bg-white px-3 pb-4 pt-2.5 dark:border-sky-300/12 dark:bg-[#0B1D2E] lg:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
                {quickChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={isLoading}
                    onClick={() => void sendMessage(chip)}
                    className="pressable shrink-0 rounded-full border border-[#1B365D]/15 bg-[#E9F5FA] px-3 py-1.5 text-[11px] font-bold text-[#1B365D] hover:bg-[#1B365D] hover:text-white disabled:opacity-50 dark:border-sky-300/20 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-[#0A7EA4]"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage(input);
                }}
                className="flex items-center gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    language === 'my'
                      ? 'ခရီးစဉ်၊ ဈေးနှုန်း သို့မဟုတ် ပါဆယ်အကြောင်း မေးပါ...'
                      : 'Ask in English or မြန်မာ...'
                  }
                  aria-label="Message DropSwift AI"
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1B365D] focus:bg-white focus:outline-none dark:border-sky-300/20 dark:bg-[#071521] dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-[#38BDF8]"
                />
                <button
                  type="submit"
                  disabled={isLoading || !input.trim()}
                  aria-label="Send message"
                  className="pressable flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#1B365D] text-white hover:bg-[#0B2239] disabled:opacity-45 dark:bg-[#F26430] dark:hover:bg-[#DC501F]"
                >
                  <Send className="h-4.5 w-4.5" aria-hidden="true" />
                </button>
              </form>
            </div>
          </section>
        </>
      )}
    </>
  );
}
