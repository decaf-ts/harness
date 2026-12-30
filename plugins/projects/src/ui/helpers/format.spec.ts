/**
 * @module harness-projects/ui/helpers/format.spec
 * @description Tables of money and relative time formatting.
 */
import { describe, expect, it } from 'vitest';
import { ago, formatMoney } from './format';

describe('formatMoney', () => {
  it.each([
    [[], false, '', ''],
    [[{ amount: 42.8, currency: 'USD' }], false, '', '$42.80'],
    [
      [
        { amount: 6, currency: 'USD' },
        { amount: 10, currency: 'EUR' },
      ],
      false,
      '',
      '$6.00 + €10.00',
    ],
    [[{ amount: 5, currency: 'USD' }], true, 'price not known', '$5.00 · price not known'],
    [[{ amount: 0, currency: 'USD' }], true, 'price not known', '$0.00 · price not known'],
    [[], true, 'price not known', 'price not known'],
  ])('%j unknown=%s -> %s', (amounts, priceUnknown, unknownText, expected) => {
    expect(formatMoney(amounts, 'en', priceUnknown, unknownText)).toBe(expected);
  });
});

describe('ago', () => {
  const now = 1_700_000_000_000;
  it.each([
    [now - 30_000, '30 seconds ago'],
    [now - 120_000, '2 minutes ago'],
    [now - 7_200_000, '2 hours ago'],
    [now - 86_400_000, 'yesterday'],
    [now - 2 * 86_400_000, '2 days ago'],
    [now, 'now'],
  ])('%d ms -> %s', (at, expected) => {
    expect(ago(at, now, 'en')).toBe(expected);
  });

  it('follows the language', () => {
    expect(ago(now - 120_000, now, 'pt')).toBe('há 2 minutos');
  });
});
