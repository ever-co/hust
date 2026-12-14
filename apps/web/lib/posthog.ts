import posthog, { type CaptureResult } from "posthog-js";
import { withoutLinkTokens } from "./link-tokens";

/** For `before_send`, which sees every event and every piece of a recording. */
function hideInEvent(event: CaptureResult): CaptureResult {
  // The SDK expects a date there, and JSON would leave a text.
  return { ...withoutLinkTokens(event), timestamp: event.timestamp };
}

/**
 * Feature flags and logs are requested past `before_send`. The SDK has no option for them, hence
 * its internal function: the type check fails if an update renames it.
 */
function hideInOtherRequests() {
  const send = posthog._send_request.bind(posthog);

  posthog._send_request = (request) => {
    const data = request.data && withoutLinkTokens(request.data);
    send({ ...request, data });
  };
}

/**
 * The SDK keeps the first address a visitor opened in a cookie that goes to every server of our
 * domain. It would write it with the first event: write it now, and clean what is there.
 */
function hideInCookie() {
  if (!posthog.is_capturing()) return;

  posthog.persistence?.set_initial_person_info();
  const firstVisit = posthog.get_property("$initial_person_info");
  posthog.register(withoutLinkTokens({ $initial_person_info: firstVisit }));
}

/**
 * Initialize PostHog analytics. Call once from a client-side provider.
 * Reads NEXT_PUBLIC_POSTHOG_KEY and NEXT_PUBLIC_POSTHOG_HOST from env.
 */
export function initPostHog() {
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

  if (typeof window === "undefined" || !key) return;

  posthog.init(key, {
    api_host: host || "https://us.i.posthog.com",
    person_profiles: "identified_only",
    capture_pageview: true,
    capture_pageleave: true,
    autocapture: true,
    // Respect Do Not Track header
    respect_dnt: true,
    // Session recording configuration
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: "[data-ph-mask]",
      // Pages are packed before `before_send` sees them. The recorder turns a link to a part of
      // the page, like `#main-content`, into the full address.
      maskAttributeFn: (_name, value) => withoutLinkTokens(value),
    },
    // Keep the tokens of our links out of everything that is sent
    before_send: hideInEvent,
    loaded() {
      hideInOtherRequests();
      hideInCookie();
    },
  });

  return posthog;
}

export { posthog };
