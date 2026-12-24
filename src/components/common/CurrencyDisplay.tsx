/**
 * Novara Financial — Decimal-Safe Currency Display Component
 * Stage 2, Prompt 09
 */

import React from 'react';
import Decimal from 'decimal.js';
import { CURRENCY_SYMBOLS, CURRENCY_DECIMALS } from '../../lib/currencies.ts';

export interface CurrencyDisplayProps {
  amount: string | number;
  currency: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';
  showCode?: boolean;
  prefixSign?: '+' | '-' | '';
  dimDecimals?: boolean;
}

export const CurrencyDisplay: React.FC<CurrencyDisplayProps> = ({
  amount,
  currency,
  className = '',
  size = 'md',
  showCode = false,
  prefixSign = '',
  dimDecimals = false,
}) => {
  const symbol = CURRENCY_SYMBOLS[currency] || currency;
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;

  let formattedInt = '0';
  let formattedFraction = decimals > 0 ? ''.padStart(decimals, '0') : '';

  try {
    const dec = new Decimal(amount || '0');
    const fixedStr = dec.toFixed(decimals);
    const parts = fixedStr.split('.');

    // Format integer part with thousands separators
    formattedInt = parseInt(parts[0], 10).toLocaleString('en-US');
    if (isNaN(parseInt(parts[0], 10))) {
      formattedInt = parts[0];
    }
    if (parts.length > 1) {
      formattedFraction = parts[1];
    }
  } catch (err) {
    formattedInt = String(amount);
  }

  const sizeClasses = {
    sm: 'text-sm font-semibold',
    md: 'text-base font-semibold',
    lg: 'text-lg font-bold',
    xl: 'text-xl font-bold tracking-tight',
    '2xl': 'text-2xl font-extrabold tracking-tight',
    '3xl': 'text-3xl font-extrabold tracking-tight',
  }[size];

  return (
    <span className={`inline-flex items-baseline font-mono ${sizeClasses} ${className}`}>
      {prefixSign && <span className="mr-0.5">{prefixSign}</span>}
      <span className="font-sans font-medium text-[0.88em] mr-1 opacity-80">{symbol}</span>
      <span>{formattedInt}</span>
      {decimals > 0 && (
        <span className={dimDecimals ? 'opacity-60 text-[0.85em]' : 'text-[0.9em]'}>
          .{formattedFraction}
        </span>
      )}
      {showCode && <span className="ml-1.5 text-[0.75em] font-sans font-medium opacity-65">{currency}</span>}
    </span>
  );
};

