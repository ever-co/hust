// Sentry for the Node.js server. Loaded by register() in instrumentation.ts.
import * as Sentry from "@sentry/nextjs";
import { isLangfuseConfigured } from "@ever-hust/ai/langfuse-config";
import { linkTokensIntegration } from "./lib/sentry-link-tokens";
import { hideRequestHeaders, requestDataWithoutCredentials } from "./lib/sentry-request-data";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

// OpenTelemetry has one global tracer provider. With the Langfuse keys set it belongs to
// Langfuse (instrumentation.ts), which needs every span, not the share Sentry samples. Sentry
// then reports errors only.
const isTracedByLangfuse = isLangfuseConfigured();
const tracesSampleRate = process.env.NODE_ENV === "production" ? 0.1 : 1.0;

function tracingOptions() {
  if (isTracedByLangfuse) return { skipOpenTelemetrySetup: true };
  return { tracesSampleRate };
}

// Without a DSN init() would still take the global tracer provider from Langfuse.
if (dsn) {
  Sentry.init({
    dsn,
    ...tracingOptions(),

    integrations: [
      requestDataWithoutCredentials(),
      linkTokensIntegration(),
      Sentry.httpIntegration({
        // Next.js already traces incoming requests.
        disableIncomingRequestSpans: true,
        // Spans made here would end up in Langfuse.
        spans: !isTracedByLangfuse,
        // Bodies carry chat messages, CVs, mail and passwords. The SDK attaches them by default.
        maxIncomingRequestBodySize: "none",
      }),
    ],

    beforeSendTransaction: hideRequestHeaders,

    // Set environment
    environment: process.env.NODE_ENV || "development",

    // Release tracking
    release: process.env.NEXT_PUBLIC_APP_VERSION || "dev",

    // Debug in development
    debug: false,
  });
}

// Sentry keeps the data of two requests apart through its own context manager. It registers one
// itself, except when OpenTelemetry belongs to Langfuse: the Langfuse setup registers this one.
export const contextManagerForLangfuse =
  dsn && isTracedByLangfuse ? new Sentry.SentryContextManager() : undefined;
