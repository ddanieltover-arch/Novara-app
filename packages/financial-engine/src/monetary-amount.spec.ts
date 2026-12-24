import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MonetaryAmount,
  CurrencyMismatchError,
  PrecisionExceededError,
  UnsupportedCurrencyError,
  SupportedCurrencies,
} from './index.ts';

describe('Novara Financial Engine — MonetaryAmount & Currency Precision', () => {
  it('prevents JavaScript floating-point arithmetic errors (0.1 + 0.2 === 0.3)', () => {
    const nativeSum = 0.1 + 0.2;
    assert.notEqual(nativeSum, 0.3);

    const m1 = MonetaryAmount.of('0.10', SupportedCurrencies.USD);
    const m2 = MonetaryAmount.of('0.20', SupportedCurrencies.USD);
    const result = m1.add(m2);

    assert.equal(result.toString(), '0.30');
    assert.equal(result.toDecimal().toNumber(), 0.3);
  });

  it('strictly enforces ISO 4217 minor unit precision (USD = 2 decimals, XAF = 0 decimals)', () => {
    const validUSD = MonetaryAmount.of('100.55', SupportedCurrencies.USD);
    assert.equal(validUSD.toString(), '100.55');

    assert.throws(() => {
      MonetaryAmount.of('100.559', SupportedCurrencies.USD);
    }, PrecisionExceededError);

    const validXAF = MonetaryAmount.of('50000', SupportedCurrencies.XAF);
    assert.equal(validXAF.toString(), '50000');

    assert.throws(() => {
      MonetaryAmount.of('50000.50', SupportedCurrencies.XAF);
    }, PrecisionExceededError);
  });

  it('detects and prohibits currency mismatch in arithmetic operations', () => {
    const usd = MonetaryAmount.of('100.00', SupportedCurrencies.USD);
    const brl = MonetaryAmount.of('100.00', SupportedCurrencies.BRL);

    assert.throws(() => {
      usd.add(brl);
    }, CurrencyMismatchError);

    assert.throws(() => {
      usd.subtract(brl);
    }, CurrencyMismatchError);
  });

  it('rejects unsupported currency codes', () => {
    assert.throws(() => {
      MonetaryAmount.of('50.00', 'XYZ');
    }, UnsupportedCurrencyError);
  });

  it('correctly executes safe addition, subtraction, and multiplication', () => {
    const a = MonetaryAmount.of('150.25', SupportedCurrencies.USD);
    const b = MonetaryAmount.of('49.75', SupportedCurrencies.USD);

    const sum = a.add(b);
    assert.equal(sum.toString(), '200.00');

    const diff = a.subtract(b);
    assert.equal(diff.toString(), '100.50');

    const fee = a.multiply('0.025');
    assert.equal(fee.toString(), '3.76');
  });

  it('splits amounts into N parts without loss of cents', () => {
    const tenDollars = MonetaryAmount.of('10.00', SupportedCurrencies.USD);
    const parts = tenDollars.split(3);

    assert.equal(parts.length, 3);
    assert.equal(parts[0]?.toString(), '3.34');
    assert.equal(parts[1]?.toString(), '3.33');
    assert.equal(parts[2]?.toString(), '3.33');

    const sumOfParts = parts[0]!.add(parts[1]!).add(parts[2]!);
    assert.equal(sumOfParts.toString(), '10.00');
  });

  it('formats amounts with currency symbols and JSON serialization', () => {
    const usd = MonetaryAmount.of('12500.50', SupportedCurrencies.USD);
    assert.equal(usd.toFormattedString(), '$ 12,500.50');

    const brl = MonetaryAmount.of('5400.00', SupportedCurrencies.BRL);
    assert.equal(brl.toFormattedString(), 'R$ 5,400.00');

    const xaf = MonetaryAmount.of('750000', SupportedCurrencies.XAF);
    assert.equal(xaf.toFormattedString(), 'FCFA 750,000');

    const json = usd.toJSON();
    assert.deepEqual(json, {
      amount: '12500.50',
      currency: 'USD',
      minorUnits: 2,
    });
  });
});
