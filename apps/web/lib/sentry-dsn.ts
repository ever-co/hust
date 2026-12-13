/**
 * Origin the browser SDK sends its events to, for the CSP. Null when Sentry is off or
 * the DSN is not an http(s) URL, which the SDK refuses too.
 */
export function sentryIngestOrigin(dsn: string | undefined): string | null {
  if (!dsn || !URL.canParse(dsn)) return null;

  const { protocol, origin } = new URL(dsn);
  const isHttp = protocol === "https:" || protocol === "http:";

  return isHttp ? origin : null;
}
