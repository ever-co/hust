import * as Sentry from "@sentry/nextjs";

/**
 * What a server error says about its request: method and URL, never cookies or headers.
 * The SDK would attach them unfiltered, with the session cookie and the cron secret.
 */
export function requestDataWithoutCredentials() {
  return Sentry.requestDataIntegration({ include: { cookies: false, headers: false } });
}
