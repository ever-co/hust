import { linkTokensSpanProcessor } from "../langfuse-link-tokens";

const TOKEN = "made-up-token";

type Span = Parameters<typeof linkTokensSpanProcessor.onEnd>[0];

function endSpan(scope: string, content: Partial<Record<keyof Span, unknown>>) {
  const span = { instrumentationScope: { name: scope }, events: [], status: { code: 0 }, ...content };
  linkTokensSpanProcessor.onEnd(span as unknown as Span);
  return span;
}

describe("linkTokensSpanProcessor", () => {
  it("cleans the name and the address of a request", () => {
    const span = endSpan("next.js", {
      name: `GET /organizations/invitations/${TOKEN}`,
      attributes: { "http.target": `/reset-password?token=${TOKEN}`, "http.status_code": 200 },
    });

    expect(span).toMatchObject({
      name: "GET /organizations/invitations/[Filtered]",
      attributes: { "http.target": "/reset-password?token=[Filtered]", "http.status_code": 200 },
    });
  });

  it("cleans an error that quotes the token", () => {
    const message = `Failed query: select 1 where "identifier" = $1\nparams: reset-password:${TOKEN}`;
    const span = endSpan("better-auth", {
      name: "db findMany verification",
      attributes: {},
      events: [{ name: "exception", time: [1, 2], attributes: { "exception.message": message } }],
      status: { code: 2, message },
    });

    const cleanMessage = 'Failed query: select 1 where "identifier" = $1\nparams: [Filtered]';
    expect(span).toMatchObject({
      events: [
        { name: "exception", time: [1, 2], attributes: { "exception.message": cleanMessage } },
      ],
      status: { code: 2, message: cleanMessage },
    });
  });

  it("leaves the chats as they are", () => {
    const attributes = { "ai.prompt": `What is https://example.com/?code=${TOKEN}` };
    const span = endSpan("ai", { name: "ai.streamText", attributes });

    expect(span).toMatchObject({ name: "ai.streamText", attributes });
  });
});
