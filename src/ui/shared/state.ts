import { RegistrationState } from '../../shared/types';

export interface StateBadge {
  label: string;
  color: string;
  spin: boolean;
}

const ACTIVE_STATES: RegistrationState[] = [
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

export function isProcessActive(state?: RegistrationState): boolean {
  return state !== undefined && ACTIVE_STATES.includes(state);
}

/**
 * Maps a workflow state to the badge shown in the popup. Pure helper so it can
 * be tested without rendering the whole component.
 */
export function getStateBadge(
  state: RegistrationState | undefined,
  tr: (key: string) => string
): StateBadge | null {
  switch (state) {
    case 'detecting':
      return { label: tr('Анализ страницы...'), color: 'text-amber-400', spin: true };
    case 'creating_email':
      return { label: tr('Создание email...'), color: 'text-blue-400', spin: true };
    case 'filling_form':
      return { label: tr('Заполнение формы...'), color: 'text-indigo-400', spin: true };
    case 'awaiting_consent':
      return { label: tr('Ожидание согласия'), color: 'text-amber-300', spin: false };
    case 'submitting':
      return { label: tr('Отправка формы...'), color: 'text-indigo-400', spin: true };
    case 'awaiting_captcha':
      return { label: tr('Требуется CAPTCHA'), color: 'text-yellow-400', spin: false };
    case 'awaiting_email':
      return { label: tr('Ожидание письма...'), color: 'text-purple-400', spin: true };
    case 'verifying':
      return { label: tr('Подтверждение...'), color: 'text-teal-400', spin: true };
    case 'awaiting_site_confirmation':
      return { label: tr('Проверьте сайт'), color: 'text-teal-300', spin: false };
    case 'awaiting_vault_unlock':
      return { label: tr('Хранилище заблокировано'), color: 'text-amber-300', spin: false };
    case 'logging_in':
      return { label: tr('Авторизация...'), color: 'text-blue-400', spin: true };
    case 'completed':
      return { label: tr('Успешно завершено!'), color: 'text-emerald-400', spin: false };
    case 'failed':
      return { label: tr('Ошибка'), color: 'text-rose-400', spin: false };
    case 'cancelled':
      return { label: tr('Отменено'), color: 'text-slate-400', spin: false };
    default:
      return null;
  }
}
