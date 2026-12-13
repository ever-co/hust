import type { Event, getClient } from "@sentry/nextjs";

type Client = NonNullable<ReturnType<typeof getClient>>;
type Envelope = Parameters<Client["sendEnvelope"]>[0];

// Some of our addresses are a key: whoever holds one can set a new password, join an organization
// or finish a sign-in. `%2F`, `%3F`, `%26` and `%3D` match an address inside another one, such as
// `/login?callbackUrl=%2Forganizations%2Finvitations%2F<token>`.
const SLASH = "(?:/|%2F)";
const TOKEN_PATHS = `(?:organizations${SLASH}invitations|api${SLASH}auth${SLASH}reset-password)`;

// Not `[token]`: that is the name of the route.
const IN_PATH = new RegExp(`(${TOKEN_PATHS}${SLASH})[^"\\\\\\s/?#&%[\\]]+`, "gi");

// `"` opens a query that stands alone, as in Sentry's `query_string`.
const IN_QUERY = /((?:[?&"]|%3F|%26)(?:token|code|state)(?:=|%3D))[^"\\\s&#]+/gi;

/** Makes JSON of anything. An error thrown here would cost us the report it is about. */
function toJson(data: unknown): string {
  try {
    return JSON.stringify(data);
  } catch {
    const seen = new WeakSet<object>();
    return JSON.stringify(data, (_key, value: unknown) => {
      if (typeof value === "bigint") return String(value);
      if (typeof value !== "object" || value === null) return value;
      if (seen.has(value)) return "[Circular]";
      seen.add(value);
      return value;
    });
  }
}

/** A copy of something Sentry is about to send as JSON, with the tokens of our links cut out. */
export function withoutLinkTokens<T>(data: T): T {
  const json = toJson(data);
  const clean = json.replace(IN_PATH, "$1[Filtered]").replace(IN_QUERY, "$1[Filtered]");
  return JSON.parse(clean);
}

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
