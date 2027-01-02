import * as Sentry from "@sentry/nextjs";
import type { ContextManager } from "@opentelemetry/api";
import { isLangfuseConfigured } from "@ever-hust/ai/langfuse-config";
import { linkTokensSpanProcessor } from "./lib/langfuse-link-tokens";

/**
 * Next.js Instrumentation — Sentry, Startup Checks & Langfuse Tracing
 *
 * This file is automatically loaded by Next.js on server startup.
 *
 * 1. Starts Sentry (errors, and traces when Langfuse is off) if it has a DSN.
 * 2. Runs startup validation checks (env vars, cross-field rules).
 * 3. Sets up the OpenTelemetry SDK with the Langfuse span processor,
 *    which sends all AI SDK traces to Langfuse Cloud for observability.
 *
 * Environment variable required for Sentry:
 *   NEXT_PUBLIC_SENTRY_DSN - Sentry DSN, inlined at build time
 *
 * Environment variables required for tracing:
 *   LANGFUSE_PUBLIC_KEY   - Langfuse project public key
 *   LANGFUSE_SECRET_KEY   - Langfuse project secret key
 *   LANGFUSE_BASE_URL     - Langfuse host (default: https://cloud.langfuse.com)
 *
 * When tracing vars are not set, tracing is silently disabled.
 *
 * @see https://langfuse.com/docs/observability/sdk/typescript/instrumentation
 * @see https://nextjs.org/docs/app/building-your-application/optimizing/instrumentation
 */
export async function register() {
  // Only run on the server (Node.js runtime)
  if (typeof window !== "undefined") return;

  // -------------------------------------------------------------------------
  // 1. Sentry
  // -------------------------------------------------------------------------
  let sentryContextManager: ContextManager | undefined;

  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { contextManagerForLangfuse } = await import("./sentry.server.config");
    sentryContextManager = contextManagerForLangfuse;
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }

  // -------------------------------------------------------------------------
  // 2. Startup validation — validate env vars, log warnings for missing ones.
  //    Critical missing vars will throw and prevent the server from starting.
  // -------------------------------------------------------------------------
  const { runStartupChecks } = await import("./lib/startup-checks");
  runStartupChecks();

  // -------------------------------------------------------------------------
  // 2b. Ensure DB schema is up-to-date (idempotent ALTER TABLE IF NOT EXISTS)
  // -------------------------------------------------------------------------
  if (process.env.DATABASE_URL) {
    try {
      const { ensureJobsColumns, ensureTermsNoticesTable } =
        await import("@ever-hust/db/ensure-columns");
      await ensureJobsColumns(process.env.DATABASE_URL);

      // Only an installation that announces new Terms needs the table.
      const { readTermsNoticeSettings } =
        await import("./lib/terms-notice-settings");
      if (readTermsNoticeSettings().terms) {
        await ensureTermsNoticesTable(process.env.DATABASE_URL);
      }
    } catch (error) {
      console.warn(
        "[db] Schema migration failed (non-fatal):",
        error instanceof Error ? error.message : error,
      );
    }
  }

  // -------------------------------------------------------------------------
  // 3. Langfuse / OpenTelemetry tracing
  // -------------------------------------------------------------------------
  if (!isLangfuseConfigured()) {
    console.log("[langfuse] Tracing disabled — LANGFUSE keys not configured");
    return;
  }

  try {
    // Dynamic imports to avoid bundling OTEL in the client
    const { NodeSDK } = await import("@opentelemetry/sdk-node");
    const { LangfuseSpanProcessor } = await import("@langfuse/otel");

    const sdk = new NodeSDK({
      spanProcessors: [linkTokensSpanProcessor, new LangfuseSpanProcessor()],
      contextManager: sentryContextManager,
    });

    sdk.start();

    console.log("[langfuse] OpenTelemetry tracing initialized");
  } catch (error) {
    console.warn(
      "[langfuse] Failed to initialize tracing:",
      error instanceof Error ? error.message : error,
    );
  }
}

/** Reports the errors Next.js catches in routes, server components and the proxy. */
export const onRequestError = Sentry.captureRequestError;
