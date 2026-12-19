/**
 * Every error screen of the app (error.tsx, global-error.tsx) reports the error it received to
 * Sentry once, except the ones the server already reported. The screens are read from disk, so a
 * new one that forgets useReportError fails here.
 *
 * The repo has no DOM renderer, and a server render runs no effects: useEffect runs its effect
 * right away instead.
 */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const captureException = jest.fn();

jest.mock("@sentry/nextjs", () => ({ captureException }));
jest.mock("react", () => ({
  ...jest.requireActual<typeof import("react")>("react"),
  useEffect: (effect: () => void) => effect(),
}));
// lucide-react's CJS build can't be require()d by this CJS Jest.
jest.mock("lucide-react", () => new Proxy({}, { get: () => () => null }));
// The links' own effects need a browser.
jest.mock("next/link", () => ({ default: () => null }));

type ScreenProps = { error: Error & { digest?: string }; reset: () => void };

const APP_DIR = resolve(__dirname, "../../app");
const ERROR_SCREEN = /(^|[\\/])(global-)?error\.tsx$/;
const screens = readdirSync(APP_DIR, { recursive: true, encoding: "utf8" })
  .filter((file) => ERROR_SCREEN.test(file))
  .map((file) => file.replaceAll("\\", "/"));

async function showScreen(file: string, error: ScreenProps["error"]) {
  const screen: { default: ComponentType<ScreenProps> } = await import(`${APP_DIR}/${file}`);
  return renderToStaticMarkup(createElement(screen.default, { error, reset: () => {} }));
}

describe("error screens", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("are found on disk", () => {
    expect(screens).toEqual(expect.arrayContaining(["error.tsx", "global-error.tsx"]));
  });

  it.each(screens)("%s reports an error thrown in the browser, once", async (file) => {
    const error = new Error("thrown in the browser");
    await showScreen(file, error);

    expect(captureException).toHaveBeenCalledTimes(1);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it.each(screens)("%s leaves an error from the server to onRequestError", async (file) => {
    const error = Object.assign(new Error("thrown on the server"), { digest: "1234567890" });
    const html = await showScreen(file, error);

    expect(html).toContain("1234567890");
    expect(captureException).not.toHaveBeenCalled();
  });
});
