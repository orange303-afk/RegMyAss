/**
 * RegMyAss - Process state / secret separation.
 *
 * chrome.storage.local keeps the resumable workflow state, but generated
 * passwords, mailbox tokens and verification codes are secrets: they live in
 * chrome.storage.session only and expire with PROCESS_SECRET_TTL_MS. These
 * helpers are pure so they can be tested without the extension APIs.
 */

import { ActiveProcess, RegistrationState } from './types';

export const PROCESS_SECRET_TTL_MS = 30 * 60 * 1000;

export interface ProcessSecrets {
  processId: string;
  expiresAt: number;
  password?: string;
  mailboxToken?: string;
  mailboxPassword?: string;
  verificationCode?: string;
  verificationLink?: string;
}

/** States in which the workflow still needs the generated password. */
export const RESUMABLE_STATES: RegistrationState[] = [
  'detecting',
  'creating_email',
  'filling_form',
  'awaiting_consent',
  'submitting',
  'awaiting_captcha',
  'awaiting_email',
  'verifying',
  'awaiting_site_confirmation',
  'awaiting_vault_unlock',
  'logging_in',
];

export function isResumableState(state: RegistrationState): boolean {
  return RESUMABLE_STATES.includes(state);
}

/**
 * Collects every secret of an in-memory process into a single object that can
 * be written to session storage. Returns null when the process holds none.
 */
export function extractProcessSecrets(
  process: ActiveProcess,
  now: number = Date.now(),
  ttlMs: number = PROCESS_SECRET_TTL_MS
): ProcessSecrets | null {
  const password = process.accountData?.password || undefined;
  const mailboxToken = process.mailbox?.token || undefined;
  const mailboxPassword = process.mailbox?.password || undefined;
  const verificationCode = process.verificationCode || undefined;
  const verificationLink = process.verificationLink || undefined;

  if (!password && !mailboxToken && !mailboxPassword && !verificationCode && !verificationLink) {
    return null;
  }

  return {
    processId: process.processId,
    expiresAt: now + ttlMs,
    password,
    mailboxToken,
    mailboxPassword,
    verificationCode,
    verificationLink,
  };
}

/**
 * Removes secrets from a process before it is written to chrome.storage.local.
 * The returned object keeps everything needed to render and resume the UI.
 */
export function sanitizeProcessForStorage(process: ActiveProcess): ActiveProcess {
  const sanitized: ActiveProcess = { ...process };

  if (sanitized.accountData) {
    sanitized.accountData = { ...sanitized.accountData, password: '' };
  }
  if (sanitized.mailbox) {
    sanitized.mailbox = { ...sanitized.mailbox, token: undefined, password: undefined };
  }
  sanitized.verificationCode = undefined;
  sanitized.verificationLink = undefined;

  return sanitized;
}

/** Restores secrets into a process loaded from local storage. */
export function mergeProcessSecrets(
  process: ActiveProcess,
  secrets: ProcessSecrets | null
): ActiveProcess {
  const merged: ActiveProcess = { ...process };

  if (merged.accountData) {
    merged.accountData = {
      ...merged.accountData,
      password: secrets?.password || merged.accountData.password || '',
    };
  }
  if (merged.mailbox) {
    merged.mailbox = {
      ...merged.mailbox,
      token: secrets?.mailboxToken ?? merged.mailbox.token,
      password: secrets?.mailboxPassword ?? merged.mailbox.password,
    };
  }
  if (secrets?.verificationCode) merged.verificationCode = secrets.verificationCode;
  if (secrets?.verificationLink) merged.verificationLink = secrets.verificationLink;

  return merged;
}

/**
 * True when a resumable process can no longer continue because its generated
 * password is gone (browser restarted, session storage cleared).
 */
export function isMissingRequiredSecrets(process: ActiveProcess): boolean {
  if (!isResumableState(process.state)) return false;
  return !process.accountData?.password;
}
