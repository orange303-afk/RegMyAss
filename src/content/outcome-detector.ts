/**
 * RegMyAss - Registration outcome detector.
 *
 * Best-effort, read-only heuristic used after a verification code is filled.
 * It never decides on success while a verification/registration input is still
 * visible, so the workflow can fall back to asking the user.
 */

import { FormDetector } from './form-detector';

export type RegistrationOutcomeStatus = 'success' | 'failure' | 'unknown';

const FAILURE_PATTERNS: RegExp[] = [
  /(?:code|код)[^.!?\n]{0,40}(?:invalid|incorrect|wrong|expired|неверн|истек|ошиб)/i,
  /(?:invalid|incorrect|wrong|expired)[^.!?\n]{0,40}(?:code|код)/i,
  /(?:verification|подтверждение)[^.!?\n]{0,40}(?:failed|не удалось|ошиб)/i,
  /код[^.!?\n]{0,20}не подходит/i,
];

const SUCCESS_PATTERNS: RegExp[] = [
  /(?:registration|account|email)[^.!?\n]{0,40}(?:complete|completed|created|confirmed|verified|success)/i,
  /(?:successfully|успешно)[^.!?\n]{0,40}(?:registered|created|confirmed|verif)/i,
  /регистрация[^.!?\n]{0,20}(?:завершена|подтверждена|успешна)/i,
  /аккаунт[^.!?\n]{0,20}(?:создан|подтверждён|подтвержден)/i,
  /добро пожаловать/i,
  /welcome to/i,
  /почта подтверждена/i,
  /email (?:is )?verified/i,
  /вы успешно/i,
];

function visibleText(limit = 12_000): string {
  const body = typeof document !== 'undefined' ? document.body : null;
  return (body?.textContent || '').slice(0, limit);
}

function hasVerificationInput(): boolean {
  return Boolean(
    document.querySelector(
      'input[autocomplete="one-time-code"], input[name*="code" i], input[name*="otp" i], input[id*="otp" i], input[placeholder*="код" i], input[placeholder*="code" i]'
    )
  );
}

export interface OutcomeSnapshot {
  status: RegistrationOutcomeStatus;
  verificationInput: boolean;
  registrationForm: boolean;
}

/**
 * Reports what the page currently says about the registration result.
 * "success" requires positive text AND the absence of verification/registration
 * inputs, so a filled-but-rejected code is never reported as success.
 */
export class OutcomeDetector {
  public static detect(): RegistrationOutcomeStatus {
    return this.snapshot().status;
  }

  public static snapshot(): OutcomeSnapshot {
    const text = visibleText();
    const verificationInput = hasVerificationInput();
    const registrationForm = Boolean(FormDetector.detectRegistrationForm());

    if (!text.trim()) {
      return { status: 'unknown', verificationInput, registrationForm };
    }

    if (FAILURE_PATTERNS.some((pattern) => pattern.test(text))) {
      return { status: 'failure', verificationInput, registrationForm };
    }

    const successText = SUCCESS_PATTERNS.some((pattern) => pattern.test(text));

    // Never report success while a verification/registration input is visible:
    // that is exactly the "code filled but not accepted" case.
    if (!verificationInput && !registrationForm && successText) {
      return { status: 'success', verificationInput, registrationForm };
    }

    return { status: 'unknown', verificationInput, registrationForm };
  }
}
