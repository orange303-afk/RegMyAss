import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowManager } from '../background/workflow-manager';
import { ProviderManager } from '../email/provider-manager';
import { VerificationManager } from '../email/verification-manager';
import { AccountManager } from '../accounts/account-manager';
import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../shared/constants';
import { ActiveProcess, UserSettings } from '../shared/types';
import { PROCESS_SECRET_KEY_PREFIX } from '../storage/process-secrets';

function makeProcess(overrides: Partial<ActiveProcess> = {}): ActiveProcess {
  return {
    processId: 'proc_1',
    origin: 'https://example.com',
    tabId: 1,
    frameId: 0,
    documentId: 'doc-1',
    providerId: 'mail-tm',
    state: 'awaiting_email',
    startedAt: Date.now(),
    updatedAt: Date.now(),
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
      createdAt: Date.now(),
      providerId: 'mail-tm',
    },
    ...overrides,
  };
}

const vaultSettings: UserSettings = { ...DEFAULT_SETTINGS, storageMode: 'encrypted_local' };
const googleSettings: UserSettings = { ...DEFAULT_SETTINGS, storageMode: 'google_password_manager' };

describe('WorkflowManager hardening', () => {
  let workflowManager: WorkflowManager;
  let providerManager: { getProvider: ReturnType<typeof vi.fn>; createMailboxWithFailover: ReturnType<typeof vi.fn> };
  let verificationManager: { pollOnce: ReturnType<typeof vi.fn> };
  let accountManager: {
    saveAccount: ReturnType<typeof vi.fn>;
    getExistingAccount: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chrome.storage.local.get).mockImplementation((async () => ({})) as never);
    vi.mocked(chrome.storage.local.set).mockImplementation((async () => undefined) as never);
    vi.mocked(chrome.storage.local.remove).mockImplementation((async () => undefined) as never);
    vi.mocked(chrome.storage.session.get).mockImplementation((async () => ({})) as never);
    vi.mocked(chrome.storage.session.set).mockImplementation((async () => undefined) as never);
    vi.mocked(chrome.storage.session.remove).mockImplementation((async () => undefined) as never);

    providerManager = {
      getProvider: vi.fn().mockReturnValue({ id: 'mail-tm' }),
      createMailboxWithFailover: vi.fn(),
    };
    verificationManager = { pollOnce: vi.fn().mockResolvedValue(null) };
    accountManager = {
      saveAccount: vi.fn().mockResolvedValue({}),
      getExistingAccount: vi.fn().mockResolvedValue(null),
    };

    workflowManager = new WorkflowManager(
      providerManager as unknown as ProviderManager,
      verificationManager as unknown as VerificationManager,
      accountManager as unknown as AccountManager
    );
  });

  it('does not save an encrypted account while the vault is locked', async () => {
    (workflowManager as any).activeProcess = makeProcess({ state: 'verifying' });

    await workflowManager.finalizeRegistration(vaultSettings);

    expect(workflowManager.getActiveProcess()?.state).toBe('awaiting_vault_unlock');
    expect(accountManager.saveAccount).not.toHaveBeenCalled();
  });

  it('saves only after the vault is unlocked and the user retries', async () => {
    (workflowManager as any).activeProcess = makeProcess({ state: 'verifying' });
    await workflowManager.finalizeRegistration(vaultSettings);
    expect(workflowManager.getActiveProcess()?.state).toBe('awaiting_vault_unlock');

    vi.mocked(chrome.storage.session.get).mockImplementation(
      (async (key: string) =>
        key === 'vault_master_password' ? { vault_master_password: 'MasterPassword123#' } : {}) as never
    );

    const retried = await workflowManager.retrySaveAccount(vaultSettings);

    expect(retried).toBe(true);
    expect(workflowManager.getActiveProcess()?.state).toBe('completed');
    expect(accountManager.saveAccount).toHaveBeenCalledTimes(1);
    expect(accountManager.saveAccount.mock.calls[0][3]).toBe('MasterPassword123#');
  });

  it('records the user verdict on a registration the site did not confirm', async () => {
    (workflowManager as any).activeProcess = makeProcess({ state: 'awaiting_site_confirmation' });

    const rejected = await workflowManager.confirmRegistrationResult(googleSettings, false);
    expect(rejected).toBe(true);
    expect(workflowManager.getActiveProcess()?.state).toBe('failed');
    expect(workflowManager.getActiveProcess()?.lastErrorCode).toBe('VERIFICATION_REJECTED');
    expect(accountManager.saveAccount).not.toHaveBeenCalled();
  });

  it('saves the account when the user confirms the registration on the site', async () => {
    (workflowManager as any).activeProcess = makeProcess({ state: 'awaiting_site_confirmation' });

    await workflowManager.confirmRegistrationResult(googleSettings, true);

    expect(workflowManager.getActiveProcess()?.state).toBe('completed');
    expect(accountManager.saveAccount).toHaveBeenCalledTimes(1);
  });

  it('ignores actions addressed to a different process', async () => {
    const process = makeProcess({ processId: 'current' });
    (workflowManager as any).activeProcess = process;

    expect(workflowManager.isCurrentProcess('old')).toBe(false);
    expect(workflowManager.isCurrentProcess('current')).toBe(true);
    expect(await workflowManager.cancelProcess('old')).toBe(false);
    expect(workflowManager.getActiveProcess()?.processId).toBe('current');

    expect(await workflowManager.cancelProcess('current')).toBe(true);
    expect(workflowManager.getActiveProcess()).toBeNull();
  });

  it('never clicks submit a second time for an already submitted form', async () => {
    (workflowManager as any).activeProcess = makeProcess({
      state: 'awaiting_consent',
      formSubmitted: true,
      emailBeforeSubmit: false,
      accountData: undefined,
      mailbox: undefined,
      detectedForm: { isInsideModal: false, fields: [], submitButtonSelector: '#submit', captchaPresent: false },
    });

    await workflowManager.continueSubmission(googleSettings);

    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it('remembers which side of the submit a CAPTCHA pause belongs to', async () => {
    (workflowManager as any).activeProcess = makeProcess({ state: 'submitting' });

    await workflowManager.handleCaptchaWait('after_submit');

    expect(workflowManager.getActiveProcess()?.state).toBe('awaiting_captcha');
    expect(workflowManager.getActiveProcess()?.captchaPhase).toBe('after_submit');
  });

  it('ignores a CAPTCHA resume when the workflow is not waiting for one', async () => {
    (workflowManager as any).activeProcess = makeProcess({ state: 'awaiting_site_confirmation' });

    await workflowManager.resumeAfterCaptcha(googleSettings);

    expect(workflowManager.getActiveProcess()?.state).toBe('awaiting_site_confirmation');
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled();
  });

  it('moves secrets from a legacy local record into session storage', async () => {
    const legacy = makeProcess({ state: 'awaiting_email' });
    vi.mocked(chrome.storage.local.get).mockImplementation(
      (async (key: string) =>
        key === STORAGE_KEYS.ACTIVE_PROCESS ? { [STORAGE_KEYS.ACTIVE_PROCESS]: legacy } : {}) as never
    );

    await workflowManager.restoreState();

    const restored = workflowManager.getActiveProcess();
    expect(restored?.accountData?.password).toBe('SecretPassword123!');

    const localWrite = vi
      .mocked(chrome.storage.local.set)
      .mock.calls.map(([value]) => value as Record<string, any>)
      .find((value) => value[STORAGE_KEYS.ACTIVE_PROCESS]);
    expect(localWrite?.[STORAGE_KEYS.ACTIVE_PROCESS].accountData.password).toBe('');
    expect(localWrite?.[STORAGE_KEYS.ACTIVE_PROCESS].mailbox.token).toBeUndefined();

    const sessionWrite = vi
      .mocked(chrome.storage.session.set)
      .mock.calls.map(([value]) => value as Record<string, any>)
      .find((value) => Object.keys(value).some((key) => key.startsWith(PROCESS_SECRET_KEY_PREFIX)));
    expect(sessionWrite).toBeTruthy();
  });

  it('fails honestly when the session secrets are gone after a restart', async () => {
    const stored = makeProcess({
      state: 'awaiting_email',
      accountData: { ...makeProcess().accountData!, password: '' },
    });
    vi.mocked(chrome.storage.local.get).mockImplementation(
      (async (key: string) =>
        key === STORAGE_KEYS.ACTIVE_PROCESS ? { [STORAGE_KEYS.ACTIVE_PROCESS]: stored } : {}) as never
    );

    await workflowManager.restoreState();

    expect(workflowManager.getActiveProcess()?.state).toBe('failed');
    expect(workflowManager.getActiveProcess()?.lastErrorCode).toBe('SESSION_EXPIRED');
  });

  it('refuses to start on a tab that no longer hosts the requested site', async () => {
    vi.mocked(chrome.tabs.get).mockResolvedValue({ id: 1, url: 'https://example.com' } as never);

    await workflowManager.startRegistration('https://other.example', 1, DEFAULT_SETTINGS);

    expect(workflowManager.getActiveProcess()?.state).toBe('failed');
    expect(workflowManager.getActiveProcess()?.lastErrorCode).toBe('PERMISSION_DENIED');
  });
});
