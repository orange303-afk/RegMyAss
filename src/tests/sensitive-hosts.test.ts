import { describe, expect, it } from 'vitest';
import { SENSITIVE_HOSTS, isSensitiveHost } from '../shared/constants';

describe('sensitive host guard', () => {
  it('blocks known banking and payment hosts plus their subdomains', () => {
    for (const host of SENSITIVE_HOSTS) {
      expect(isSensitiveHost(`https://${host}`)).toBe(true);
      expect(isSensitiveHost(`https://login.${host}`)).toBe(true);
    }
  });

  it('allows ordinary sites and handles invalid origins', () => {
    expect(isSensitiveHost('https://example.com')).toBe(false);
    expect(isSensitiveHost('https://notpaypal.com')).toBe(false);
    expect(isSensitiveHost('not a url')).toBe(false);
  });
});
