import Decimal from 'decimal.js';
import {
  CurrencyMetadata,
  CURRENCY_REGISTRY,
  getCurrencyMetadata,
  isValidCurrency,
  SupportedCurrency,
} from './currency.ts';
import {
  CurrencyMismatchError,
  InvalidMonetaryValueError,
  PrecisionExceededError,
  UnsupportedCurrencyError,
} from './errors.ts';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -9,
  toExpPos: 28,
});

export type MonetaryInput = string | number | Decimal | MonetaryAmount;

export interface MonetaryJSON {
  amount: string;
  currency: SupportedCurrency;
  minorUnits: number;
}

export class MonetaryAmount {
  private readonly _value: Decimal;
  private readonly _currency: SupportedCurrency;
  private readonly _metadata: CurrencyMetadata;

  private constructor(value: Decimal, currency: SupportedCurrency, bypassPrecisionCheck = false) {
    this._currency = currency;
    this._metadata = getCurrencyMetadata(currency);

    if (!bypassPrecisionCheck) {
      const dp = value.decimalPlaces();
      if (dp > this._metadata.minorUnits) {
        throw new PrecisionExceededError(this._currency, this._metadata.minorUnits, dp);
      }
    }

    this._value = value.toDecimalPlaces(this._metadata.minorUnits, Decimal.ROUND_HALF_UP);
  }

  public static of(amount: MonetaryInput, currency: string): MonetaryAmount {
    const normalizedCurrency = currency.toUpperCase();
    if (!isValidCurrency(normalizedCurrency)) {
      throw new UnsupportedCurrencyError(currency);
    }

    let parsedDecimal: Decimal;
    try {
      if (amount instanceof MonetaryAmount) {
        if (amount.currency !== normalizedCurrency) {
          throw new CurrencyMismatchError(normalizedCurrency, amount.currency);
        }
        return new MonetaryAmount(amount.toDecimal(), normalizedCurrency);
      } else if (amount instanceof Decimal) {
        parsedDecimal = new Decimal(amount);
      } else if (typeof amount === 'number') {
        if (!Number.isFinite(amount)) {
          throw new InvalidMonetaryValueError(amount, 'Number must be finite');
        }
        parsedDecimal = new Decimal(amount.toString());
      } else if (typeof amount === 'string') {
        const cleaned = amount.trim().replace(/,/g, '');
        if (cleaned.length === 0 || isNaN(Number(cleaned))) {
          throw new InvalidMonetaryValueError(amount, 'String cannot be parsed as a valid decimal number');
        }
        parsedDecimal = new Decimal(cleaned);
      } else {
        throw new InvalidMonetaryValueError(amount, 'Unsupported input type');
      }
    } catch (err) {
      if (err instanceof InvalidMonetaryValueError || err instanceof CurrencyMismatchError) {
        throw err;
      }
      throw new InvalidMonetaryValueError(amount, (err as Error).message);
    }

    if (parsedDecimal.isNaN()) {
      throw new InvalidMonetaryValueError(amount, 'Resulting decimal is NaN');
    }

    return new MonetaryAmount(parsedDecimal, normalizedCurrency);
  }

  public static zero(currency: SupportedCurrency): MonetaryAmount {
    return new MonetaryAmount(new Decimal(0), currency);
  }

  public get currency(): SupportedCurrency {
    return this._currency;
  }

  public get metadata(): CurrencyMetadata {
    return this._metadata;
  }

  public toDecimal(): Decimal {
    return new Decimal(this._value);
  }

  public toString(): string {
    return this._value.toFixed(this._metadata.minorUnits);
  }

  public toFormattedString(includeSymbol = true): string {
    const formattedNumber = this._value.toFixed(this._metadata.minorUnits).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (!includeSymbol) {
      return `${formattedNumber} ${this._currency}`;
    }
    return `${this._metadata.symbol} ${formattedNumber}`;
  }

  public add(other: MonetaryAmount): MonetaryAmount {
    this.assertSameCurrency(other);
    return new MonetaryAmount(this._value.plus(other._value), this._currency);
  }

  public subtract(other: MonetaryAmount): MonetaryAmount {
    this.assertSameCurrency(other);
    return new MonetaryAmount(this._value.minus(other._value), this._currency);
  }

  public multiply(factor: number | string | Decimal, roundingMode: Decimal.Rounding = Decimal.ROUND_HALF_UP): MonetaryAmount {
    const decimalFactor = new Decimal(factor.toString());
    const multiplied = this._value.times(decimalFactor).toDecimalPlaces(this._metadata.minorUnits, roundingMode);
    return new MonetaryAmount(multiplied, this._currency, true);
  }

  public equals(other: MonetaryAmount): boolean {
    return this._currency === other._currency && this._value.equals(other._value);
  }

  public isGreaterThan(other: MonetaryAmount): boolean {
    this.assertSameCurrency(other);
    return this._value.greaterThan(other._value);
  }

  public isGreaterThanOrEqualTo(other: MonetaryAmount): boolean {
    this.assertSameCurrency(other);
    return this._value.greaterThanOrEqualTo(other._value);
  }

  public isLessThan(other: MonetaryAmount): boolean {
    this.assertSameCurrency(other);
    return this._value.lessThan(other._value);
  }

  public isLessThanOrEqualTo(other: MonetaryAmount): boolean {
    this.assertSameCurrency(other);
    return this._value.lessThanOrEqualTo(other._value);
  }

  public isZero(): boolean {
    return this._value.isZero();
  }

  public isPositive(): boolean {
    return this._value.isPositive() && !this._value.isZero();
  }

  public isNegative(): boolean {
    return this._value.isNegative() && !this._value.isZero();
  }

  public split(parts: number): MonetaryAmount[] {
    if (!Number.isInteger(parts) || parts <= 0) {
      throw new Error(`Split parts must be a positive integer, received: ${parts}`);
    }

    const minorUnitMultiplier = new Decimal(10).pow(this._metadata.minorUnits);
    const totalMinorUnits = this._value.times(minorUnitMultiplier).round();
    const baseMinorUnits = totalMinorUnits.dividedToIntegerBy(parts);
    const remainderMinorUnits = totalMinorUnits.modulo(parts).toNumber();

    const results: MonetaryAmount[] = [];
    for (let i = 0; i < parts; i++) {
      const extraMinor = i < remainderMinorUnits ? 1 : 0;
      const partMinor = baseMinorUnits.plus(extraMinor);
      const partValue = partMinor.dividedBy(minorUnitMultiplier);
      results.push(new MonetaryAmount(partValue, this._currency, true));
    }
    return results;
  }

  public toJSON(): MonetaryJSON {
    return {
      amount: this.toString(),
      currency: this._currency,
      minorUnits: this._metadata.minorUnits,
    };
  }

  private assertSameCurrency(other: MonetaryAmount): void {
    if (this._currency !== other._currency) {
      throw new CurrencyMismatchError(this._currency, other._currency);
    }
  }
}
