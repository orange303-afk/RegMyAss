import { describe, expect, it } from 'vitest';
import { getStateBadge, isProcessActive } from '../ui/shared/state';

const tr = (key: string) => `t:${key}`;

describe('popup state badge', () => {
  it('maps workflow states to labels and spin flags', () => {
    expect(getStateBadge('detecting', tr)).toEqual({
      label: 't:Анализ страницы...',
      color: 'text-amber-400',
      spin: true,
    });
    expect(getStateBadge('completed', tr)).toEqual({
      label: 't:Успешно завершено!',
      color: 'text-emerald-400',
      spin: false,
    });
  });

  it('returns null for idle and unknown states', () => {
    expect(getStateBadge('idle', tr)).toBeNull();
    expect(getStateBadge(undefined, tr)).toBeNull();
  });

  it('marks only in-flight states as active', () => {
    expect(isProcessActive('detecting')).toBe(true);
    expect(isProcessActive('awaiting_email')).toBe(true);
    expect(isProcessActive('completed')).toBe(false);
    expect(isProcessActive('failed')).toBe(false);
    expect(isProcessActive('cancelled')).toBe(false);
    expect(isProcessActive('idle')).toBe(false);
    expect(isProcessActive(undefined)).toBe(false);
  });
});
