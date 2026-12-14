import { linkTokensIntegration } from "../sentry-link-tokens";

const TOKEN = "made-up-token";

describe("linkTokensIntegration", () => {
  type Listener = (data: unknown) => void;

  function listeners() {
    const found = new Map<string, Listener>();
    const client = { on: (hook: string, listener: Listener) => found.set(hook, listener) };
    linkTokensIntegration().setup(client as never);
    return found;
  }

  it("cleans the headers and the events of an envelope, and leaves packed content alone", () => {
    const packed = new TextEncoder().encode(`/reset-password?token=${TOKEN}`);
    const text = `/reset-password?token=${TOKEN}`;
    const envelope = [
      { trace: { transaction: `/organizations/invitations/${TOKEN}` } },
      [
        [{ type: "event" }, { message: `/reset-password?token=${TOKEN}` }],
        [{ type: "attachment", length: packed.length }, packed],
        [{ type: "replay_recording", length: text.length }, text],
      ],
    ];

    listeners().get("beforeEnvelope")?.(envelope);

    expect(envelope).toEqual([
      { trace: { transaction: "/organizations/invitations/[Filtered]" } },
      [
        [{ type: "event" }, { message: "/reset-password?token=[Filtered]" }],
        [{ type: "attachment", length: packed.length }, packed],
        [{ type: "replay_recording", length: text.length }, text],
      ],
    ]);
  });

  it("cleans the header of a recording, which never passes as an envelope", () => {
    const metadata: Record<string, unknown> = {};
    metadata.self = metadata;
    const event = {
      type: "replay_event",
      urls: [`https://app.example.com/organizations/invitations/${TOKEN}`],
      sdkProcessingMetadata: metadata,
    };

    listeners().get("postprocessEvent")?.(event);

    expect(event.urls).toEqual(["https://app.example.com/organizations/invitations/[Filtered]"]);
    expect(event.sdkProcessingMetadata).toBe(metadata);
  });
});
