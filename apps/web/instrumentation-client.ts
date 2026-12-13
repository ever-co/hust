// Sentry for the browser. Next.js loads this file before the app starts.
import * as Sentry from "@sentry/nextjs";
import { hideLabelsInBreadcrumb, hideLabelsInSpan } from "./lib/sentry-element-labels";
import { linkTokensIntegration } from "./lib/sentry-link-tokens";
import { recordingWithoutLinkTokens } from "./lib/sentry-recording";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,

    // Performance Monitoring
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

    // Keep the browser's trace off the API calls: the server would take it over, and Langfuse
    // would lose every chat the browser did not sample and merge the rest into one trace per page.
    tracePropagationTargets: [],

    // Session Replay — only in production
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,

    // Set environment
    environment: process.env.NODE_ENV,

    // Enable debug in development
    debug: process.env.NODE_ENV === "development",

    // Release tracking
    release: process.env.NEXT_PUBLIC_APP_VERSION ?? "dev",

    beforeBreadcrumb: hideLabelsInBreadcrumb,
    beforeSendSpan: hideLabelsInSpan,

    // Filter out known non-actionable errors
    beforeSend(event) {
      // Ignore ResizeObserver loop errors (browser noise)
      if (event.message?.includes("ResizeObserver loop")) {
        return null;
      }
      return event;
    },

    // Integrations
    integrations: [
      linkTokensIntegration(),
      // The pages show CVs, mail and chats: a recording keeps the layout and the clicks, and
      // every character becomes a "*". The SDK leaves `alt` out of its own list.
      recordingWithoutLinkTokens({
        maskAllText: true,
        maskAllInputs: true,
        maskAttributes: ["title", "placeholder", "aria-label", "alt"],
        blockAllMedia: false,
      }),
    ],
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
