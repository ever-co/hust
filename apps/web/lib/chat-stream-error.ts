import { APICallError, RetryError } from "ai";

/**
 * Names a busy model provider. classifyChatError (chat-error.ts) and the live-LLM browser tests
 * (tests/e2e/helpers/live-llm.ts) both look for "rate limit".
 */
export const PROVIDER_RATE_LIMIT_TEXT =
  "The AI model provider reached its rate limit. Please try again in a moment.";

/**
 * The text of the chat stream's `error` part. The AI SDK sends "An error occurred." for every
 * error since 6.0.347, because a provider's message can hold internals. Only a provider's 429 is
 * named here, with a fixed text: the user can wait and try again.
 */
export function chatStreamErrorText(error: unknown): string {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  return APICallError.isInstance(cause) && cause.statusCode === 429
    ? PROVIDER_RATE_LIMIT_TEXT
    : "An error occurred.";
}
