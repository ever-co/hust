import type { Breadcrumb, BrowserOptions } from "@sentry/nextjs";

type SentrySpan = Parameters<NonNullable<BrowserOptions["beforeSendSpan"]>>[0];

/**
 * The SDK describes an element by its path, labels included: `li > button[aria-label="Remove
 * Marie"]`. Our labels hold names, e-mail addresses and chat messages. The match runs from the
 * first label to the last one on purpose: a label may contain quotes, brackets or ` > ` itself.
 */
const LABELS = /\[(?:aria-label|title|alt)=".*"\]/s;

function withoutLabels(elementPath: string): string {
  return elementPath.replace(LABELS, "");
}

/** For `beforeBreadcrumb`: the clicks and key presses listed on an error. */
export function hideLabelsInBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const isInteraction = breadcrumb.category?.startsWith("ui.");
  if (isInteraction && breadcrumb.message) {
    breadcrumb.message = withoutLabels(breadcrumb.message);
  }
  return breadcrumb;
}

/** For `beforeSendSpan`: page speed measurements name the element they are about. */
export function hideLabelsInSpan(span: SentrySpan): SentrySpan {
  if (span.description) {
    span.description = withoutLabels(span.description);
  }
  for (const [key, value] of Object.entries(span.data)) {
    if (typeof value === "string") span.data[key] = withoutLabels(value);
  }
  return span;
}
