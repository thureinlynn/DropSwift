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

export const REGION_CURRENCY_MAP: Record<RegionCode, Exclude<CurrencyCode, 'MMK'>> = {
  US: 'USD',
  EU: 'EUR',
  JP: 'JPY',
  KR: 'KRW',
  SG: 'SGD',
  CN: 'CNY',
  TH: 'THB',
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

export function getCurrencyForRegion(region: RegionCode): Exclude<CurrencyCode, 'MMK'> {
  return REGION_CURRENCY_MAP[region] || 'THB';
}

export function getDefaultFxForRegion(region: RegionCode): number {
  return DEFAULT_FX_TO_MMK[getCurrencyForRegion(region)];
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
  fromCurrency: Exclude<CurrencyCode, 'MMK'>,
  fxRateToMmk: number,
): number {
  if (!Number.isFinite(amount) || !Number.isFinite(fxRateToMmk) || fxRateToMmk <= 0) {
    return 0;
  }
  return Math.round(amount * fxRateToMmk);
}

export function convertAmount(
  amount: number,
  fromCurrency: Exclude<CurrencyCode, 'MMK'>,
  toCurrency: CurrencyCode,
  fxMap: Record<Exclude<CurrencyCode, 'MMK'>, number>,
  overrideFromFx?: number,
): number {
  if (fromCurrency === toCurrency) {
    return amount;
  }
  const fromRate = overrideFromFx && overrideFromFx > 0 ? overrideFromFx : fxMap[fromCurrency];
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
  nativeCurrency: Exclude<CurrencyCode, 'MMK'>,
  nativeFxToMmk: number,
  settings: AppSettings,
): { primary: string; mmkEquivalent: string | null } {
  const effectiveFx = settings.customFxToMmk[nativeCurrency] || nativeFxToMmk;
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
    mmkEquivalent: settings.showMmkEquivalent
      ? `≈ ${formatMoney(convertToMmk(amount, nativeCurrency, effectiveFx), 'MMK')}`
      : null,
  };
}
