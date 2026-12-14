// Some of our addresses are a key: whoever holds one can set a new password, join an organization
// or finish a sign-in. `%2F`, `%3F`, `%26` and `%3D` match an address inside another one, such as
// `/login?callbackUrl=%2Forganizations%2Finvitations%2F<token>`.
const SLASH = "(?:/|%2F)";
const TOKEN_PATHS = `(?:organizations${SLASH}invitations|api${SLASH}auth${SLASH}reset-password)`;

// Not `[token]`: that is the name of the route.
const IN_PATH = new RegExp(`(${TOKEN_PATHS}${SLASH})[^"\\\\\\s/?#&%[\\]]+`, "gi");

// `"` opens a query that stands alone, as in Sentry's `query_string`.
const IN_QUERY = /((?:[?&"]|%3F|%26)(?:token|code|state)(?:=|%3D))[^"\\\s&#]+/gi;

// Next.js tells the server which page a visitor comes from in a request header, as `["token","<token>"`.
const IN_ROUTER_STATE = /(%5B%22token%22%2C%22)[^"\\\s]+?(?=%22)/gi;

// A database query that fails quotes its parameters, and a token is looked up with one:
// `Failed query: select ... \nparams: reset-password:<token>,1`. They end with the text, or where
// the stack trace begins.
const IN_FAILED_QUERY =
  /(Failed query: (?:[^"\\]|\\.)*?\\nparams: )(?:[^"\\]|\\.)*?(?=\\n {4}at |")/g;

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

/**
 * A copy of something that is about to leave for Sentry, PostHog or Langfuse as JSON, with the
 * tokens of our links cut out.
 */
export function withoutLinkTokens<T>(data: T): T {
  const json = toJson(data);
  const clean = json
    .replace(IN_PATH, "$1[Filtered]")
    .replace(IN_QUERY, "$1[Filtered]")
    .replace(IN_ROUTER_STATE, "$1[Filtered]")
    .replace(IN_FAILED_QUERY, "$1[Filtered]");
  return JSON.parse(clean);
}
