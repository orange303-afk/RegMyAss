/**
 * RegMyAss - Shared provider HTTP helper.
 *
 * Every provider request is bounded by a timeout so a hung API cannot stall
 * the service worker or the email polling loop indefinitely.
 */

export const PROVIDER_REQUEST_TIMEOUT_MS = 15000;

export function providerFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetch(input, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(PROVIDER_REQUEST_TIMEOUT_MS),
  });
}
