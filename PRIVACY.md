# RegMyAss Privacy Policy

Last updated: December 8, 2026

RegMyAss is a Chrome extension that helps you fill website registration forms, use a temporary or user-provided email address, check supported temporary inboxes for verification messages, and save account details. This policy describes the extension's data handling in version 1.4.1.

## Data the extension handles

When you start a registration, RegMyAss reads the current site's address and relevant signup or verification form fields. It generates or uses an email address, username, password, and optional profile details (such as name, address, or phone number) that you configure. It may read verification messages and codes from the temporary mailbox created for that registration. It also handles account records, mailbox access tokens, settings, and workflow status needed to complete the process.

RegMyAss does not run a content script on every website. It obtains temporary access to the tab you choose when you activate the extension. Registration is blocked on the banking and payment domains listed in the extension's code.

## How data is used and stored

- Registration details are entered into the signup form on the site you chose. Verification codes may be entered into that site's form. A confirmation link is opened only when you click it, and the extension shows its destination domain first. The destination site's handling of submitted data is governed by its own privacy policy.
- Settings, including any personal email address or profile details you provide, may be stored in Chrome extension storage and synchronized by Chrome when Chrome Sync is enabled for your browser profile.
- Workflow status is kept in Chrome's local extension storage so a registration can resume. Generated passwords, temporary-mailbox access tokens, verification codes and confirmation links are kept separately in session-only extension storage with a short lifetime (30 minutes). They are not written to persistent storage and are removed when the workflow completes or is cancelled. If the browser restarts and those session values are gone, the extension says the registration cannot be resumed instead of continuing without them.
- Account records (the site, email, username and temporary mailbox address) are saved in the browser's IndexedDB for account reuse. Temporary-mailbox access tokens and passwords are no longer saved with account records, and tokens written by earlier versions are removed when the extension starts.
- If you choose the encrypted local vault and unlock it with a master password, the saved account password is encrypted locally. The master password is held in Chrome session storage for the active browser session. If the vault is locked when a registration is ready to save, RegMyAss does not write an account without its password; it asks you to unlock the vault and retry the save step. In the default Chrome Password Manager mode, RegMyAss does not save the site password in its IndexedDB account record; Chrome or the destination site may offer their own password-saving features.
- Diagnostic information, if present, is kept in local extension storage and can be cleared in the extension's settings.

## External services and sharing

RegMyAss has no developer-operated account or telemetry server. When you use temporary email, it connects to the selected provider among Mail.tm, Mail.gw, DropMail.me, Guerrilla Mail, smails, and Maildrop to create or access a mailbox and retrieve its messages. The provider receives the requests and mailbox information needed for that function; emails sent to that mailbox are handled by the provider under its own terms and privacy policy. When you use your own email address, RegMyAss does not access your personal inbox.

If you choose **Report a problem**, RegMyAss opens a GitHub issue draft containing the site's hostname, extension version, failure stage, error code, and email provider. It does not put passwords, email addresses, or verification codes into the draft. Nothing is posted to GitHub unless you review and submit the issue yourself. Opening donation or other external links is also your choice.

RegMyAss does not sell user data or use it for advertising or credit decisions.

## Retention and deletion

Saved account records remain in your browser until you delete them in the extension or remove the extension's browser data. You can clear diagnostic logs in the settings. Removing the extension and its data also removes its local storage and IndexedDB records from that browser profile. Data already submitted to a website, received by a temporary-email provider, synchronized by Chrome, or posted to GitHub is governed by those services and may need to be deleted there separately.

## Changes and contact

This policy may change when the extension's data practices change. The updated version will be published at this URL with a revised date. For privacy questions, use the [RegMyAss GitHub repository](https://github.com/orange303-afk/RegMyAss) to contact the maintainer; do not include passwords, verification codes, or other sensitive details in a public issue.
