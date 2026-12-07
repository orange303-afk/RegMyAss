import { describe, it, expect } from 'vitest';
import { AccountManager } from '../accounts/account-manager';
import { AppDatabase } from '../storage/database';
import { VaultEncryption } from '../storage/encryption';
import { DEFAULT_SETTINGS } from '../shared/constants';
import { GeneratedAccountData, Mailbox } from '../shared/types';

const accountData: GeneratedAccountData = {
  email: 'test@mail.tm',
  username: 'user_test',
  password: 'SecretPassword123!',
  origin: 'https://example.com',
  providerId: 'mail-tm',
};

const mailbox: Mailbox = {
  id: 'mb_1',
  address: 'test@mail.tm',
  providerId: 'mail-tm',
  createdAt: Date.now(),
};

describe('AccountManager encrypted storage', () => {
  it('encrypts the password when a master password is provided', async () => {
    const manager = new AccountManager(new AppDatabase());
    const stored = await manager.saveAccount(
      accountData,
      mailbox,
      { ...DEFAULT_SETTINGS, storageMode: 'encrypted_local' },
      'MasterPassword123#'
    );

    expect(stored.encryptedPassword).toBeTruthy();
    expect(stored.iv).toBeTruthy();
    expect(stored.salt).toBeTruthy();

    const decrypted = await VaultEncryption.decrypt(
      { ciphertext: stored.encryptedPassword!, iv: stored.iv!, salt: stored.salt! },
      'MasterPassword123#'
    );
    expect(decrypted).toBe(accountData.password);
  });

  it('refuses to save an encrypted account without a master password', async () => {
    const manager = new AccountManager(new AppDatabase());
    await expect(
      manager.saveAccount(
        accountData,
        mailbox,
        { ...DEFAULT_SETTINGS, storageMode: 'encrypted_local' }
      )
    ).rejects.toMatchObject({ code: 'STORAGE_LOCKED' });
  });

  it('does not store temporary mailbox credentials with the account', async () => {
    const manager = new AccountManager(new AppDatabase());
    const stored = await manager.saveAccount(
      accountData,
      { ...mailbox, token: 'mailbox-token', password: 'mailbox-password' },
      { ...DEFAULT_SETTINGS, storageMode: 'google_password_manager' }
    );

    expect(stored.mailboxData).toEqual({ id: mailbox.id });
  });
});
