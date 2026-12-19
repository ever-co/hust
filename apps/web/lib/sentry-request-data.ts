import * as Sentry from "@sentry/nextjs";

/**
 * What a server error says about its request: method and URL, never cookies or headers.
 * The SDK would attach them unfiltered, with the session cookie and the cron secret.
 */
export function requestDataWithoutCredentials() {
  return Sentry.requestDataIntegration({ include: { cookies: false, headers: false } });
}

type TransactionEvent = Parameters<NonNullable<Sentry.NodeOptions["beforeSendTransaction"]>>[0];

/**
 * For `beforeSendTransaction`. A trace gets its own copy of the request's headers, whatever the
 * integration above says. The SDK masks the cookies in it, but not `next-router-state-tree`: the
 * route of the page a visitor comes from, with the token of an invitation.
 */
export function hideRequestHeaders(event: TransactionEvent): TransactionEvent {
  const attributes = event.contexts?.trace?.data ?? {};
  for (const name of Object.keys(attributes)) {
    if (name.startsWith("http.request.header.")) delete attributes[name];
  }
  return event;
}
