import { WORLD_CURRENCIES, type PlatformCurrencyCode } from '@novara/shared';

export interface PlatformCurrencyInfo {
  code: PlatformCurrencyCode;
  name: string;
  symbol: string;
  decimals: number;
  fxPerUsd: string;
  isPopular: boolean;
}

export const PLATFORM_CURRENCY_LIST: readonly PlatformCurrencyInfo[] = WORLD_CURRENCIES.map((c) => ({
  code: c.code as PlatformCurrencyCode,
  name: c.name,
  symbol: c.symbol,
  decimals: c.minorUnits,
  fxPerUsd: c.fxPerUsd,
  isPopular: c.isPopular,
}));

export const POPULAR_CURRENCY_LIST: readonly PlatformCurrencyInfo[] =
  PLATFORM_CURRENCY_LIST.filter((c) => c.isPopular);

export const OTHER_CURRENCY_LIST: readonly PlatformCurrencyInfo[] =
  PLATFORM_CURRENCY_LIST.filter((c) => !c.isPopular);

export const CURRENCY_MAP: Record<string, PlatformCurrencyInfo> = Object.fromEntries(
  PLATFORM_CURRENCY_LIST.map((c) => [c.code, c]),
);

export const CURRENCY_SYMBOLS: Record<string, string> = Object.fromEntries(
  PLATFORM_CURRENCY_LIST.map((c) => [c.code, c.symbol]),
);

export const CURRENCY_DECIMALS: Record<string, number> = Object.fromEntries(
  PLATFORM_CURRENCY_LIST.map((c) => [c.code, c.decimals]),
);

export function getDefaultCurrencyForMarket(market: string): PlatformCurrencyCode {
  if (market === 'BR') return 'BRL';
  if (market === 'CM') return 'XAF';
  return 'USD';
}

export function getCurrencyLabel(code: string): string {
  const info = CURRENCY_MAP[code];
  return info ? `${info.code} — ${info.name} (${info.symbol})` : code;
}
