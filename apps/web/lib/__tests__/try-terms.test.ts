/**
 * `/try` starts a guest session at once, so a guest never passes the sign-in
 * page. The page names the Terms and the Privacy Policy, in every language the
 * app has, with a link to each.
 */
import * as React from "react";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as en from "../../messages/en.json";
import * as es from "../../messages/es.json";

type Chunks = (words: ReactNode) => ReactNode;

let mockMessages: { try: Record<string, string> } = en;

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams("m=Find me a job"),
}));
jest.mock("@ever-hust/auth/client", () => ({ authClient: {} }));
// next-intl ships as ESM only, which this CJS Jest can't require(): the page
// gets the real messages through a reader of their <tag>…</tag> parts.
jest.mock("@/hooks/use-app-translations", () => {
  const { createElement: h, Fragment } =
    jest.requireActual<typeof import("react")>("react");
  return {
    useAppTranslations: () => ({
      rich: (key: string, tags: Record<string, Chunks>) => {
        const parts = mockMessages.try[key]!.split(/(<\w+>.*?<\/\w+>)/);
        const nodes = parts.map((part) => {
          const tagged = /^<(\w+)>(.*)<\/\w+>$/.exec(part);
          return tagged ? tags[tagged[1]!]!(tagged[2]) : part;
        });
        return h(Fragment, null, ...nodes);
      },
    }),
  };
});

import TryPage from "@/app/try/page";

function linksOf(html: string) {
  return [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map(
    ([, href, words]) => [href, words],
  );
}

describe("the guest start page", () => {
  it("links the Terms and the Privacy Policy in English", () => {
    mockMessages = en;
    const html = renderToStaticMarkup(createElement(TryPage));
    expect(html).toContain("By starting, you agree to our ");
    expect(linksOf(html)).toEqual([
      ["/terms", "Terms of Service"],
      ["/privacy", "Privacy Policy"],
    ]);
  });

  it("links them in Spanish too", () => {
    mockMessages = es;
    const html = renderToStaticMarkup(createElement(TryPage));
    expect(html).toContain("Al empezar, aceptas nuestros ");
    expect(linksOf(html)).toEqual([
      ["/terms", "Términos del servicio"],
      ["/privacy", "Política de privacidad"],
    ]);
  });

  it("drops the line when the session could not start and sign-in comes next", () => {
    const state = jest
      .spyOn(React, "useState")
      .mockReturnValueOnce([true, jest.fn()]);
    const html = renderToStaticMarkup(createElement(TryPage));
    state.mockRestore();
    expect(html).toContain("Taking you to sign in");
    expect(linksOf(html)).toEqual([]);
  });
});
