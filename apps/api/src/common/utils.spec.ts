import { endOfDay, generateDocumentNumber, parseOptionalDate, round, startOfDay, toNumber } from './utils';

describe('common utils', () => {
  it('converts numeric values and rounds decimal values', () => {
    expect(toNumber('12.5')).toBe(12.5);
    expect(toNumber(null)).toBe(0);
    expect(round(1.23456, 2)).toBe(1.23);
  });

  it('parses optional dates without accepting invalid input', () => {
    expect(parseOptionalDate(undefined)).toBeUndefined();
    expect(parseOptionalDate('bad-date')).toBeUndefined();
    expect(parseOptionalDate('2026-01-02')?.getFullYear()).toBe(2026);
  });

  it('creates day boundaries and unique document numbers', () => {
    const date = new Date('2026-05-06T13:22:01.000Z');
    expect(startOfDay(date).getHours()).toBe(0);
    expect(endOfDay(date).getHours()).toBe(23);
    expect(generateDocumentNumber('PO', date)).toMatch(/^PO-20260506-[A-F0-9]{6}$/);
    expect(generateDocumentNumber('PO', date)).not.toBe(generateDocumentNumber('PO', date));
  });
});
