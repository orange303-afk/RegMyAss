import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VaultPanel } from '../ui/options/VaultPanel';

const tr = (key: string) => key;

describe('VaultPanel', () => {
  it('renders the master password field and unlock action when locked', () => {
    const html = renderToStaticMarkup(
      <VaultPanel
        tr={tr}
        masterPassword=""
        onMasterPasswordChange={() => {}}
        unlocked={false}
        message=""
        onUnlock={() => {}}
        onLock={() => {}}
      />
    );

    expect(html).toContain('Мастер-пароль хранилища');
    expect(html).toContain('Введите мастер-пароль');
    expect(html).toContain('Разблокировать');
    expect(html).not.toContain('Заблокировать');
  });

  it('shows the lock action and message when unlocked', () => {
    const html = renderToStaticMarkup(
      <VaultPanel
        tr={tr}
        masterPassword="secret"
        onMasterPasswordChange={() => {}}
        unlocked
        message="Хранилище разблокировано"
        onUnlock={() => {}}
        onLock={() => {}}
      />
    );

    expect(html).toContain('Заблокировать');
    expect(html).toContain('Хранилище разблокировано');
  });
});
