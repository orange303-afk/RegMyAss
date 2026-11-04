import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearVaultMasterPassword,
  getVaultMasterPassword,
  initializeVault,
  isVaultInitialized,
  setVaultMasterPassword,
  verifyVaultPassword,
} from '../storage/vault';

const localStore: Record<string, unknown> = {};
const sessionStore: Record<string, unknown> = {};

beforeEach(() => {
  for (const key of Object.keys(localStore)) delete localStore[key];
  for (const key of Object.keys(sessionStore)) delete sessionStore[key];

  vi.mocked(chrome.storage.local.get).mockImplementation(
    (async (key: string) => (key in localStore ? { [key]: localStore[key] } : {})) as never
  );
  vi.mocked(chrome.storage.local.set).mockImplementation(
    (async (value: Record<string, unknown>) => {
      Object.assign(localStore, value);
    }) as never
  );
  vi.mocked(chrome.storage.session.get).mockImplementation(
    (async (key: string) => (key in sessionStore ? { [key]: sessionStore[key] } : {})) as never
  );
  vi.mocked(chrome.storage.session.set).mockImplementation(
    (async (value: Record<string, unknown>) => {
      Object.assign(sessionStore, value);
    }) as never
  );
  vi.mocked(chrome.storage.session.remove).mockImplementation(
    (async (key: string) => {
      delete sessionStore[key];
    }) as never
  );
});

describe('vault lifecycle', () => {
  it('initializes a verifier and validates the correct password', async () => {
    expect(await isVaultInitialized()).toBe(false);

    await initializeVault('MasterPassword123#');

    expect(await isVaultInitialized()).toBe(true);
    expect(await verifyVaultPassword('MasterPassword123#')).toBe(true);
    expect(await verifyVaultPassword('WrongPassword456')).toBe(false);
  });

  it('keeps the master password in session storage and clears it on lock', async () => {
    await setVaultMasterPassword('MasterPassword123#');
    expect(await getVaultMasterPassword()).toBe('MasterPassword123#');

    await clearVaultMasterPassword();
    expect(await getVaultMasterPassword()).toBeUndefined();
  });
});
