import { dirname, join } from "node:path";
import { recordingWithoutLinkTokens } from "../sentry-recording";

// Node loads the SDK's server build. Only the browser one can record.
jest.mock("@sentry/nextjs", () => {
  const sdk = dirname(require.resolve("@sentry/nextjs/package.json"));
  return jest.requireActual(join(sdk, "build/cjs/index.client.js"));
});

const SECRET = "5f0c2a9e-7b1d-4c3e-9a64-2d8f1b7e6c50";
const ADDRESS = `https://app.example.com/organizations/invitations/${SECRET}`;
const CLEAN_ADDRESS = "https://app.example.com/organizations/invitations/[Filtered]";

const recording = recordingWithoutLinkTokens({ maskAllText: true });

describe("recordingWithoutLinkTokens", () => {
  const [plugin] = recording["_recordingOptions"].plugins;

  function openPage(href: string) {
    Object.assign(globalThis, { window: { location: { href } } });
  }

  afterEach(() => {
    Reflect.deleteProperty(globalThis, "window");
  });

  it("cleans the address of the page", () => {
    openPage(ADDRESS);
    const pageEvent = { type: 4, timestamp: 1, data: { href: ADDRESS, width: 1440, height: 900 } };

    expect(plugin.eventProcessor(pageEvent)).toEqual({
      type: 4,
      timestamp: 1,
      data: { href: CLEAN_ADDRESS, width: 1440, height: 900 },
    });
  });

  it("cleans the links to a part of the page", () => {
    openPage(ADDRESS);
    const link = { tagName: "a", attributes: { href: `${ADDRESS}#main-content` } };
    const snapshot = { type: 2, timestamp: 1, data: { node: { childNodes: [link] } } };

    const [cleanLink] = plugin.eventProcessor(snapshot).data.node.childNodes;
    expect(cleanLink.attributes.href).toBe(`${CLEAN_ADDRESS}#main-content`);
  });

  it("passes the content of every other page on without going through it", () => {
    openPage("https://app.example.com/dashboard");
    const snapshot = { type: 2, timestamp: 1, data: { node: {} } };

    expect(plugin.eventProcessor(snapshot)).toBe(snapshot);
  });

  it("cleans the requests and page changes", () => {
    const { beforeAddRecordingEvent } = recording["_initialOptions"];
    const request = {
      type: 5,
      timestamp: 1,
      data: { tag: "performanceSpan", payload: { op: "resource.fetch", description: ADDRESS } },
    };

    expect(beforeAddRecordingEvent(request).data.payload.description).toBe(CLEAN_ADDRESS);
  });

  it("keeps the options it is given", () => {
    expect(recording["_initialOptions"].maskAllText).toBe(true);
  });
});
