/* eslint-disable turbo/no-undeclared-env-vars */
/**
 * posthog.ts with the REAL SDK, which only needs a few browser globals to send events, feature
 * flag requests and logs. A bump of it must keep this passing.
 *
 * The recorder needs a real page. Here it is the option the SDK passes to it that is checked.
 */
import { setTimeout as wait } from "node:timers/promises";
import { gunzipSync } from "node:zlib";

const TOKEN = "made-up-token";
const ADDRESS = `https://app.example.com/organizations/invitations/${TOKEN}`;
const CLEAN_ADDRESS = "https://app.example.com/organizations/invitations/[Filtered]";
const HOST = "https://posthog.example.com";
const RUN_TIMEOUT_MS = 30_000;

type Sent = { path: string; body: string };
const sent: Sent[] = [];

const ignore = () => {};
// The SDK waits half an hour for a session to end. A browser drops that timer with the page.
const startTimer = setTimeout;
const startPageTimer = (...timer: Parameters<typeof setTimeout>) => startTimer(...timer).unref();

const REMOTE_CONFIG = { hasFeatureFlags: true, supportedCompression: ["gzip-js"] };

async function receive(url: string, init?: { body?: ArrayBuffer }) {
  const { pathname: path } = new URL(url);
  const body = init?.body ? gunzipSync(Buffer.from(init.body)).toString("utf8") : "";
  sent.push({ path, body });
  return new Response(JSON.stringify(path.endsWith("/config") ? REMOTE_CONFIG : {}));
}

function openPage(address: string) {
  const location = new URL(address);
  const element = { setAttribute: ignore, appendChild: ignore, addEventListener: ignore };
  const document = {
    location,
    referrer: address,
    cookie: "",
    readyState: "complete",
    visibilityState: "visible",
    body: element,
    documentElement: element,
    addEventListener: ignore,
    createElement: () => element,
    getElementsByTagName: () => [],
    querySelector: () => null,
  };

  Object.assign(globalThis, {
    window: globalThis,
    self: globalThis,
    document,
    location,
    screen: { width: 1440, height: 900 },
    addEventListener: ignore,
    removeEventListener: ignore,
    setTimeout: startPageTimer,
    fetch: receive,
  });
  Object.defineProperty(globalThis, "navigator", {
    value: { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0.0.0", onLine: true },
  });
}

async function sentTo(path: string): Promise<string> {
  for (let attempt = 0; attempt < 100; attempt++) {
    const bodies = sent.filter((request) => request.path === path).map(({ body }) => body);
    if (bodies.length > 0) return bodies.join("\n");
    await wait(100);
  }
  throw new Error(`Nothing was sent to ${path}`);
}

jest.setTimeout(RUN_TIMEOUT_MS);

describe("PostHog on a page whose address holds a token", () => {
  type Client = NonNullable<ReturnType<typeof import("../posthog").initPostHog>>;
  let client: Client;

  beforeAll(async () => {
    openPage(ADDRESS);
    process.env.NEXT_PUBLIC_POSTHOG_KEY = "phc_test";
    process.env.NEXT_PUBLIC_POSTHOG_HOST = HOST;

    const { initPostHog } = await import("../posthog");
    client = initPostHog() as Client;
  });

  afterAll(async () => {
    await client.shutdown();
    delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
    delete process.env.NEXT_PUBLIC_POSTHOG_HOST;
  });

  it("counts the page view under the address without the token", async () => {
    const events = await sentTo("/e/");

    expect(events).toContain('"event":"$pageview"');
    expect(events).toContain(`"$current_url":"${CLEAN_ADDRESS}"`);
    expect(events).toContain(`"$referrer":"${CLEAN_ADDRESS}"`);
    expect(events).not.toContain(TOKEN);
  });

  it("asks for feature flags without the token", async () => {
    const request = await sentTo("/flags/");

    expect(request).toContain('"token":"phc_test"');
    expect(request).toContain(`"$initial_current_url":"${CLEAN_ADDRESS}"`);
    expect(request).not.toContain(TOKEN);
  });

  it("keeps the first visit in its cookie without the token", () => {
    expect(client.get_property("$initial_person_info")).toEqual({
      r: CLEAN_ADDRESS,
      u: CLEAN_ADDRESS,
    });
  });

  it("sends logs without the token", async () => {
    client.logger.error(`failed at ${ADDRESS}`);
    const logs = await sentTo("/i/v1/logs");

    expect(logs).toContain(`failed at ${CLEAN_ADDRESS}`);
    expect(logs).not.toContain(TOKEN);
  });

  it("records a link to a part of the page without the token", () => {
    const { maskAttributeFn } = client.config.session_recording;

    expect(maskAttributeFn?.("href", `${ADDRESS}#main-content`)).toBe(
      `${CLEAN_ADDRESS}#main-content`,
    );
    expect(maskAttributeFn?.("class", "flex p-6")).toBe("flex p-6");
  });

  it("keeps hiding what people type, and the marked texts", () => {
    expect(client.config.session_recording).toMatchObject({
      maskAllInputs: true,
      maskTextSelector: "[data-ph-mask]",
    });
  });
});
