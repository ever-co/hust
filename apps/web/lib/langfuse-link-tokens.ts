import type { tracing } from "@opentelemetry/sdk-node";
import { withoutLinkTokens } from "./link-tokens";

/**
 * Keeps the tokens of our links out of the traces Langfuse gets. Next.js and Better Auth write the
 * address of a request, and an error that quotes it, on their spans.
 *
 * It sends nothing itself: put it before the processor that does.
 */
export const linkTokensSpanProcessor: tracing.SpanProcessor = {
  onStart() {},
  onEnd(span) {
    // The AI SDK's spans are the chats: what somebody writes to the assistant stays as it is.
    if (span.instrumentationScope.name === "ai") return;

    const { name, attributes, events, status } = span;
    Object.assign(span, withoutLinkTokens({ name, attributes, events, status }));
  },
  async forceFlush() {},
  async shutdown() {},
};
