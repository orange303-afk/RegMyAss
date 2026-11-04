/**
 * RegMyAss - Encrypted vault lifecycle helpers.
 *
 * The master password is kept in chrome.storage.session (memory only, cleared
 * when the browser closes) so the service worker can encrypt newly registered
 * credentials after the user unlocks the vault in Settings.
 */

import { STORAGE_KEYS } from '../shared/constants';
import { EncryptedData, VaultEncryption } from './encryption';

const SESSION_MASTER_KEY = 'vault_master_password';
const VERIFIER_PLAINTEXT = 'regmyass-vault-verifier-v1';

export async function setVaultMasterPassword(password: string): Promise<void> {
  await chrome.storage.session.set({ [SESSION_MASTER_KEY]: password });
}

export async function getVaultMasterPassword(): Promise<string | undefined> {
  try {
    const stored = await chrome.storage.session.get(SESSION_MASTER_KEY);
    return typeof stored[SESSION_MASTER_KEY] === 'string' ? stored[SESSION_MASTER_KEY] : undefined;
  } catch {
    return undefined;
  }
}

export async function clearVaultMasterPassword(): Promise<void> {
  try {
    await chrome.storage.session.remove(SESSION_MASTER_KEY);
  } catch {
    // Ignore when the session store is unavailable.
  }
}

export async function isVaultInitialized(): Promise<boolean> {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.VAULT_VERIFIER);
  return Boolean(stored[STORAGE_KEYS.VAULT_VERIFIER]);
}

/**
 * Creates the verifier blob used to check a master password later. The verifier
 * is encrypted with a key derived from the password and a per-vault salt.
 */
export async function initializeVault(password: string): Promise<void> {
  const verifier = await VaultEncryption.encrypt(VERIFIER_PLAINTEXT, password);
  await chrome.storage.local.set({
    [STORAGE_KEYS.VAULT_VERIFIER]: JSON.stringify(verifier),
  });
}

export async function verifyVaultPassword(password: string): Promise<boolean> {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.VAULT_VERIFIER);
  const raw = stored[STORAGE_KEYS.VAULT_VERIFIER];
  if (!raw) return false;

  try {
    const verifier = (typeof raw === 'string' ? JSON.parse(raw) : raw) as EncryptedData;
    const plain = await VaultEncryption.decrypt(verifier, password);
    return plain === VERIFIER_PLAINTEXT;
  } catch {
    return false;
  }
}
