import { describe, expect, it } from 'vitest';
import {
  extractProcessSecrets,
  isMissingRequiredSecrets,
  isResumableState,
  mergeProcessSecrets,
  sanitizeProcessForStorage,
} from '../shared/process-state';
import { ActiveProcess } from '../shared/types';

function makeProcess(overrides: Partial<ActiveProcess> = {}): ActiveProcess {
  return {
    processId: 'proc_1',
    origin: 'https://example.com',
    tabId: 1,
    frameId: 0,
    providerId: 'mail-tm',
    state: 'awaiting_email',
    startedAt: 1_000,
    updatedAt: 2_000,
    accountData: {
      email: 'test@mail.tm',
      username: 'user_test',
      password: 'SecretPassword123!',
      origin: 'https://example.com',
      providerId: 'mail-tm',
    },
    mailbox: {
      id: 'mb_1',
      address: 'test@mail.tm',
      token: 'mailbox-token',
      password: 'mailbox-password',
      createdAt: 1_000,
      providerId: 'mail-tm',
    },
    verificationCode: '123456',
    verificationLink: 'https://example.com/verify?token=abc',
    ...overrides,
  };
}

describe('process state and secrets', () => {
  it('extracts every secret into an expiring blob', () => {
    const secrets = extractProcessSecrets(makeProcess(), 5_000, 60_000);

    expect(secrets).toEqual({
      processId: 'proc_1',
      expiresAt: 65_000,
      password: 'SecretPassword123!',
      mailboxToken: 'mailbox-token',
      mailboxPassword: 'mailbox-password',
      verificationCode: '123456',
      verificationLink: 'https://example.com/verify?token=abc',
    });
  });

  it('returns null when the process holds no secrets', () => {
    const process = makeProcess({
      accountData: undefined,
      mailbox: undefined,
      verificationCode: undefined,
      verificationLink: undefined,
    });
    expect(extractProcessSecrets(process)).toBeNull();
  });

  it('strips secrets from the process persisted to local storage', () => {
    const sanitized = sanitizeProcessForStorage(makeProcess());

    expect(sanitized.accountData?.password).toBe('');
    expect(sanitized.mailbox?.token).toBeUndefined();
    expect(sanitized.mailbox?.password).toBeUndefined();
    expect(sanitized.verificationCode).toBeUndefined();
    expect(sanitized.verificationLink).toBeUndefined();
    // Non-secret data stays available for the popup after a restart.
    expect(sanitized.accountData?.email).toBe('test@mail.tm');
    expect(sanitized.mailbox?.address).toBe('test@mail.tm');
  });

  it('merges session secrets back into a restored process', () => {
    const stored = sanitizeProcessForStorage(makeProcess());
    const restored = mergeProcessSecrets(stored, {
      processId: 'proc_1',
      expiresAt: Date.now() + 60_000,
      password: 'SecretPassword123!',
      mailboxToken: 'mailbox-token',
      verificationCode: '123456',
    });

    expect(restored.accountData?.password).toBe('SecretPassword123!');
    expect(restored.mailbox?.token).toBe('mailbox-token');
    expect(restored.verificationCode).toBe('123456');
  });

  it('reports missing secrets only for resumable states', () => {
    const withoutPassword = makeProcess({
      accountData: { ...makeProcess().accountData!, password: '' },
    });

    expect(isMissingRequiredSecrets(withoutPassword)).toBe(true);
    expect(isMissingRequiredSecrets({ ...withoutPassword, state: 'completed' })).toBe(false);
    expect(isResumableState('awaiting_site_confirmation')).toBe(true);
    expect(isResumableState('failed')).toBe(false);
  });
});
