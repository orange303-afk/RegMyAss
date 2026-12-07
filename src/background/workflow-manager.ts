/**
 * RegMyAss - Registration Workflow Manager
 * State machine managing automated account registration with Manifest V3 lifecycle persistence.
 *
 * The resumable process is stored in chrome.storage.local without secrets:
 * generated passwords, mailbox tokens and verification codes live in
 * chrome.storage.session and expire (see shared/process-state.ts).
 */

import {
  ActiveProcess,
  DetectedForm,
  EmailMessage,
  GeneratedAccountData,
  RegistrationState,
  UserSettings,
} from '../shared/types';
import { ExtensionMessage } from '../shared/messages';
import { ProviderManager } from '../email/provider-manager';
import { VerificationManager } from '../email/verification-manager';
import { AccountGenerator } from '../accounts/account-generator';
import { AccountManager } from '../accounts/account-manager';
import { ALARMS, EMAIL_POLL_INTERVAL_MS, isSensitiveHost, STORAGE_KEYS } from '../shared/constants';
import { ERROR_CODE_MESSAGES, RegMyAssError } from '../shared/errors';
import { OwnMailProvider } from '../email/own-mail';
import { VerificationData } from '../email/message-parser';
import { getVaultMasterPassword } from '../storage/vault';
import {
  clearAllProcessSecrets,
  clearProcessSecrets,
  loadProcessSecrets,
  saveProcessSecrets,
} from '../storage/process-secrets';
import {
  extractProcessSecrets,
  isMissingRequiredSecrets,
  isResumableState,
  mergeProcessSecrets,
  sanitizeProcessForStorage,
} from '../shared/process-state';
import { t } from '../shared/i18n';

const PAGE_CHANGED_MESSAGE =
  'Страница сайта изменилась с момента заполнения формы. Начните регистрацию заново.';
