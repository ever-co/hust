import { withoutLinkTokens } from "../link-tokens";

const TOKEN = "made-up-token";

describe("withoutLinkTokens", () => {
  it.each([
    [`/organizations/invitations/${TOKEN}`, "/organizations/invitations/[Filtered]"],
    [
      `https://app.example.com/api/organizations/invitations/${TOKEN}/accept`,
      "https://app.example.com/api/organizations/invitations/[Filtered]/accept",
    ],
    [
      `/api/auth/reset-password/${TOKEN}?callbackURL=%2Freset-password`,
      "/api/auth/reset-password/[Filtered]?callbackURL=%2Freset-password",
    ],
    [
      `/login?callbackUrl=%2Forganizations%2Finvitations%2F${TOKEN}&ref=a`,
      "/login?callbackUrl=%2Forganizations%2Finvitations%2F[Filtered]&ref=a",
    ],
    [`/reset-password?token=${TOKEN}#top`, "/reset-password?token=[Filtered]#top"],
    ["/verify-email?token=eyJh.eyJl.s-_g&callbackURL=/", "/verify-email?token=[Filtered]&callbackURL=/"],
    [
      "/api/inbox/oauth/google/callback?state=user.mac&code=4/0Ab_c&scope=mail",
      "/api/inbox/oauth/google/callback?state=[Filtered]&code=[Filtered]&scope=mail",
    ],
    [`/login?next=%2Freset-password%3Ftoken%3D${TOKEN}`, "/login?next=%2Freset-password%3Ftoken%3D[Filtered]"],
    [`code=${TOKEN}&scope=mail`, "code=[Filtered]&scope=mail"],
    [`Failed to load "/reset-password?token=${TOKEN}"`, 'Failed to load "/reset-password?token=[Filtered]"'],
  ])("cuts the token out of %s", (address, expected) => {
    expect(withoutLinkTokens(address)).toBe(expected);
  });

  it.each([
    "/organizations/42?tab=members",
    "/organizations/invitations/[token]",
    "/app/(auth)/reset-password/page.tsx",
    "/jobs?q=state+nurse&mode=remote",
    "The code is 42 and the token=missing",
  ])("leaves %s as it is", (text) => {
    expect(withoutLinkTokens(text)).toBe(text);
  });

  it("cuts the token out of the header that names the page a visitor comes from", () => {
    const header = (token: string) =>
      encodeURIComponent(`["invitations",{"children":[["token","`) +
      token +
      encodeURIComponent(`","d",null],{"children":["__PAGE__",{}]}]}]`);

    expect(withoutLinkTokens(header("a%2Fb"))).toBe(header("[Filtered]"));
  });

  it("cuts the parameters of a failed query, where a token is looked up", () => {
    const query = 'Failed query: select "id" from "verifications" where "identifier" = $1 limit $2';
    const params = `reset-password:${TOKEN},"a\\b",1`;
    const trace = "\n    at query (session.ts:1:2)\n    at find (adapter.ts:3:4)";
    const error = {
      message: `${query}\nparams: ${params}`,
      stack: `Error: ${query}\nparams: ${params}${trace}`,
    };

    expect(withoutLinkTokens(error)).toEqual({
      message: `${query}\nparams: [Filtered]`,
      stack: `Error: ${query}\nparams: [Filtered]${trace}`,
    });
  });

  it("reaches every text of an event and keeps the rest", () => {
    const event = {
      level: "error",
      request: { url: `https://app.example.com/reset-password?token=${TOKEN}` },
      breadcrumbs: [{ timestamp: 1.5, data: { from: `/organizations/invitations/${TOKEN}` } }],
    };

    expect(withoutLinkTokens(event)).toEqual({
      level: "error",
      request: { url: "https://app.example.com/reset-password?token=[Filtered]" },
      breadcrumbs: [{ timestamp: 1.5, data: { from: "/organizations/invitations/[Filtered]" } }],
    });
  });
});

describe("withoutLinkTokens on data that JSON cannot hold", () => {
  it("writes a bigint as text", () => {
    const event = { tags: { id: 10n }, message: `/reset-password?token=${TOKEN}` };

    expect(withoutLinkTokens(event)).toEqual({
      tags: { id: "10" },
      message: "/reset-password?token=[Filtered]",
    });
  });

  it("cuts an object that contains itself", () => {
    const route: Record<string, unknown> = { path: `/organizations/invitations/${TOKEN}` };
    route.parent = route;

    expect(withoutLinkTokens({ route })).toEqual({
      route: { path: "/organizations/invitations/[Filtered]", parent: "[Circular]" },
    });
  });
});
