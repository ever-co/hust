/**
 * Child process of sentry-langfuse-sink.test.ts: starts the app's instrumentation with the real
 * Sentry, Langfuse and AI SDKs, then serves requests that ask a model something and fail.
 * Prints its port, and stops when its input closes.
 */
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { trace, type ProxyTracerProvider } from "@opentelemetry/api";
import * as Sentry from "@sentry/nextjs";
import { MockLanguageModelV3 } from "ai/test";
import { z } from "zod";
import { generateValidatedObject } from "@ever-hust/ai/structured";
import { onRequestError, register } from "../../instrumentation";

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

// Reads through "data" events: that is where Sentry would pick up a copy of the body.
function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((done) => {
    let body = "";
    request.on("data", (chunk: Buffer) => {
      body += chunk;
    });
    request.on("end", () => done(body));
  });
}

async function askModel(question: string) {
  const answer = JSON.stringify({ advice: `answer to ${question}` });
  const model = new MockLanguageModelV3({
    doGenerate: async () => ({
      content: [{ type: "text", text: answer }],
      finishReason: { unified: "stop", raw: "stop" },
      usage,
      warnings: [],
    }),
  });

  await generateValidatedObject({
    model,
    schema: z.object({ advice: z.string() }),
    prompt: question,
    telemetry: { functionId: "career-advisor", metadata: { userId: "user-4821" } },
  });
}

/** The provider behind the global proxy: Langfuse's, Sentry's, or a no-op one that has no flush. */
async function flushTraces() {
  const proxy = trace.getTracerProvider() as ProxyTracerProvider;
  const provider = proxy.getDelegate() as { forceFlush?: () => Promise<void> };
  await provider.forceFlush?.();
}

async function main() {
  await register();

  const server = createServer((request, response) => {
    const { method = "GET", url: path = "/", headers } = request;
    const { pathname } = new URL(path, "http://localhost");

    // Next.js opens this span around a route.
    void trace.getTracer("next.js").startActiveSpan(`${method} ${pathname}`, async (span) => {
      span.setAttribute("http.target", path);
      const question = await readBody(request);
      await askModel(question);
      console.warn(`handled ${pathname}`);

      await onRequestError(
        new Error(`failed ${pathname}`),
        { path, method, headers },
        { routerKind: "App Router", routePath: pathname, routeType: "route" },
      );
      span.end();
      response.writeHead(500).end();
    });
  });

  server.listen(0, "127.0.0.1", () => {
    const { port } = server.address() as AddressInfo;
    process.stdout.write(`\nport=${port}\n`);
  });

  process.stdin.resume();
  process.stdin.on("end", async () => {
    await flushTraces();
    await Sentry.flush(5_000);
    process.exit(0);
  });
}

void main();
