import { APICallError, RetryError } from "ai";
import { classifyChatError } from "../chat-error";
import { PROVIDER_RATE_LIMIT_TEXT, chatStreamErrorText } from "../chat-stream-error";

const callError = (statusCode: number) =>
  new APICallError({
    message: "Provider returned error: secret-model-7 at internal.example",
    url: "https://provider.example/v1/chat",
    requestBodyValues: {},
    statusCode,
  });

const afterRetries = (last: unknown) =>
  new RetryError({ message: "Failed after 3 attempts.", reason: "maxRetriesExceeded", errors: [last] });

describe("chatStreamErrorText", () => {
  it("names a provider's rate limit, also after the SDK's retries", () => {
    expect(chatStreamErrorText(callError(429))).toBe(PROVIDER_RATE_LIMIT_TEXT);
    expect(chatStreamErrorText(afterRetries(callError(429)))).toBe(PROVIDER_RATE_LIMIT_TEXT);
  });

  it("keeps every other error, and the provider's own words, out of the stream", () => {
    for (const error of [callError(500), afterRetries(callError(503)), new Error("db password"), "x", null]) {
      expect(chatStreamErrorText(error)).toBe("An error occurred.");
    }
  });

  it("is shown as a moment to wait, with a retry", () => {
    expect(classifyChatError(new Error(PROVIDER_RATE_LIMIT_TEXT))).toMatchObject({
      kind: "rate-limit",
      canRetry: true,
    });
  });
});
