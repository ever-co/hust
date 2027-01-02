/**
 * The notice about new Terms above the page: it names the day the new Terms
 * apply and links them, in every language the app has, and each answer goes to
 * the server.
 *
 * Jest runs in Node here (no DOM), so the component is rendered to static
 * markup and the buttons are pressed through the props they were given.
 */
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as en from "../../messages/en.json";
import * as es from "../../messages/es.json";

type ButtonProps = { onClick: () => unknown; children: string };

let mockLocale = "en";
let mockMessages: { termsNotice: Record<string, string> } = en;
let mockUserId: string | undefined = "user-1";
const mockButtons: ButtonProps[] = [];

// next-intl ships as ESM only, which this CJS Jest can't require(): the
// component gets the real messages.
jest.mock("next-intl", () => ({ useLocale: () => mockLocale }));
jest.mock("@/hooks/use-app-translations", () => ({
  useAppTranslations: () => (key: string, values?: { date: string }) =>
    mockMessages.termsNotice[key]!.replace("{date}", values?.date ?? "{date}"),
}));
jest.mock("@ever-hust/auth/client", () => ({
  useSession: () => {
    if (!mockUserId) return { data: null };
    return { data: { user: { id: mockUserId } } };
  },
}));
jest.mock("@ever-hust/ui/button", () => ({
  Button: (props: ButtonProps) => {
    mockButtons.push(props);
    return props.children;
  },
}));

import { TermsNotice } from "@/components/shared/terms-notice";
import { reportWhenSeen } from "@/hooks/use-terms-notice";

const NOTICE = {
  version: "2.0.0",
  url: "https://example.com/terms",
  firstShownAt: null,
  // Already 3 March in Berlin: the day is the one in UTC.
  appliesFrom: "2030-03-02T23:30:00.000Z",
};
const NOTICE_KEY = ["terms-notice", "user-1"];

const realFetch = global.fetch;
const fetchMock = jest.fn();
let client: QueryClient;

function render(): string {
  mockButtons.length = 0;
  return renderToStaticMarkup(
    createElement(QueryClientProvider, { client }, createElement(TermsNotice)),
  );
}

/** What stays in the page while there is nothing to tell. */
const EMPTY = '<div aria-live="polite" class="shrink-0"></div>';

const press = (label: string) =>
  mockButtons.find((button) => button.children === label)?.onClick();

beforeEach(() => {
  mockLocale = "en";
  mockMessages = en;
  mockUserId = "user-1";
  fetchMock.mockReset().mockResolvedValue({
    ok: true,
    json: async () => ({ notice: null }),
  });
  global.fetch = fetchMock;
  client = new QueryClient();
  client.setQueryData(NOTICE_KEY, NOTICE);
});

afterEach(() => {
  jest.restoreAllMocks();
  global.fetch = realFetch;
  client.clear();
});

describe("TermsNotice", () => {
  it("names the day the new Terms apply, and links them", () => {
    const html = render();
    expect(html).toContain("Our Terms of Service have changed");
    expect(html).toContain("or until March 2, 2030.");
    expect(html).toMatch(
      /<a href="https:\/\/example\.com\/terms"[^>]*>Read the new Terms<\/a>/,
    );
    expect(mockButtons.map((button) => button.children)).toEqual([
      "Accept",
      "Later",
    ]);
  });

  it("does so in Spanish too", () => {
    mockLocale = "es";
    mockMessages = es;
    const html = render();
    expect(html).toContain("Nuestros Términos del servicio han cambiado");
    expect(html).toContain("o hasta el 2 de marzo de 2030.");
  });

  it("has the same strings in both languages", () => {
    expect(Object.keys(es.termsNotice)).toEqual(Object.keys(en.termsNotice));
  });

  it("shows nothing without a notice, or without a signed-in user", () => {
    client.setQueryData(NOTICE_KEY, null);
    expect(render()).toBe(EMPTY);

    client.setQueryData(NOTICE_KEY, NOTICE);
    mockUserId = undefined;
    expect(render()).toBe(EMPTY);
  });

  it("goes away once the acceptance is stored", async () => {
    render();
    await press("Accept");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/user/terms-notice");
    expect(JSON.parse(init.body)).toEqual({
      event: "accept",
      version: "2.0.0",
    });
    expect(render()).toBe(EMPTY);
  });

  it("stays when the acceptance was not stored", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    render();
    await press("Accept");
    expect(render()).toContain("Our Terms of Service have changed");
  });

  it("says so then", () => {
    const useRealState = React.useState;
    jest.spyOn(React, "useState").mockImplementation(((initial: unknown) => {
      if (initial === "idle") return ["failed", jest.fn()];
      return useRealState(initial);
    }) as typeof React.useState);
    expect(render()).toContain(
      "We could not record your acceptance. Please try again.",
    );
  });

  it("goes away on Later, and tells the server", async () => {
    render();
    await press("Later");
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body)).toEqual({ event: "later", version: "2.0.0" });
    expect(render()).toBe(EMPTY);
  });
});

describe("reportWhenSeen", () => {
  const g = globalThis as { IntersectionObserver?: unknown };
  const onAnswer = jest.fn();
  const answered = { ...NOTICE, firstShownAt: "2030-02-01T10:00:00.000Z" };
  let comeOnScreen: () => void;

  beforeEach(() => {
    onAnswer.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ notice: answered }),
    });
    g.IntersectionObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      constructor(onChange: (entries: unknown[]) => void) {
        comeOnScreen = () => onChange([{ intersectionRatio: 1 }]);
      }
    };
  });

  afterEach(() => {
    delete g.IntersectionObserver;
  });

  const settle = () => new Promise((resolve) => setImmediate(resolve));

  it("hands over the day the server answers", async () => {
    reportWhenSeen({} as Element, "2.0.0", onAnswer);
    expect(fetchMock).not.toHaveBeenCalled();

    comeOnScreen();
    await settle();

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body)).toEqual({ event: "shown", version: "2.0.0" });
    expect(onAnswer).toHaveBeenCalledWith(answered);
  });

  it("ignores an answer that comes after the notice was put off", async () => {
    const stop = reportWhenSeen({} as Element, "2.0.0", onAnswer);
    comeOnScreen();
    stop();
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });
});