const TAB_CHANGED_MESSAGE =
  'Вкладка сайта изменилась. Откройте нужный сайт и повторите попытку.';

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class WorkflowManager {
  private activeProcess: ActiveProcess | null = null;
  private providerManager: ProviderManager;
  private verificationManager: VerificationManager;
  private accountManager: AccountManager;
  private isPolling = false;

  constructor(
    providerManager: ProviderManager = new ProviderManager(),
    verificationManager: VerificationManager = new VerificationManager(),
    accountManager: AccountManager = new AccountManager()
  ) {
    this.providerManager = providerManager;
    this.verificationManager = verificationManager;
    this.accountManager = accountManager;
  }

  public getActiveProcess(): ActiveProcess | null {
    return this.activeProcess;
  }

  /** True when no processId is given or it matches the current process. */
  public isCurrentProcess(processId?: string): boolean {
    if (!this.activeProcess) return false;
    return !processId || this.activeProcess.processId === processId;
  }

  private isStale(processId: string): boolean {
    return !this.activeProcess || this.activeProcess.processId !== processId;
  }

  /**
   * Restores in-flight process state from storage after service worker wake-up.
   * Secrets are merged back from session storage; a legacy record that still
   * has plaintext secrets in local storage is rewritten without them.
   */
  public async restoreState(): Promise<void> {
    try {
      const data = await chrome.storage.local.get(STORAGE_KEYS.ACTIVE_PROCESS);
      const stored = data[STORAGE_KEYS.ACTIVE_PROCESS] as ActiveProcess | undefined;
      if (!stored) {
        await clearAllProcessSecrets();
        return;
      }

      const hadInlineSecrets = Boolean(
        stored.accountData?.password ||
          stored.mailbox?.token ||
          stored.mailbox?.password ||
          stored.verificationCode ||
          stored.verificationLink
      );
      const secrets = await loadProcessSecrets(stored.processId);
      this.activeProcess = mergeProcessSecrets(stored, secrets);

      // Migrate records written by older versions that kept secrets in local storage.
      if (hadInlineSecrets) {
        await this.persistProcess();
      }

      if (!isResumableState(this.activeProcess.state)) {
        await clearProcessSecrets(stored.processId);
        return;
      }

      if (isMissingRequiredSecrets(this.activeProcess)) {
        const failedAtState = this.activeProcess.state;
        await this.updateState('failed', {
          lastError: ERROR_CODE_MESSAGES.SESSION_EXPIRED,
          lastErrorCode: 'SESSION_EXPIRED',
          failedAtState,
          verificationCode: undefined,
          verificationLink: undefined,
        });
        await clearProcessSecrets(stored.processId);
      }
    } catch (e) {
      console.warn('Failed to restore process state:', e);
    }
  }

  /**
   * Persists state to storage and broadcasts change to extension views.
   * Secrets never reach chrome.storage.local.
   */
  private async updateState(state: RegistrationState, updates: Partial<ActiveProcess> = {}): Promise<void> {
    if (!this.activeProcess) return;

    this.activeProcess = {
      ...this.activeProcess,
      ...updates,
      state,
      updatedAt: Date.now(),
    };

    await this.persistProcess();
    // Only the email wait needs the watchdog alarm; drop it on every other state.
    if (state !== 'awaiting_email') {
      await chrome.alarms.clear(ALARMS.EMAIL_POLL).catch(() => {});
    }
    this.broadcastState();
  }

  private async persistProcess(): Promise<void> {
    if (!this.activeProcess) {
      await chrome.storage.local.remove(STORAGE_KEYS.ACTIVE_PROCESS);
      return;
    }

    await chrome.storage.local.set({
      [STORAGE_KEYS.ACTIVE_PROCESS]: sanitizeProcessForStorage(this.activeProcess),
    });

    const secrets = extractProcessSecrets(this.activeProcess);
    if (secrets) {
      await saveProcessSecrets(secrets);
    } else {
      await clearProcessSecrets(this.activeProcess.processId);
    }
  }

  private broadcastState(): void {
    if (!this.activeProcess) return;
    try {
      Promise.resolve(
        chrome.runtime.sendMessage({
          type: 'STATE_CHANGED',
          payload: { state: this.activeProcess.state, process: this.activeProcess },
        })
      ).catch(() => {
        // Ignore errors when no popup is open
      });
    } catch {
      // Ignore sync messaging errors
    }
  }

  /**
   * Safely sends message to content script, dynamically injecting content.js if missing.
   */
  public async sendTabMessageWithInjection(tabId: number, message: ExtensionMessage, frameId = this.activeProcess?.frameId): Promise<any> {
    try {
      return await chrome.tabs.sendMessage(tabId, message, frameId === undefined ? undefined : { frameId });
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      if (
        errMsg.includes('Receiving end does not exist') ||
        errMsg.includes('Could not establish connection')
      ) {
        try {
          if (chrome.scripting?.executeScript) {
            await chrome.scripting.executeScript({
              target: frameId === undefined ? { tabId } : { tabId, frameIds: [frameId] },
              files: ['content.js'],
            });
            await new Promise((res) => setTimeout(res, 200));
            return await chrome.tabs.sendMessage(tabId, message, frameId === undefined ? undefined : { frameId });
          }
        } catch (injectionErr: any) {
          throw new RegMyAssError({
            code: 'TAB_CLOSED',
            userMessage:
              'Не удалось подключиться к странице. Пожалуйста, обновите вкладку (F5 / Cmd+R). Если вы открыли локальный файл (file://), разрешите расширению доступ к файловым ссылкам в chrome://extensions либо откройте тест через локальный сервер (http://localhost:8080).',
            recoverable: true,
            technicalMessage: injectionErr.message,
          });
        }
      }
      throw err;
    }
  }

  private async getDocumentId(tabId: number, frameId = 0): Promise<string | undefined> {
    try {
      const frame = await chrome.webNavigation?.getFrame?.({ tabId, frameId });
      return (frame as { documentId?: string } | undefined)?.documentId;
    } catch {
      return undefined;
    }
  }

  private async scanRegistrationForm(
    tabId: number
  ): Promise<{ form: DetectedForm; frameId: number; documentId?: string } | null> {
    const frames = (await chrome.webNavigation?.getAllFrames?.({ tabId })) || [{ frameId: 0 }];
    for (const frame of frames) {
      try {
        const response = await this.sendTabMessageWithInjection(tabId, { type: 'SCAN_PAGE_REQUEST' }, frame.frameId);
        if (response?.payload?.form?.fields?.length) {
          const documentId = await this.getDocumentId(tabId, frame.frameId);
          return { form: response.payload.form, frameId: frame.frameId, documentId };
        }
      } catch (error) {
        console.warn(`Could not scan frame ${frame.frameId}:`, error);
      }
    }
    return null;
  }

  /**
   * Makes sure the tab still exists and, when we captured the document id, that
   * the form page did not change since it was scanned.
   */
  private async assertSameDocument(processId: string): Promise<void> {
    if (this.isStale(processId)) return;
    const proc = this.activeProcess!;
    if (!proc.documentId) return;

    const current = await this.getDocumentId(proc.tabId, proc.frameId ?? 0);
    if (!current) return;
    if (current !== proc.documentId) {
      throw new RegMyAssError({
        code: 'FORM_NOT_FOUND',
        userMessage: PAGE_CHANGED_MESSAGE,
        recoverable: false,
      });
    }
  }

  private async assertTabStillExists(processId: string): Promise<void> {
    if (this.isStale(processId)) return;
    const proc = this.activeProcess!;
    const tab = await chrome.tabs.get(proc.tabId).catch(() => null);
    if (!tab) {
      throw new RegMyAssError({
        code: 'TAB_CLOSED',
        userMessage: TAB_CHANGED_MESSAGE,
        recoverable: false,
      });
    }
  }

  private async detectCaptcha(processId: string): Promise<boolean> {
    if (this.isStale(processId)) return false;
    const proc = this.activeProcess!;
    const scan = await this.scanRegistrationForm(proc.tabId).catch(() => null);
    return Boolean(scan?.form?.captchaPresent);
  }

  /**
   * After the form was filled (or a code was entered) the page may have
   * navigated. Returns undefined when the document is unchanged, null when it
   * changed and no registration form remains, or the re-scanned form.
   */
  private async rescanIfDocumentChanged(
    processId: string
  ): Promise<{ form: DetectedForm; frameId: number; documentId?: string } | null | undefined> {
    const proc = this.activeProcess;
    if (!proc || proc.processId !== processId || !proc.documentId) return undefined;

    const current = await this.getDocumentId(proc.tabId, proc.frameId ?? 0);
    if (!current || current === proc.documentId) return undefined;

    return this.scanRegistrationForm(proc.tabId);
  }

  /**
   * Starts registration workflow.
   */
  public async startRegistration(
    origin: string,
    tabId: number,
    settings: UserSettings,
    preferredProviderId?: string
  ): Promise<void> {
    // A new run replaces any previous (possibly still polling) process.
    if (this.activeProcess) {
      await clearProcessSecrets(this.activeProcess.processId);
    }
    await clearAllProcessSecrets();
    await chrome.alarms.clear(ALARMS.EMAIL_POLL).catch(() => {});

    const processId = `proc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    this.activeProcess = {
      processId,
      origin,
      tabId,
      providerId: preferredProviderId || settings.preferredProviderId,
      state: 'detecting',
      startedAt: Date.now(),
      updatedAt: Date.now(),
    };

    await this.updateState('detecting');

    try {
      if (isSensitiveHost(origin)) {
        throw new RegMyAssError({
          code: 'PERMISSION_DENIED',
          userMessage: 'RegMyAss не работает на сайтах банков и платёжных систем.',
          recoverable: false,
        });
      }

      if (settings.storageMode === 'encrypted_local' && !(await getVaultMasterPassword())) {
        throw new RegMyAssError({
          code: 'STORAGE_LOCKED',
          userMessage: ERROR_CODE_MESSAGES.STORAGE_LOCKED,
          recoverable: true,
          suggestedAction: 'unlock_vault',
        });
      }

      await this.assertTabOrigin(tabId, origin);
      if (this.isStale(processId)) return;

      // 1. Scan page for form (with dynamic script injection if needed)
      const scanResult = await this.scanRegistrationForm(tabId);
      const detectedForm = scanResult?.form;

      if (!detectedForm || detectedForm.fields.length === 0) {
        throw new RegMyAssError({
          code: 'FORM_NOT_FOUND',
          userMessage: 'Форма регистрации на странице не обнаружена.',
          recoverable: false,
        });
      }

      await this.updateState('creating_email', {
        detectedForm,
        frameId: scanResult!.frameId,
        documentId: scanResult!.documentId,
      });

      // 2. Use the connected address, or create a temporary mailbox.
      const useOwnMail = preferredProviderId === 'own-mail' ||
        (!preferredProviderId && !settings.autoSelectProvider && settings.preferredProviderId === 'own-mail');
      const { mailbox, provider } = useOwnMail
        ? { mailbox: await (this.providerManager.getProvider('own-mail') as OwnMailProvider).mailbox(settings), provider: { id: 'own-mail' } }
        : await this.providerManager.createMailboxWithFailover({
            ...settings,
            ...(preferredProviderId ? { autoSelectProvider: false, preferredProviderId } : {}),
          });
      if (this.isStale(processId)) return;

      await this.updateState('filling_form', { mailbox, providerId: provider.id });

      // 3. Generate account data
      const accountData: GeneratedAccountData = AccountGenerator.generateAccountData(
        mailbox.address,
        origin,
        provider.id,
        settings
      );
      if (this.isStale(processId)) return;

      // 4. Fill form fields
      await this.assertSameDocument(processId);
      const fillResponse: any = await this.sendTabMessageWithInjection(tabId, {
        type: 'FILL_FORM_REQUEST',
        payload: {
          accountData,
          fields: detectedForm.fields,
        },
      });
      if (this.isStale(processId)) return;

      if (!fillResponse?.payload?.success) {
        throw new RegMyAssError({
          code: 'MISSING_REQUIRED_FIELD',
          userMessage: 'Не удалось заполнить поля регистрационной формы.',
          recoverable: true,
        });
      }

      await this.updateState('filling_form', { accountData });

      if (detectedForm.verificationCodeRequestSelector) {
        await this.updateState('filling_form', { emailBeforeSubmit: true });
        const request = await this.sendTabMessageWithInjection(tabId, {
          type: 'REQUEST_VERIFICATION_CODE',
          payload: { selector: detectedForm.verificationCodeRequestSelector },
        });
        if (!request?.success) {
          throw new Error('Не удалось запросить код подтверждения на странице.');
        }
        await this.startEmailVerification(settings);
        return;
      }

      // 5. Check if user consent is needed before submitting
      if (settings.confirmBeforeSubmit) {
        await this.updateState('awaiting_consent');
        return; // Await user click in popup
      }

      await this.continueSubmission(settings);
    } catch (err: any) {
      await this.handleWorkflowError(err, processId);
    }
  }

  private async assertTabOrigin(tabId: number, origin: string): Promise<void> {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) {
      throw new RegMyAssError({
        code: 'TAB_CLOSED',
        userMessage: TAB_CHANGED_MESSAGE,
        recoverable: false,
      });
    }
    if (!tab.url || !origin || origin === 'null') return;
    try {
      if (new URL(tab.url).origin !== origin) {
        throw new RegMyAssError({
          code: 'PERMISSION_DENIED',
          userMessage: TAB_CHANGED_MESSAGE,
          recoverable: false,
        });
      }
    } catch (err) {
      if (err instanceof RegMyAssError) throw err;
    }
  }

  /**
   * Continues submission after consent. Safe to call once: a second call on an
   * already submitted form proceeds without clicking submit again.
   */
  public async continueSubmission(settings: UserSettings): Promise<void> {
    const proc = this.activeProcess;
    if (!proc?.detectedForm) return;
    const processId = proc.processId;

    try {
      if (proc.formSubmitted) {
        await this.proceedAfterSubmit(settings);
        return;
      }

      await this.updateState('submitting');
      await this.assertTabStillExists(processId);

      const rescanned = await this.rescanIfDocumentChanged(processId);
      if (this.isStale(processId)) return;
      if (rescanned === null) {
        // The page changed and no registration form is left: the code submit
        // may have completed the registration. Ask the user instead of guessing.
        await this.updateState('awaiting_site_confirmation', { outcomeUnknown: true });
        return;
      }
      if (rescanned) {
        if (proc.accountData) {
          await this.sendTabMessageWithInjection(
            proc.tabId,
            {
              type: 'FILL_FORM_REQUEST',
              payload: { accountData: proc.accountData, fields: rescanned.form.fields },
            },
            rescanned.frameId
          ).catch(() => null);
        }
        if (this.isStale(processId)) return;
        await this.updateState('submitting', {
          detectedForm: rescanned.form,
          frameId: rescanned.frameId,
          documentId: rescanned.documentId,
        });
      }

      if (await this.detectCaptcha(processId)) {
        await this.handleCaptchaWait('before_submit');
        return;
      }

      await this.updateState('submitting', { formSubmitted: true });
      await this.submitFormOnce(processId, settings);
    } catch (err: any) {
      await this.handleWorkflowError(err, processId);
    }
  }

  /** Clicks submit, waits, checks for a post-submit CAPTCHA, then continues. */
  private async submitFormOnce(processId: string, settings: UserSettings): Promise<void> {
    if (this.isStale(processId)) return;
    const proc = this.activeProcess!;

    const submitResponse: any = await this.sendTabMessageWithInjection(proc.tabId, {
      type: 'SUBMIT_FORM_REQUEST',
      payload: { submitSelector: proc.detectedForm?.submitButtonSelector },
    }).catch((error) => {
      console.warn('Submit request failed:', error);
      return null;
    });

    if (submitResponse?.payload?.success === false) {
      console.warn('Direct submit button click returned false, waiting for form events...');
    }

    await delay(2000);
    if (this.isStale(processId)) return;

    if (await this.detectCaptcha(processId)) {
      await this.handleCaptchaWait('after_submit');
      return;
    }

    await this.proceedAfterSubmit(settings);
  }

  private async proceedAfterSubmit(settings: UserSettings): Promise<void> {
    if (!this.activeProcess) return;
    if (this.activeProcess.emailBeforeSubmit) {
      await this.finalizeRegistration(settings);
    } else {
      await this.startEmailVerification(settings);
    }
  }

  /**
   * Handles CAPTCHA challenge pause and tab activation.
   * @param phase Whether the form still has to be submitted or was already sent.
   */
  public async handleCaptchaWait(phase: 'before_submit' | 'after_submit' = 'before_submit'): Promise<void> {
    if (!this.activeProcess) return;

    await this.updateState('awaiting_captcha', { captchaPhase: phase });

    // Bring tab to focus
    await chrome.tabs.update(this.activeProcess.tabId, { active: true }).catch(() => {});

    // Show desktop notification
    const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    const locale = (stored[STORAGE_KEYS.SETTINGS] as UserSettings | undefined)?.locale;
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon48.png'),
      title: t(locale, 'RegMyAss: Требуется CAPTCHA'),
      message: t(locale, 'Пожалуйста, решите капчу на открытой вкладке для продолжения регистрации.'),
    });
  }

  /**
   * Resumes workflow after user solves CAPTCHA. The action depends on whether
   * the form was already submitted before the challenge appeared.
   */
  public async resumeAfterCaptcha(settings: UserSettings): Promise<void> {
    const proc = this.activeProcess;
    if (!proc || proc.state !== 'awaiting_captcha') return;
    const processId = proc.processId;

    try {
      if (proc.captchaPhase === 'after_submit') {
        await this.proceedAfterSubmit(settings);
        return;
      }

      if (await this.detectCaptcha(processId)) {
        // The user clicked before the challenge disappeared; stay paused.
        return;
      }

      await this.updateState('submitting', { formSubmitted: true });
      await this.submitFormOnce(processId, settings);
    } catch (err: any) {
      await this.handleWorkflowError(err, processId);
    }
  }

  /**
   * Waits for verification email, processes code or link, and saves account.
   */
  public async startEmailVerification(settings: UserSettings): Promise<void> {
    if (!this.activeProcess || !this.activeProcess.mailbox || !this.activeProcess.accountData) return;

    await this.updateState('awaiting_email');

    if (this.activeProcess.mailbox.id.startsWith('manual:')) {
      return;
    }

    // Persist the deadline so a restarted service worker can resume polling.
    await this.updateState('awaiting_email', {
      emailPollDeadline: Date.now() + settings.emailTimeoutSeconds * 1000,
    });

    // Watchdog alarm wakes the service worker if it is terminated mid-poll.
    await chrome.alarms.create(ALARMS.EMAIL_POLL, { periodInMinutes: 0.5 });

    await this.runEmailPollLoop(settings);
  }

  /**
   * Runs the in-memory polling loop. On success it continues the workflow; if
   * the service worker is killed, chrome.alarms wakes it again via
   * handleEmailAlarm, which re-enters this loop.
   */
  private async runEmailPollLoop(settings: UserSettings): Promise<void> {
    if (this.isPolling) return;
    if (!this.activeProcess || this.activeProcess.state !== 'awaiting_email') return;
    if (this.activeProcess.mailbox?.id.startsWith('manual:')) return;

    const processId = this.activeProcess.processId;

    this.isPolling = true;
    try {
      const deadline = this.activeProcess.emailPollDeadline ?? Date.now() + settings.emailTimeoutSeconds * 1000;

      while (!this.isStale(processId) && this.activeProcess!.state === 'awaiting_email' && Date.now() < deadline) {
        const done = await this.pollEmailOnce(settings);
        if (done) return;
        await delay(EMAIL_POLL_INTERVAL_MS);
        if (this.isStale(processId)) return;
      }

      if (!this.isStale(processId) && this.activeProcess!.state === 'awaiting_email') {
        throw new RegMyAssError({
          code: 'EMAIL_TIMEOUT',
          userMessage: `Письмо подтверждения не получено за ${settings.emailTimeoutSeconds} сек. Вы можете запросить повторную отправку на сайте.`,
          recoverable: true,
          suggestedAction: 'retry',
        });
      }
    } catch (err: any) {
      await this.handleWorkflowError(err, processId);
    } finally {
      this.isPolling = false;
    }
  }

  /**
   * Resumes polling after the watchdog alarm fires (e.g. the service worker
   * was terminated while awaiting the verification email).
   */
  public async handleEmailAlarm(settings: UserSettings): Promise<void> {
    if (this.isPolling) return;
    if (!this.activeProcess || this.activeProcess.state !== 'awaiting_email') return;
    await this.runEmailPollLoop(settings);
  }

  /**
   * Runs a single polling pass and continues the workflow when the verification
   * message arrives. Returns true when the workflow progressed, false when no
   * message was found yet.
   */
  private async pollEmailOnce(settings: UserSettings): Promise<boolean> {
    if (!this.activeProcess || !this.activeProcess.mailbox) return true;

    const provider = this.providerManager.getProvider(this.activeProcess.providerId);
    if (!provider) {
      throw new RegMyAssError({
        code: 'PROVIDER_UNAVAILABLE',
        userMessage: 'Почтовый сервис недоступен для проверки входящих сообщений.',
        recoverable: false,
      });
    }

    const result = await this.verificationManager.pollOnce({
      mailbox: this.activeProcess.mailbox,
      provider,
      startedAt: this.activeProcess.startedAt,
      timeoutSeconds: settings.emailTimeoutSeconds,
      targetOrigin: this.activeProcess.origin,
      onProgress: (elapsed) => {
        this.updateState('awaiting_email', { emailWaitSeconds: elapsed });
      },
    });

    if (!result) return false;

    await this.completeEmailVerification(result, settings);
    return true;
  }

  /**
   * Applies a received verification result. A filled code is not treated as a
   * completed registration: the site outcome is checked, and when it cannot be
   * detected the user is asked to confirm.
   */
  private async completeEmailVerification(
    result: { message: EmailMessage; verification: VerificationData },
    settings: UserSettings
  ): Promise<void> {
    const proc = this.activeProcess;
    if (!proc) return;
    const processId = proc.processId;

    await this.updateState('verifying', {
      verificationCode: result.verification.code,
      verificationLink: result.verification.link,
    });

    const documentBefore = await this.getDocumentId(proc.tabId, proc.frameId ?? 0);

    let otpFilled = false;
    if (result.verification.code) {
      const response: any = await this.sendTabMessageWithInjection(proc.tabId, {
        type: 'ENTER_VERIFICATION_CODE_REQUEST',
        payload: { code: result.verification.code },
      }).catch(() => null);
      otpFilled = Boolean(response?.payload?.success);
    }
    if (this.isStale(processId)) return;

    // The code is required before the form can be submitted: continue the
    // normal submit flow, not the post-submit confirmation.
    if (proc.emailBeforeSubmit) {
      if (settings.confirmBeforeSubmit) {
        await this.updateState('awaiting_consent');
      } else {
        await this.continueSubmission(settings);
      }
      return;
    }

    // A confirmation link is opened only by the user in the popup.
    if (!result.verification.code && result.verification.link) {
      await this.updateState('awaiting_site_confirmation', { outcomeUnknown: true });
      return;
    }

    // The code could not be entered (no field found): keep it visible and let
    // the user paste it manually, then confirm on the site.
    if (!otpFilled) {
      await this.updateState('awaiting_site_confirmation', {
        outcomeUnknown: true,
        verificationCode: result.verification.code,
        verificationLink: result.verification.link,
      });
      return;
    }

    const outcome = await this.resolveVerificationOutcome(processId, documentBefore);
    if (this.isStale(processId)) return;

    if (outcome === 'success') {
      await this.finalizeRegistration(settings);
      return;
    }
    if (outcome === 'failure') {
      throw new RegMyAssError({
        code: 'VERIFICATION_REJECTED',
        userMessage: ERROR_CODE_MESSAGES.VERIFICATION_REJECTED,
        recoverable: true,
        suggestedAction: 'retry',
      });
    }

    await this.updateState('awaiting_site_confirmation', {
      outcomeUnknown: true,
      verificationCode: result.verification.code,
      verificationLink: result.verification.link,
    });
  }

  /**
   * Waits briefly, then reads the page. A document change away from the
   * verification page counts as success unless the new page reports an error.
   */
  private async resolveVerificationOutcome(
    processId: string,
    documentBefore?: string
  ): Promise<'success' | 'failure' | 'unknown'> {
    await delay(2000);
    if (this.isStale(processId)) return 'unknown';

    const proc = this.activeProcess!;
    const page = await this.checkPageOutcome(proc.tabId, proc.frameId);
    if (this.isStale(processId)) return 'unknown';
    if (page.status !== 'unknown') return page.status;

    if (documentBefore) {
      const documentAfter = await this.getDocumentId(proc.tabId, proc.frameId ?? 0);
      // Leaving the verification page without any form/verification input left
      // is a positive signal; a reloaded form page is not.
      if (
        documentAfter &&
        documentAfter !== documentBefore &&
        !page.verificationInput &&
        !page.registrationForm
      ) {
        return 'success';
      }
    }

    return 'unknown';
  }

  private async checkPageOutcome(
    tabId: number,
    frameId?: number
  ): Promise<{ status: 'success' | 'failure' | 'unknown'; verificationInput: boolean; registrationForm: boolean }> {
    try {
      const response: any = await this.sendTabMessageWithInjection(
        tabId,
        { type: 'CHECK_REGISTRATION_OUTCOME_REQUEST' },
        frameId
      );
      const payload = response?.payload || {};
      const status = payload.status;
      return {
        status: status === 'success' || status === 'failure' ? status : 'unknown',
        verificationInput: Boolean(payload.verificationInput),
        registrationForm: Boolean(payload.registrationForm),
      };
    } catch {
      // If the page cannot be inspected, do not treat a navigation as success.
      return { status: 'unknown', verificationInput: true, registrationForm: true };
    }
  }

  /**
   * Finalizes registration by saving account and showing notification.
   * With the encrypted vault locked, the account is not saved in a broken
   * state: the workflow waits for the user to unlock and retry.
   */
  public async finalizeRegistration(settings: UserSettings): Promise<void> {
    const proc = this.activeProcess;
    if (!proc || !proc.accountData || !proc.mailbox) return;
    if (proc.state === 'completed' || proc.state === 'logging_in') return;
    const processId = proc.processId;

    await this.updateState('logging_in');

    const masterPassword = settings.storageMode === 'encrypted_local'
      ? await getVaultMasterPassword()
      : undefined;

    if (settings.storageMode === 'encrypted_local' && !masterPassword) {
      await this.updateState('awaiting_vault_unlock');
      chrome.notifications.create({
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon48.png'),
        title: t(settings.locale, 'RegMyAss: Пароль не сохранён'),
        message: t(settings.locale, 'Хранилище заблокировано. Разблокируйте его в настройках и повторите сохранение.'),
      });
      return;
    }

    try {
      await this.accountManager.saveAccount(proc.accountData, proc.mailbox, settings, masterPassword);
    } catch (err: any) {
      await this.handleWorkflowError(err, processId);
      return;
    }
    if (this.isStale(processId)) return;

    await this.updateState('completed', {
      verificationCode: undefined,
      verificationLink: undefined,
      emailPollDeadline: undefined,
      outcomeUnknown: false,
    });

    await chrome.alarms.clear(ALARMS.EMAIL_POLL).catch(() => {});
    await clearProcessSecrets(processId);

    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon48.png'),
      title: t(settings.locale, 'RegMyAss: Регистрация завершена!'),
      message: t(settings.locale, 'Аккаунт {email} успешно создан.').replace('{email}', proc.accountData.email),
    });
  }

  /**
   * Retries only the account save after the user unlocked the vault. The
   * registration itself is not repeated.
   */
  public async retrySaveAccount(settings: UserSettings): Promise<boolean> {
    if (!this.activeProcess || this.activeProcess.state !== 'awaiting_vault_unlock') return false;
    await this.finalizeRegistration(settings);
    return true;
  }

  /**
   * Applies the user's verdict on a registration the extension could not
   * verify on the site.
   */
  public async confirmRegistrationResult(settings: UserSettings, confirmed: boolean): Promise<boolean> {
    const proc = this.activeProcess;
    if (!proc || proc.state !== 'awaiting_site_confirmation') return false;
    const processId = proc.processId;

    if (!confirmed) {
      await this.updateState('failed', {
        lastError: ERROR_CODE_MESSAGES.VERIFICATION_REJECTED,
        lastErrorCode: 'VERIFICATION_REJECTED',
        failedAtState: 'awaiting_site_confirmation',
      });
      await clearProcessSecrets(processId);
      return true;
    }

    await this.finalizeRegistration(settings);
    return true;
  }

  /**
   * Manually completes the email step if the user verified the address.
   */
  public async manualCompleteEmail(settings: UserSettings, code?: string): Promise<void> {
    const proc = this.activeProcess;
    if (!proc) return;
    const processId = proc.processId;

    if (code) {
      const response: any = await this.sendTabMessageWithInjection(proc.tabId, {
        type: 'ENTER_VERIFICATION_CODE_REQUEST',
        payload: { code },
      }).catch(() => null);
      if (this.isStale(processId)) return;

      if (proc.emailBeforeSubmit) {
        await this.updateState('awaiting_consent', { verificationCode: code });
        return;
      }

      const outcome = await this.resolveVerificationOutcome(processId);
      if (this.isStale(processId)) return;
      if (outcome === 'failure') {
        throw new RegMyAssError({
          code: 'VERIFICATION_REJECTED',
          userMessage: ERROR_CODE_MESSAGES.VERIFICATION_REJECTED,
          recoverable: true,
          suggestedAction: 'retry',
        });
      }
      if (outcome === 'unknown' && !response?.payload?.success) {
        await this.updateState('awaiting_email', { verificationCode: code });
        return;
      }
      if (outcome === 'success') {
        await this.finalizeRegistration(settings);
        return;
      }

      await this.updateState('awaiting_site_confirmation', { verificationCode: code, outcomeUnknown: true });
      return;
    }

    if (proc.emailBeforeSubmit) {
      await this.updateState('awaiting_consent');
      return;
    }

    // No code was provided: the user explicitly confirmed the link/email.
    await this.finalizeRegistration(settings);
  }

  /**
   * Simulates incoming verification email for local test pages. Only wired up
   * in development builds (see service-worker.ts).
   */
  public async simulateTestEmail(settings: UserSettings): Promise<void> {
    if (!this.activeProcess) return;

    const mockCode = Math.floor(100000 + Math.random() * 900000).toString();
    await this.updateState('verifying', { verificationCode: mockCode });

    await this.sendTabMessageWithInjection(this.activeProcess.tabId, {
      type: 'ENTER_VERIFICATION_CODE_REQUEST',
      payload: { code: mockCode },
    }).catch(() => {});

    await this.finalizeRegistration(settings);
  }

  /**
   * Cancels active process. Ignored when the given processId is not current.
   */
  public async cancelProcess(processId?: string): Promise<boolean> {
    if (!this.activeProcess) return false;
    if (processId && this.activeProcess.processId !== processId) return false;

    const currentId = this.activeProcess.processId;
    await this.updateState('cancelled');
    await chrome.alarms.clear(ALARMS.EMAIL_POLL).catch(() => {});
    await chrome.storage.local.remove(STORAGE_KEYS.ACTIVE_PROCESS);
    await clearProcessSecrets(currentId);
    this.activeProcess = null;
    this.broadcastState();
    return true;
  }

  private async handleWorkflowError(err: any, processId?: string): Promise<void> {
    if (processId && this.isStale(processId)) return;

    // Prefer an already-localized (Russian) user message; otherwise map the error
    // code to a canonical user-facing message so provider text never leaks raw.
    const message = err instanceof RegMyAssError
      ? (/[А-Яа-яЁё]/.test(err.userMessage || '') ? err.userMessage : ERROR_CODE_MESSAGES[err.code])
      : ERROR_CODE_MESSAGES.UNKNOWN_ERROR;
    console.error('Workflow error:', err);

    await chrome.alarms.clear(ALARMS.EMAIL_POLL).catch(() => {});

    if (this.activeProcess) {
      const failedId = this.activeProcess.processId;
      await this.updateState('failed', {
        lastError: message,
        lastErrorCode: err instanceof RegMyAssError ? err.code : 'UNKNOWN_ERROR',
        failedAtState: this.activeProcess.state,
      });
      await clearProcessSecrets(failedId);
    }
  }
}
