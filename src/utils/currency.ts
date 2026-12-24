import type { AppSettings, CurrencyCode, RegionCode } from '../types/domain';

export const CURRENCY_META: Record<CurrencyCode, { symbol: string; decimals: number; label: string }> = {
  USD: { symbol: '$', decimals: 2, label: 'US Dollar' },
  EUR: { symbol: '€', decimals: 2, label: 'Euro' },
  JPY: { symbol: '¥', decimals: 0, label: 'Japanese Yen' },
  KRW: { symbol: '₩', decimals: 0, label: 'South Korean Won' },
  SGD: { symbol: 'S$', decimals: 2, label: 'Singapore Dollar' },
  CNY: { symbol: '¥', decimals: 2, label: 'Chinese Yuan' },
  THB: { symbol: '฿', decimals: 0, label: 'Thai Baht' },
  MMK: { symbol: 'Ks', decimals: 0, label: 'Myanmar Kyat' },
};

export const SUPPORTED_NATIVE_CURRENCIES: Exclude<CurrencyCode, 'MMK'>[] = [
  'USD',
  'EUR',
  'JPY',
  'KRW',
  'SGD',
  'CNY',
  'THB',
];

export const REGION_CURRENCY_MAP: Record<RegionCode, CurrencyCode> = {
  US: 'USD',
  EU: 'EUR',
  JP: 'JPY',
  KR: 'KRW',
  SG: 'SGD',
  CN: 'CNY',
  TH: 'THB',
  MM: 'MMK',
};

export const DEFAULT_FX_TO_MMK: Record<Exclude<CurrencyCode, 'MMK'>, number> = {
  USD: 4450,
  EUR: 4780,
  JPY: 29.5,
  KRW: 3.15,
  SGD: 3320,
  CNY: 615,
  THB: 130,
};

export function getCurrencyForRegion(region: RegionCode): CurrencyCode {
  return REGION_CURRENCY_MAP[region] || 'THB';
}

export function getDefaultFxForRegion(region: RegionCode): number {
  const cur = getCurrencyForRegion(region);
  return cur === 'MMK' ? 1 : DEFAULT_FX_TO_MMK[cur];
}

export function getEffectiveFxRate(
  currency: CurrencyCode,
  customFxToMmk: Record<Exclude<CurrencyCode, 'MMK'>, number>,
  fallbackFx?: number,
): number {
  if (currency === 'MMK') return 1;
  return customFxToMmk[currency] || fallbackFx || DEFAULT_FX_TO_MMK[currency];
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const meta = CURRENCY_META[currency];
  const rounded = meta.decimals === 0 ? Math.round(amount) : Number(amount.toFixed(meta.decimals));
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  }).format(rounded);
  if (currency === 'MMK') {
    return `${formatted} MMK`;
  }
  if (currency === 'CNY') {
    return `CN¥${formatted}`;
  }
  return `${meta.symbol}${formatted}`;
}

export function convertToMmk(
  amount: number,
  fromCurrency: CurrencyCode,
  fxRateToMmk: number,
): number {
  if (!Number.isFinite(amount)) return 0;
  if (fromCurrency === 'MMK') return Math.round(amount);
  if (!Number.isFinite(fxRateToMmk) || fxRateToMmk <= 0) {
    return 0;
  }
  return Math.round(amount * fxRateToMmk);
}

export function convertAmount(
  amount: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  fxMap: Record<Exclude<CurrencyCode, 'MMK'>, number>,
  overrideFromFx?: number,
): number {
  if (fromCurrency === toCurrency) {
    return amount;
  }
  const fromRate =
    fromCurrency === 'MMK'
      ? 1
      : overrideFromFx && overrideFromFx > 0
        ? overrideFromFx
        : fxMap[fromCurrency];
  const mmkValue = amount * fromRate;
  if (toCurrency === 'MMK') {
    return Math.round(mmkValue);
  }
  const toRate = fxMap[toCurrency];
  if (!toRate || toRate <= 0) {
    return amount;
  }
  return mmkValue / toRate;
}

export function formatPricePair(
  amount: number,
  nativeCurrency: CurrencyCode,
  nativeFxToMmk: number,
  settings: AppSettings,
): { primary: string; mmkEquivalent: string | null } {
  const effectiveFx = getEffectiveFxRate(nativeCurrency, settings.customFxToMmk, nativeFxToMmk);
  if (settings.displayCurrency !== 'NATIVE' && settings.displayCurrency !== nativeCurrency) {
    const converted = convertAmount(
      amount,
      nativeCurrency,
      settings.displayCurrency,
      settings.customFxToMmk,
      effectiveFx,
    );
    const showMmk = settings.showMmkEquivalent && settings.displayCurrency !== 'MMK';
    return {
      primary: formatMoney(converted, settings.displayCurrency),
      mmkEquivalent: showMmk ? `≈ ${formatMoney(convertToMmk(amount, nativeCurrency, effectiveFx), 'MMK')}` : null,
    };
  }
  return {
    primary: formatMoney(amount, nativeCurrency),
    mmkEquivalent:
      settings.showMmkEquivalent && nativeCurrency !== 'MMK'
        ? `≈ ${formatMoney(convertToMmk(amount, nativeCurrency, effectiveFx), 'MMK')}`
        : null,
  };
}
