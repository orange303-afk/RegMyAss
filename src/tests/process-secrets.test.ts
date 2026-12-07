import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROCESS_SECRET_KEY_PREFIX,
  clearAllProcessSecrets,
  clearProcessSecrets,
  loadProcessSecrets,
  saveProcessSecrets,
} from '../storage/process-secrets';

const sessionStore: Record<string, unknown> = {};

beforeEach(() => {
  for (const key of Object.keys(sessionStore)) delete sessionStore[key];
  vi.mocked(chrome.storage.session.get).mockImplementation(
    (async (key: string | null) => {
      if (key === null) return { ...sessionStore };
      return key in sessionStore ? { [key]: sessionStore[key] } : {};
    }) as never
  );
  vi.mocked(chrome.storage.session.set).mockImplementation(
    (async (value: Record<string, unknown>) => {
      Object.assign(sessionStore, value);
    }) as never
  );
  vi.mocked(chrome.storage.session.remove).mockImplementation(
    (async (key: string | string[]) => {
      for (const item of Array.isArray(key) ? key : [key]) delete sessionStore[item];
    }) as never
  );
});

describe('workflow secrets in session storage', () => {
  it('saves, loads and clears a secret blob', async () => {
    const secrets = {
      processId: 'proc_1',
      expiresAt: Date.now() + 60_000,
      password: 'SecretPassword123!',
      mailboxToken: 'tok',
    };

    await saveProcessSecrets(secrets);
    expect(await loadProcessSecrets('proc_1')).toEqual(secrets);

    await clearProcessSecrets('proc_1');
    expect(await loadProcessSecrets('proc_1')).toBeNull();
  });

  it('treats an expired blob as absent and removes it', async () => {
    await saveProcessSecrets({
      processId: 'proc_expired',
      expiresAt: Date.now() - 1_000,
      password: 'SecretPassword123!',
    });

    expect(await loadProcessSecrets('proc_expired')).toBeNull();
    expect(sessionStore[`${PROCESS_SECRET_KEY_PREFIX}proc_expired`]).toBeUndefined();
  });

  it('clears only workflow secrets, leaving other session values intact', async () => {
    sessionStore.vault_master_password = 'master';
    await saveProcessSecrets({ processId: 'proc_a', expiresAt: Date.now() + 60_000, password: 'a' });
    await saveProcessSecrets({ processId: 'proc_b', expiresAt: Date.now() + 60_000, password: 'b' });

    await clearAllProcessSecrets();

    expect(sessionStore.vault_master_password).toBe('master');
    expect(sessionStore[`${PROCESS_SECRET_KEY_PREFIX}proc_a`]).toBeUndefined();
    expect(sessionStore[`${PROCESS_SECRET_KEY_PREFIX}proc_b`]).toBeUndefined();
  });
});
