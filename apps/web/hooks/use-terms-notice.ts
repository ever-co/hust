"use client";

import { useCallback, type Dispatch } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { TermsNotice } from "../lib/terms-notice";
import { watchOnScreen } from "../lib/watch-on-screen";

const NOTICE_URL = "/api/user/terms-notice";
const ONE_HOUR_MS = 60 * 60 * 1000;

/** What the user did with the notice: it came on their screen, they put it off, or they accepted. */
export type TermsNoticeEvent = "shown" | "later" | "accept";

/** Receives the notice to show from now on, or null for none. */
export type TermsNoticeListener = Dispatch<TermsNotice | null>;

async function requestNotice(init?: RequestInit): Promise<TermsNotice | null> {
  const res = await fetch(NOTICE_URL, init);
  if (!res.ok) throw new Error(`The notice answered ${res.status}`);
  const body: { notice?: TermsNotice | null } = await res.json();
  return body.notice ?? null;
}

/** Stores what the user did, and answers the notice to show from now on. */
export function reportTermsNotice(
  event: TermsNoticeEvent,
  version: string,
): Promise<TermsNotice | null> {
  return requestNotice({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, version }),
  });
}

/**
 * Tells the server once the notice is on the screen: the 30 days start then,
 * and it answers the day that counts. Returns the function that stops it.
 */
export function reportWhenSeen(
  element: Element,
  version: string,
  onAnswer: TermsNoticeListener,
): () => void {
  let isGone = false;
  const stopWatching = watchOnScreen(element, () => {
    reportTermsNotice("shown", version)
      .then((notice) => {
        // A late answer must not bring back a notice that was put off or accepted.
        if (!isGone) onAnswer(notice);
      })
      // If this is lost, the next visit reports it again.
      .catch(() => undefined);
  });
  return () => {
    isGone = true;
    stopWatching();
  };
}

/**
 * The notice about new Terms for the signed-in user.
 *
 * While it loads, and when it cannot be read, there is no notice. After an
 * hour the next page, or coming back to the tab, asks again: "Later" is over
 * after a few days, and the user may have answered on another device.
 */
export function useTermsNotice(userId: string | undefined) {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["terms-notice", userId],
    queryFn: () => requestNotice(),
    enabled: userId !== undefined,
    staleTime: ONE_HOUR_MS,
    retry: false,
  });

  const setNotice = useCallback(
    (notice: TermsNotice | null) =>
      queryClient.setQueryData(["terms-notice", userId], notice),
    [queryClient, userId],
  );

  return { notice: data ?? null, setNotice };
}
