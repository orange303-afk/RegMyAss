import React from 'react';
import { Lock } from 'lucide-react';

export interface VaultPanelProps {
  tr: (key: string) => string;
  masterPassword: string;
  onMasterPasswordChange: (value: string) => void;
  unlocked: boolean;
  message: string;
  onUnlock: () => void;
  onLock: () => void;
}

export const VaultPanel: React.FC<VaultPanelProps> = ({
  tr,
  masterPassword,
  onMasterPasswordChange,
  unlocked,
  message,
  onUnlock,
  onLock,
}) => (
  <div className="p-4 bg-slate-800/40 border border-slate-800 rounded-xl space-y-3">
    <h3 className="text-xs font-semibold text-white flex items-center gap-2">
      <Lock className="w-4 h-4 text-indigo-400" />
      <span>{tr('Мастер-пароль хранилища')}</span>
    </h3>
    <p className="text-[11px] text-slate-400">
      {tr('Мастер-пароль никогда не сохраняется на диске. Он используется только в оперативной памяти для вычисления ключа расшифровки.')}
    </p>

    <div className="flex items-center gap-2">
      <input
        type="password"
        placeholder={tr('Введите мастер-пароль')}
        value={masterPassword}
        onChange={(event) => onMasterPasswordChange(event.target.value)}
        className="bg-slate-900 border border-slate-700 text-xs text-white rounded-lg px-3 py-2 flex-1 focus:outline-none focus:border-indigo-500"
      />
      <button
        onClick={unlocked ? onLock : onUnlock}
        className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white rounded-lg transition-colors cursor-pointer"
      >
        {unlocked ? tr('Заблокировать') : tr('Разблокировать')}
      </button>
    </div>

    {message && <p className="text-xs text-indigo-400">{message}</p>}
  </div>
);
