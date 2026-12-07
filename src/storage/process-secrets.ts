/**
 * RegMyAss - Session-scoped workflow secrets.
 *
 * Secrets are kept in chrome.storage.session (memory only, survives service
 * worker restarts, cleared when the browser closes) and expire after
 * PROCESS_SECRET_TTL_MS. chrome.storage.local never receives them.
 */

import { PROCESS_SECRET_TTL_MS, ProcessSecrets } from '../shared/process-state';

const KEY_PREFIX = 'regmyass_process_secrets_';

function storageKey(processId: string): string {
  return `${KEY_PREFIX}${processId}`;
}

export async function saveProcessSecrets(secrets: ProcessSecrets): Promise<void> {
  try {
    await chrome.storage.session.set({ [storageKey(secrets.processId)]: secrets });
  } catch {
    // Session storage can be unavailable in tests or unusual browser modes.
  }
}

export async function loadProcessSecrets(
  processId: string,
  now: number = Date.now()
): Promise<ProcessSecrets | null> {
  try {
    const key = storageKey(processId);
    const stored = await chrome.storage.session.get(key);
    const secrets = stored?.[key] as ProcessSecrets | undefined;
    if (!secrets) return null;
    if (typeof secrets.expiresAt !== 'number' || secrets.expiresAt <= now) {
      await clearProcessSecrets(processId);
      return null;
    }
    return secrets;
  } catch {
    return null;
  }
}

export async function clearProcessSecrets(processId: string): Promise<void> {
  try {
    await chrome.storage.session.remove(storageKey(processId));
  } catch {
    // Ignore when session storage is unavailable.
  }
}

/** Removes every workflow secret blob, e.g. when a new process replaces an old one. */
export async function clearAllProcessSecrets(): Promise<void> {
  try {
    const all = (await chrome.storage.session.get(null)) || {};
    const keys = Object.keys(all).filter((key) => key.startsWith(KEY_PREFIX));
    if (keys.length > 0) await chrome.storage.session.remove(keys);
  } catch {
    // Ignore when session storage is unavailable.
  }
}

export { KEY_PREFIX as PROCESS_SECRET_KEY_PREFIX, PROCESS_SECRET_TTL_MS };
