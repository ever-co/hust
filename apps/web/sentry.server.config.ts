// Sentry for the Node.js server. Loaded by register() in instrumentation.ts.
import * as Sentry from "@sentry/nextjs";
import { requestDataWithoutCredentials } from "./lib/sentry-request-data";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

// Without a DSN init() would still take the global tracer provider from Langfuse.
if (dsn) {
  Sentry.init({
    dsn,

    // Performance Monitoring
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

    integrations: [
      requestDataWithoutCredentials(),
      Sentry.httpIntegration({
        // Next.js already traces incoming requests.
        disableIncomingRequestSpans: true,
        // Bodies carry chat messages, CVs, mail and passwords. The SDK attaches them by default.
        maxIncomingRequestBodySize: "none",
      }),
    ],

    // Set environment
    environment: process.env.NODE_ENV || "development",

    // Release tracking
    release: process.env.NEXT_PUBLIC_APP_VERSION || "dev",

    // Debug in development
    debug: false,
  });
}
