"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

/**
 * Reports the error an error screen (error.tsx, global-error.tsx) received to Sentry. React counts
 * a caught error as handled, so the browser SDK does not see it.
 *
 * An error with a digest was thrown on the server, where onRequestError already reported it.
 */
export function useReportError(error: Error & { digest?: string }) {
  useEffect(() => {
    if (error.digest) return;
    Sentry.captureException(error);
  }, [error]);
}
