import type { TelemetrySettings } from "ai";
import { isLangfuseConfigured } from "./langfuse-config";

/** What a call says about itself: which feature ran, and for whom. */
export type CallTelemetry = Pick<TelemetrySettings, "functionId" | "metadata">;

/**
 * `experimental_telemetry` for an AI SDK call.
 *
 * Prompts and answers carry CVs, mail and chat text, and the metadata says whose they are.
 * They go on the spans only when Langfuse collects them. Without Langfuse the spans go to
 * Sentry (when it has a DSN), which gets the feature's name and the timing. With Langfuse,
 * Sentry gets no spans at all (apps/web/sentry.server.config.ts).
 */
export function aiTelemetry({ functionId, metadata }: CallTelemetry): TelemetrySettings {
  if (!isLangfuseConfigured()) {
    return { isEnabled: true, recordInputs: false, recordOutputs: false, functionId };
  }

  return { isEnabled: true, recordInputs: true, recordOutputs: true, functionId, metadata };
}
