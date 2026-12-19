/**
 * Which Sentry file each runtime loads, and with which options. The SDK is mocked here;
 * sentry-langfuse-sink.test.ts runs the real one.
 */
const init = jest.fn();
const captureRequestError = jest.fn();
const captureRouterTransitionStart = jest.fn();
const nodeSdkOptions = jest.fn();

class FakeSentryContextManager {}

jest.mock("@sentry/nextjs", () => ({
  init,
  captureRequestError,
  captureRouterTransitionStart,
  SentryContextManager: FakeSentryContextManager,
  httpIntegration: (options: object) => ({ name: "Http", options }),
  requestDataIntegration: (options: object) => ({ name: "RequestData", options }),
  replayIntegration: (options: object) => ({ name: "Replay", options, _recordingOptions: {} }),
}));
jest.mock("@opentelemetry/sdk-node", () => ({
  NodeSDK: class {
    constructor(options: unknown) {
      nodeSdkOptions(options);
    }
    start() {}
  },
}));
jest.mock("@langfuse/otel", () => ({ LangfuseSpanProcessor: class {} }));
jest.mock("../startup-checks", () => ({ runStartupChecks: jest.fn() }));

const DSN = "https://abc123@o42.ingest.us.sentry.io/7";

type SentryOptions = {
  dsn?: string;
  skipOpenTelemetrySetup?: boolean;
  tracesSampleRate?: number;
  tracePropagationTargets?: unknown[];
  integrations: { name: string; options: Record<string, unknown> }[];
};

function initOptions(): SentryOptions {
  expect(init).toHaveBeenCalledTimes(1);
  return init.mock.calls[0][0];
}

function integrationOptions(integration: string) {
  return initOptions().integrations.find(({ name }) => name === integration)?.options;
}

describe("Sentry wiring", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    jest.spyOn(console, "log").mockImplementation();

    process.env = { ...originalEnv, NODE_ENV: "production", NEXT_RUNTIME: "nodejs" };
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    delete process.env.LANGFUSE_PUBLIC_KEY;
    delete process.env.LANGFUSE_SECRET_KEY;
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  function configureLangfuse() {
    process.env.LANGFUSE_PUBLIC_KEY = "pk-test";
    process.env.LANGFUSE_SECRET_KEY = "sk-test";
  }

  async function startServer() {
    const instrumentation = await import("../../instrumentation");
    await instrumentation.register();
    return instrumentation;
  }

  describe("without a DSN", () => {
    it.each(["nodejs", "edge"])("starts nothing on the %s runtime", async (runtime) => {
      process.env.NEXT_RUNTIME = runtime;
      await startServer();

      expect(init).not.toHaveBeenCalled();
    });

    it("starts nothing in the browser", async () => {
      await import("../../instrumentation-client");

      expect(init).not.toHaveBeenCalled();
    });

    it("leaves the Langfuse setup as it was", async () => {
      configureLangfuse();
      await startServer();

      const options = nodeSdkOptions.mock.calls[0][0];
      expect(options.spanProcessors).toHaveLength(2);
      expect(options.contextManager).toBeUndefined();
    });
  });

  it("takes the tokens of our links out of a trace before Langfuse gets it", async () => {
    configureLangfuse();
    await startServer();

    const { LangfuseSpanProcessor } = await import("@langfuse/otel");
    const { linkTokensSpanProcessor } = await import("../langfuse-link-tokens");
    const [first, second] = nodeSdkOptions.mock.calls[0][0].spanProcessors;
    expect(first).toBe(linkTokensSpanProcessor);
    expect(second).toBeInstanceOf(LangfuseSpanProcessor);
  });

  describe("with a DSN", () => {
    beforeEach(() => {
      process.env.NEXT_PUBLIC_SENTRY_DSN = DSN;
    });

    it("starts the server SDK with its own tracing when Langfuse is off", async () => {
      await startServer();

      expect(initOptions().dsn).toBe(DSN);
      expect(initOptions().tracesSampleRate).toBe(0.1);
      expect(initOptions().skipOpenTelemetrySetup).toBeUndefined();
      expect(nodeSdkOptions).not.toHaveBeenCalled();
    });

    it("leaves OpenTelemetry to Langfuse when its keys are set", async () => {
      configureLangfuse();
      await startServer();

      expect(initOptions().skipOpenTelemetrySetup).toBe(true);
      expect(initOptions().tracesSampleRate).toBeUndefined();
      expect(integrationOptions("Http")).toMatchObject({ spans: false });

      const langfuse = nodeSdkOptions.mock.calls[0][0];
      expect(langfuse.contextManager).toBeInstanceOf(FakeSentryContextManager);
    });

    it.each([true, false])("never attaches request bodies (Langfuse on: %s)", async (langfuse) => {
      if (langfuse) configureLangfuse();
      await startServer();

      expect(integrationOptions("Http")).toMatchObject({
        maxIncomingRequestBodySize: "none",
        disableIncomingRequestSpans: true,
      });
    });

    it.each(["nodejs", "edge"])("never attaches cookies or headers on %s", async (runtime) => {
      process.env.NEXT_RUNTIME = runtime;
      await startServer();

      expect(initOptions().dsn).toBe(DSN);
      expect(integrationOptions("RequestData")).toEqual({
        include: { cookies: false, headers: false },
      });
    });

    it.each(["nodejs", "edge"])("never sends headers with a trace on %s", async (runtime) => {
      process.env.NEXT_RUNTIME = runtime;
      await startServer();

      const { hideRequestHeaders } = await import("../sentry-request-data");
      expect(initOptions()).toMatchObject({ beforeSendTransaction: hideRequestHeaders });
    });

    it.each(["nodejs", "edge"])("hides the tokens of our links on %s", async (runtime) => {
      process.env.NEXT_RUNTIME = runtime;
      await startServer();

      expect(initOptions().integrations).toContainEqual(
        expect.objectContaining({ name: "LinkTokens" }),
      );
    });

    it("hides the tokens of our links in the browser", async () => {
      await import("../../instrumentation-client");

      expect(initOptions().integrations).toContainEqual(
        expect.objectContaining({ name: "LinkTokens" }),
      );
      expect(integrationOptions("Replay")).toHaveProperty("beforeAddRecordingEvent");
    });

    it("reports the errors Next.js catches", async () => {
      const { onRequestError } = await startServer();

      expect(onRequestError).toBe(captureRequestError);
    });

    it("starts the browser SDK without sending its trace to our API", async () => {
      const client = await import("../../instrumentation-client");

      expect(initOptions().dsn).toBe(DSN);
      expect(initOptions().tracePropagationTargets).toEqual([]);
      expect(client.onRouterTransitionStart).toBe(captureRouterTransitionStart);
    });

    it("hides the labels of the elements a visitor uses", async () => {
      await import("../../instrumentation-client");

      const labels = await import("../sentry-element-labels");
      expect(initOptions()).toMatchObject({
        beforeBreadcrumb: labels.hideLabelsInBreadcrumb,
        beforeSendSpan: labels.hideLabelsInSpan,
      });
    });

    it("hides the page text in session recordings", async () => {
      await import("../../instrumentation-client");

      expect(integrationOptions("Replay")).toMatchObject({
        maskAllText: true,
        maskAllInputs: true,
        maskAttributes: expect.arrayContaining(["title", "placeholder", "aria-label", "alt"]),
      });
    });
  });
});
