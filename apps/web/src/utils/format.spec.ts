import { describe, expect, it } from 'vitest';
import { formatCurrency, formatDate, formatNumber, label, statusTone } from './format';

describe('format utilities', () => {
  it('formats currency and numbers with Indonesian locale', () => {
    expect(formatCurrency(12500)).toContain('12.500');
    expect(formatNumber(12500)).toBe('12.500');
  });

  it('handles missing and invalid dates', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('labels known states and gives unknown states readable labels', () => {
    expect(label('LOW_STOCK')).toBe('Stok Menipis');
    expect(label('CUSTOM_STATE')).toBe('Custom state');
    expect(statusTone('OUT_OF_STOCK')).toBe('danger');
  });
});
