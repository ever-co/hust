/* eslint-disable turbo/no-undeclared-env-vars */
/**
 * instrumentation.ts with the REAL Sentry, Langfuse and AI SDKs, against a local HTTP sink that
 * stands in for both services. A bump of any of them must keep this passing: Sentry gets the
 * error, Langfuse keeps its traces, and no chat text, user id, cookie, secret or link token
 * reaches Sentry. Langfuse gets the chats as they were written, and no link token either.
 *
 * The server runs in a child process (observability-server.ts), because both SDKs patch Node
 * globally and would stay patched for the suites that share this worker.
 */
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";

const REPO_ROOT = resolve(__dirname, "../../../..");
const COOKIE = "better-auth.session_token=SESSION-SECRET";
const CRON = "Bearer CRON-SECRET-VALUE";
const LINK = "code=LINK-SECRET&callbackUrl=%2Forganizations%2Finvitations%2FLINK-SECRET";
const RUN_TIMEOUT_MS = 60_000;

type Received = { path: string; body: string };
type OtlpSpan = { name: string; traceId: string; attributes: unknown[] };

async function startSink() {
  const received: Received[] = [];

  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const raw = Buffer.concat(chunks);
      const isGzip = request.headers["content-encoding"] === "gzip";
      const body = isGzip ? gunzipSync(raw) : raw;
      received.push({ path: request.url ?? "", body: body.toString("utf8") });
      response.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));

  const { port } = server.address() as AddressInfo;
  const sentTo = (part: string) => received.filter(({ path }) => path.includes(part));

  return {
    host: `127.0.0.1:${port}`,
    sentry: () => sentTo("/envelope/").map(({ body }) => body).join("\n"),
    langfuse: () => sentTo("/otel/").flatMap(({ body }) => spansOf(body)),
    close: () => new Promise((done) => server.close(done)),
  };
}

function spansOf(otlpBody: string): OtlpSpan[] {
  const { resourceSpans } = JSON.parse(otlpBody);

  return resourceSpans.flatMap((resource: { scopeSpans: { spans: OtlpSpan[] }[] }) =>
    resource.scopeSpans.flatMap((scope) => scope.spans),
  );
}

/** Runs the server with these services on, sends it two failing requests, returns the sink. */
async function runRequests(services: { sentry: boolean; langfuse: boolean }) {
  const sink = await startSink();
  const sentryEnv = { NEXT_PUBLIC_SENTRY_DSN: `http://key@${sink.host}/1` };
  const langfuseEnv = {
    LANGFUSE_PUBLIC_KEY: "pk-test",
    LANGFUSE_SECRET_KEY: "sk-test",
    LANGFUSE_BASE_URL: `http://${sink.host}`,
    LANGFUSE_FLUSH_AT: "1",
  };

  const child = spawn(
    process.execPath,
    ["--import", "tsx", "apps/web/lib/__tests__/observability-server.ts"],
    {
      cwd: REPO_ROOT,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        // Not "production": Sentry then keeps every trace instead of one in ten.
        NODE_ENV: "test",
        NEXT_RUNTIME: "nodejs",
        BETTER_AUTH_SECRET: "test-secret-value",
        DATABASE_URL: "postgres://127.0.0.1:1/none",
        ...(services.sentry ? sentryEnv : {}),
        ...(services.langfuse ? langfuseEnv : {}),
      },
    },
  );
  const exited = new Promise((done) => child.once("exit", done));

  let output = "";
  const port = await new Promise<string>((done, fail) => {
    const read = (chunk: Buffer) => {
      output += chunk;
      const match = /\nport=(\d+)\n/.exec(output);
      if (match?.[1]) done(match[1]);
    };
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.once("exit", () => fail(new Error(`The server stopped early:\n${output}`)));
  });

  for (const name of ["first", "second"]) {
    await fetch(`http://127.0.0.1:${port}/${name}?${LINK}`, {
      method: "POST",
      headers: { cookie: COOKIE, authorization: CRON },
      body: `CV-TEXT of ${name}, see /jobs?code=IN-THE-CHAT`,
    });
  }

  child.stdin.end();
  await exited;
  await sink.close();
  return { sentry: sink.sentry(), langfuse: sink.langfuse() };
}

function expectOnlyTheErrors(sentry: string) {
  expect(sentry).toContain('"value":"failed /first"');
  expect(sentry).toContain('"value":"failed /second"');
  expect(sentry).not.toContain("CV-TEXT");
  expect(sentry).not.toContain("user-4821");
  expect(sentry).not.toContain("SESSION-SECRET");
  expect(sentry).not.toContain("CRON-SECRET-VALUE");
  expect(sentry).toContain("/first?code=[Filtered]");
  expect(sentry).not.toContain("LINK-SECRET");
}

describe("Sentry next to Langfuse, with the real SDKs", () => {
  it(
    "sends errors to Sentry and every trace to Langfuse",
    async () => {
      const { sentry, langfuse } = await runRequests({ sentry: true, langfuse: true });

      expectOnlyTheErrors(sentry);
      expect(sentry).not.toContain('"type":"transaction"');

      // One request's log lines must not be attached to another request's error.
      const secondError = sentry.split("\n").find((line) => line.includes('"failed /second"'));
      expect(secondError).toContain("handled /second");
      expect(secondError).not.toContain("handled /first");

      const requests = langfuse.filter(({ name }) => name.startsWith("POST /"));
      const generations = langfuse.filter(({ name }) => name === "ai.generateObject");
      expect(requests.map(({ name }) => name)).toEqual(["POST /first", "POST /second"]);
      expect(generations.map(({ traceId }) => traceId)).toEqual(
        requests.map(({ traceId }) => traceId),
      );
      expect(new Set(requests.map(({ traceId }) => traceId)).size).toBe(2);
      expect(JSON.stringify(generations[0])).toContain("CV-TEXT of first");
      expect(JSON.stringify(generations[0])).toContain("answer to CV-TEXT of first");
      expect(JSON.stringify(generations[0])).toContain("user-4821");
      expect(JSON.stringify(generations[0])).toContain("/jobs?code=IN-THE-CHAT");
      expect(JSON.stringify(requests[0])).toContain("/first?code=[Filtered]");
      expect(JSON.stringify(langfuse)).not.toContain("LINK-SECRET");
    },
    RUN_TIMEOUT_MS,
  );

  it(
    "sends errors and traces without the chat text to Sentry when Langfuse is off",
    async () => {
      const { sentry, langfuse } = await runRequests({ sentry: true, langfuse: false });

      expectOnlyTheErrors(sentry);
      expect(sentry).toContain('"type":"transaction"');
      expect(sentry).toContain("career-advisor");
      expect(langfuse).toEqual([]);
    },
    RUN_TIMEOUT_MS,
  );

  it(
    "sends nothing to Sentry without a DSN, and Langfuse works as before",
    async () => {
      const { sentry, langfuse } = await runRequests({ sentry: false, langfuse: true });

      expect(sentry).toBe("");
      expect(JSON.stringify(langfuse)).toContain("CV-TEXT of first");
    },
    RUN_TIMEOUT_MS,
  );
});
