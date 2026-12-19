import { MockLanguageModelV3, convertArrayToReadableStream } from "ai/test";
import { z } from "zod";
import { createOrchestratorStream } from "./agents/orchestrator";
import { generateValidatedObject } from "./structured/generate";
import { aiTelemetry } from "./telemetry";

jest.mock("./credits", () => ({ recordChatUsage: () => Promise.resolve(0) }));
jest.mock("./prompts", () => ({
  getOrchestratorPrompt: () => Promise.resolve({ text: "You are Hust.", langfusePrompt: null }),
}));

const CV_TEXT = "Marie worked at Example Bakery for nine years";
const ANSWER_TEXT = "Lead with the nine years at the bakery";
const USER_ID = "user-4821";

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};
const finishReason = { unified: "stop" as const, raw: "stop" };

/** Records every attribute the AI SDK writes on its spans, as a tracer provider would see them. */
function recordSpans() {
  const attributes: Record<string, unknown>[] = [];

  const startSpan = (_name: string, options?: { attributes?: Record<string, unknown> }) => {
    const written: Record<string, unknown> = { ...options?.attributes };
    attributes.push(written);
    const span = {
      setAttribute: (key: string, value: unknown) => {
        written[key] = value;
        return span;
      },
      setAttributes: (values: Record<string, unknown>) => {
        Object.assign(written, values);
        return span;
      },
      addEvent: () => span,
      recordException: () => undefined,
      setStatus: () => span,
      end: () => undefined,
      isRecording: () => true,
      spanContext: () => ({ traceId: "1".repeat(32), spanId: "2".repeat(16), traceFlags: 1 }),
    };
    return span;
  };

  const tracer = {
    startSpan,
    startActiveSpan: (name: string, options: never, run: CallableFunction) =>
      run(startSpan(name, options)),
  };

  const otel = jest.requireActual("@opentelemetry/api");
  jest.spyOn(otel.trace, "getTracer").mockReturnValue(tracer);

  return () => JSON.stringify(attributes);
}

async function runChatTurn() {
  const model = new MockLanguageModelV3({
    doStream: {
      stream: convertArrayToReadableStream([
        { type: "text-start", id: "t" },
        { type: "text-delta", id: "t", delta: ANSWER_TEXT },
        { type: "text-end", id: "t" },
        { type: "finish", finishReason, usage },
      ]),
    },
  });

  const result = await createOrchestratorStream({
    model,
    messages: [{ role: "user", content: CV_TEXT }],
    userId: USER_ID,
  });
  await result.consumeStream();
}

async function runStructuredCall() {
  const model = new MockLanguageModelV3({
    doGenerate: {
      content: [{ type: "text", text: JSON.stringify({ advice: ANSWER_TEXT }) }],
      finishReason,
      usage,
      warnings: [],
    },
  });

  await generateValidatedObject({
    model,
    schema: z.object({ advice: z.string() }),
    prompt: CV_TEXT,
    telemetry: { functionId: "career-advisor", metadata: { userId: USER_ID } },
  });
}

describe("AI call telemetry", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.LANGFUSE_PUBLIC_KEY;
    delete process.env.LANGFUSE_SECRET_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  function configureLangfuse() {
    process.env.LANGFUSE_PUBLIC_KEY = "pk-test";
    process.env.LANGFUSE_SECRET_KEY = "sk-test";
  }

  const calls = [
    { name: "a chat turn", run: runChatTurn, functionId: "orchestrator-chat" },
    { name: "a structured call", run: runStructuredCall, functionId: "career-advisor" },
  ];

  it.each(calls)("keeps text and user of $name off the spans without Langfuse", async (call) => {
    const spans = recordSpans();
    await call.run();

    expect(spans()).toContain(call.functionId);
    expect(spans()).not.toContain(CV_TEXT);
    expect(spans()).not.toContain(ANSWER_TEXT);
    expect(spans()).not.toContain(USER_ID);
  });

  it.each(calls)("keeps text and user of $name on the spans for Langfuse", async (call) => {
    configureLangfuse();
    const spans = recordSpans();
    await call.run();

    expect(spans()).toContain(CV_TEXT);
    expect(spans()).toContain(ANSWER_TEXT);
    expect(spans()).toContain(USER_ID);
  });

  it("records nothing when only one Langfuse key is set", () => {
    process.env.LANGFUSE_PUBLIC_KEY = "pk-test";

    const telemetry = aiTelemetry({ functionId: "x", metadata: { userId: USER_ID } });

    expect(telemetry).toEqual({
      isEnabled: true,
      recordInputs: false,
      recordOutputs: false,
      functionId: "x",
    });
  });
});
