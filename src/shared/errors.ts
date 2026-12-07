/**
 * RegMyAss - Structured Error Management
 */

export type ErrorCode =
  | 'PROVIDER_UNAVAILABLE'
  | 'RATE_LIMIT_EXCEEDED'
  | 'MAILBOX_CREATION_FAILED'
  | 'EMAIL_REJECTED'
  | 'FORM_NOT_FOUND'
  | 'MISSING_REQUIRED_FIELD'
  | 'PASSWORD_POLICY_MISMATCH'
  | 'ACCOUNT_ALREADY_EXISTS'
  | 'CAPTCHA_REQUIRED'
  | 'CAPTCHA_CANCELLED'
  | 'EMAIL_TIMEOUT'
  | 'INVALID_VERIFICATION_LINK'
  | 'AUTH_FAILED'
  | 'TAB_CLOSED'
  | 'PERMISSION_DENIED'
  | 'STORAGE_LOCKED'
  | 'SESSION_EXPIRED'
  | 'VERIFICATION_REJECTED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR';

export interface RegMyAssErrorDetails {
  code: ErrorCode;
  userMessage: string;
  technicalMessage?: string;
  recoverable: boolean;
  suggestedAction?: 'retry' | 'switch_provider' | 'solve_captcha' | 'manual_input' | 'unlock_vault';
}

export class RegMyAssError extends Error {
  public readonly code: ErrorCode;
  public readonly userMessage: string;
  public readonly recoverable: boolean;
  public readonly suggestedAction?: RegMyAssErrorDetails['suggestedAction'];

  constructor(details: RegMyAssErrorDetails) {
    super(details.technicalMessage || details.userMessage);
    this.name = 'RegMyAssError';
    this.code = details.code;
    this.userMessage = details.userMessage;
    this.recoverable = details.recoverable;
    this.suggestedAction = details.suggestedAction;
  }
}

export function createError(
  code: ErrorCode,
  userMessage: string,
  options?: Partial<RegMyAssErrorDetails>
): RegMyAssError {
  return new RegMyAssError({
    code,
    userMessage,
    recoverable: options?.recoverable ?? false,
    suggestedAction: options?.suggestedAction,
    technicalMessage: options?.technicalMessage,
  });
}

/**
 * Canonical, user-facing (Russian) messages keyed by error code.
 * Provider/manager errors often surface raw English text; the workflow maps
 * them to these messages so every failure is displayed in the user's language.
 */
export const ERROR_CODE_MESSAGES: Record<ErrorCode, string> = {
  PROVIDER_UNAVAILABLE: 'Почтовый сервис временно недоступен. Попробуйте другой сервис.',
  RATE_LIMIT_EXCEEDED: 'Превышен лимит запросов почтового сервиса. Подождите немного и повторите.',
  MAILBOX_CREATION_FAILED: 'Не удалось создать временный почтовый ящик.',
  EMAIL_REJECTED: 'Сайт отклонил этот адрес электронной почты.',
  FORM_NOT_FOUND: 'Форма регистрации на странице не обнаружена.',
  MISSING_REQUIRED_FIELD: 'Не удалось заполнить поля регистрационной формы.',
  PASSWORD_POLICY_MISMATCH: 'Пароль не соответствует требованиям сайта.',
  ACCOUNT_ALREADY_EXISTS: 'Для этого сайта уже есть сохранённый аккаунт.',
  CAPTCHA_REQUIRED: 'Требуется решить CAPTCHA.',
  CAPTCHA_CANCELLED: 'Проверка CAPTCHA отменена.',
  EMAIL_TIMEOUT: 'Письмо подтверждения не получено. Вы можете запросить повторную отправку на сайте.',
  INVALID_VERIFICATION_LINK: 'Ссылка подтверждения недействительна.',
  AUTH_FAILED: 'Не удалось войти в аккаунт.',
  TAB_CLOSED: 'Вкладка сайта была закрыта. Откройте её снова и повторите попытку.',
  PERMISSION_DENIED: 'Недостаточно разрешений для выполнения действия.',
  STORAGE_LOCKED: 'Хранилище заблокировано. Введите мастер-пароль.',
  SESSION_EXPIRED: 'Сессия истекла, и пароль больше недоступен. Начните регистрацию заново.',
  VERIFICATION_REJECTED: 'Сайт не подтвердил регистрацию. Проверьте код и попробуйте снова.',
  NETWORK_ERROR: 'Ошибка сети. Проверьте подключение и повторите попытку.',
  UNKNOWN_ERROR: 'Неизвестная ошибка регистрации',
};
