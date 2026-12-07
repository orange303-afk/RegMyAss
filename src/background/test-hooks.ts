/**
 * RegMyAss - Development-only test hooks.
 *
 * This module is loaded through a dynamic import guarded by
 * `import.meta.env.DEV`, so production builds never register these handlers.
 */

import { WorkflowManager } from './workflow-manager';
import { ExtensionMessage } from '../shared/messages';
import { UserSettings } from '../shared/types';

export function registerTestHooks(
  workflowManager: WorkflowManager,
  getSettings: () => Promise<UserSettings>,
  ready: Promise<unknown>
): void {
  chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type !== 'SIMULATE_TEST_EMAIL') return false;

    (async () => {
      await ready;
      if (!workflowManager.isCurrentProcess(message.payload?.processId)) {
        sendResponse({ success: false, error: 'PROCESS_STALE' });
        return;
      }
      await workflowManager.simulateTestEmail(await getSettings());
      sendResponse({ success: true });
    })().catch((err) => {
      sendResponse({ success: false, error: err?.message || 'TEST_HOOK_FAILED' });
    });

    return true;
  });
}
