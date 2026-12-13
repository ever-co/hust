import * as Sentry from "@sentry/nextjs";
import { withoutLinkTokens } from "./sentry-link-tokens";

type Recording = ReturnType<typeof Sentry.replayIntegration>;
type RecordingOptions = NonNullable<Parameters<typeof Sentry.replayIntegration>[0]>;

function addressHoldsToken() {
  const address = window.location.href;
  return withoutLinkTokens(address) !== address;
}

// The recorder writes down the address of the page, and again in every link to a part of it:
// `#main-content` becomes the full address. On other pages there is nothing to look for, and a
// large page takes 10 ms to go through.
const linkTokensPlugin = {
  name: "link-tokens",
  options: {},
  eventProcessor(event: object) {
    return addressHoldsToken() ? withoutLinkTokens(event) : event;
  },
};

/**
 * Session recordings without the tokens of our links (see `linkTokensIntegration()`).
 *
 * The SDK offers `beforeAddRecordingEvent` for clicks, requests and page changes, but not for the
 * page itself. The recorder inside it takes plugins that see everything, and the SDK has no option
 * to pass one: hence the private field. The type check fails if an update renames it.
 */
export function recordingWithoutLinkTokens(options: RecordingOptions): Recording {
  const recording = Sentry.replayIntegration({
    ...options,
    beforeAddRecordingEvent: withoutLinkTokens,
  });
  recording["_recordingOptions"].plugins = [linkTokensPlugin];
  return recording;
}
