import type { Event, getClient } from "@sentry/nextjs";
import { withoutLinkTokens } from "./link-tokens";

type Client = NonNullable<ReturnType<typeof getClient>>;
type Envelope = Parameters<Client["sendEnvelope"]>[0];

function hideInEnvelope([headers, items]: Envelope) {
  Object.assign(headers, withoutLinkTokens(headers));

  for (const [, payload] of items) {
    // The rest is text or bytes that are already packed, with their length in the item's header.
    const isData = typeof payload === "object" && !(payload instanceof Uint8Array);
    if (isData) Object.assign(payload, withoutLinkTokens(payload));
  }
}

function hideInRecordingHeader(event: Event) {
  if (event.type !== "replay_event") return;
  // That field stays in the app and refers to itself, which JSON cannot hold.
  Object.assign(event, withoutLinkTokens({ ...event, sdkProcessingMetadata: undefined }));
}

/**
 * Keeps the tokens of our links out of everything Sentry sends: errors, traces, clicks and the
 * header of a recording. What a recording holds is up to `recordingWithoutLinkTokens()`.
 */
export function linkTokensIntegration() {
  return {
    name: "LinkTokens",
    setup(client: Client) {
      client.on("beforeEnvelope", hideInEnvelope);
      // A recording is sent past that hook.
      client.on("postprocessEvent", hideInRecordingHeader);
    },
  };
}
