import { sentryIngestOrigin } from "../sentry-dsn";

describe("sentryIngestOrigin", () => {
  it("returns the ingest origin without the key or the project", () => {
    expect(sentryIngestOrigin("https://abc123@o42.ingest.us.sentry.io/7")).toBe(
      "https://o42.ingest.us.sentry.io",
    );
  });

  it("keeps the port of a self-hosted Sentry", () => {
    expect(sentryIngestOrigin("http://abc123@sentry.example.com:9000/7")).toBe(
      "http://sentry.example.com:9000",
    );
  });

  it.each([undefined, "", "not a dsn", "javascript:alert(1)"])("returns null for %p", (dsn) => {
    expect(sentryIngestOrigin(dsn)).toBeNull();
  });
});
