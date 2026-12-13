import { NextRequest } from "next/server";
import { proxy } from "../../proxy";

const DSN = "https://abc123@o42.ingest.us.sentry.io/7";

function sources(directiveName: string): string[] | undefined {
  const response = proxy(new NextRequest("http://localhost:8443/login"));
  const policy = response.headers.get("Content-Security-Policy") ?? "";
  const directive = policy.split("; ").find((part) => part.startsWith(`${directiveName} `));

  return directive?.split(" ").slice(1);
}

describe("Sentry in the CSP", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: "production" };
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  const withoutSentry = [
    "'self'",
    "https://api.stripe.com",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    "https://va.vercel-scripts.com",
    "https://maps.googleapis.com",
  ];

  it("changes nothing without a DSN", () => {
    expect(sources("connect-src")).toEqual(withoutSentry);
    expect(sources("worker-src")).toBeUndefined();
  });

  it("allows the ingest host of the DSN, and nothing else new", () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = DSN;

    expect(sources("connect-src")).toEqual([...withoutSentry, "https://o42.ingest.us.sentry.io"]);
  });

  it("allows the worker that compresses a replay", () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = DSN;

    expect(sources("worker-src")).toEqual(["'self'", "blob:"]);
  });

  it("changes nothing when the DSN is not a URL", () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = "oops; script-src *";

    expect(sources("connect-src")).toEqual(withoutSentry);
    expect(sources("worker-src")).toBeUndefined();
  });
});
