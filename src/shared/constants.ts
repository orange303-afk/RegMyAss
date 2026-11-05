/**
 * RegMyAss - Constants & Default Settings
 */

import { UserSettings } from './types';

export const DONATE_URL = 'https://ko-fi.com/ilyaorange';

export const DEFAULT_SETTINGS: UserSettings = {
  locale: 'en',
  ownMail: { address: '' },
  autoSelectProvider: true,
  preferredProviderId: 'mail-tm',
  enabledProviders: ['mail-tm', 'mail-gw', 'dropmail', 'guerrilla', 'smails', 'maildrop'],
  passwordLength: 20,
  passwordRequireNumbers: true,
  passwordRequireSymbols: true,
  usernameTemplate: 'user_{random}',
  confirmBeforeSubmit: true,
  autoContinueAfterCaptcha: true,
  emailTimeoutSeconds: 180,
  reuseExistingAccount: true,
  storageMode: 'google_password_manager',
  autoLockMinutes: 15,
  isVaultConfigured: false,
  profile: {
    useCustomProfile: false,
    firstName: '',
    lastName: '',
    country: 'US',
    city: '',
    street: '',
    postalCode: '',
    phone: '',
  },
};

export const STORAGE_KEYS = {
  // Legacy `quickpass_*` values are kept so existing users do not lose settings
  // or in-flight state after the rebrand.
  SETTINGS: 'quickpass_settings',
  ACTIVE_PROCESS: 'quickpass_active_process',
  VAULT_SALT: 'quickpass_vault_salt',
  VAULT_VERIFIER: 'quickpass_vault_verifier',
  DIAGNOSTIC_LOGS: 'quickpass_logs',
} as const;

export const ALARMS = {
  EMAIL_POLL: 'quickpass_email_poll',
} as const;

export const EMAIL_POLL_INTERVAL_MS = 4000;
export const FORM_MUTATION_DEBOUNCE_MS = 250;

/**
 * Banking and payment domains where the extension must never run. Previously
 * enforced via `exclude_matches` in the manifest; now checked at runtime after
 * moving to the activeTab permission model.
 */
export const SENSITIVE_HOSTS = [
  'paypal.com',
  'stripe.com',
  'bankofamerica.com',
  'chase.com',
  'wellsfargo.com',
  'sberbank.ru',
  'tbank.ru',
  'vtb.ru',
] as const;

export function isSensitiveHost(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return SENSITIVE_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
  } catch {
    return false;
  }
}
