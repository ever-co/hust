// Sentry for the edge runtime. Loaded by register() in instrumentation.ts.
import * as Sentry from "@sentry/nextjs";
import { linkTokensIntegration } from "./lib/sentry-link-tokens";
import { hideRequestHeaders, requestDataWithoutCredentials } from "./lib/sentry-request-data";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,

    integrations: [requestDataWithoutCredentials(), linkTokensIntegration()],

    beforeSendTransaction: hideRequestHeaders,

    // Performance Monitoring
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

    // Set environment
    environment: process.env.NODE_ENV || "development",

    // Release tracking
    release: process.env.NEXT_PUBLIC_APP_VERSION || "dev",
  });
}
