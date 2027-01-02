"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { useSession } from "@ever-hust/auth/client";
import { Button } from "@ever-hust/ui/button";
import { useAppTranslations } from "@/hooks/use-app-translations";
import { reportTermsNotice, useTermsNotice } from "@/hooks/use-terms-notice";
import type { TermsNotice as Notice } from "@/lib/terms-notice";
import { watchOnScreen } from "@/lib/watch-on-screen";

interface TermsNoticeBandProps {
  notice: Notice;
  onChange: (notice: Notice | null) => void;
}

function TermsNoticeBand({ notice, onChange }: TermsNoticeBandProps) {
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const t = useAppTranslations("termsNotice");
  const locale = useLocale();
  const title = useRef<HTMLHeadingElement>(null);
  const { version, url, appliesFrom } = notice;
  const isNew = notice.firstShownAt === null;

  useEffect(() => {
    if (!title.current || !isNew) return;

    // The 30 days start now, so the server answers the day that counts.
    // If this is lost, the next visit reports it again.
    return watchOnScreen(title.current, () => {
      reportTermsNotice("shown", version)
        .then(onChange)
        .catch(() => undefined);
    });
  }, [isNew, version, onChange]);

  const accept = async () => {
    if (state === "saving") return;
    setState("saving");
    try {
      onChange(await reportTermsNotice("accept", version));
    } catch {
      setState("failed");
    }
  };

  const later = () => {
    onChange(null);
    reportTermsNotice("later", version).catch(() => undefined);
  };

  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(appliesFrom));
  const isSaving = state === "saving";
  let acceptLabel: "accept" | "accepting" = "accept";
  if (isSaving) acceptLabel = "accepting";

  return (
    <section
      aria-labelledby="terms-notice-title"
      data-testid="terms-notice"
      className="@container border-b bg-card text-card-foreground"
    >
      {/* On a phone the menu button floats over the top left corner of the page. */}
      <div className="flex flex-col gap-3 py-3 pl-16 pr-4 md:pl-4 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-6">
        <div className="min-w-0 text-sm leading-5">
          <h2 ref={title} id="terms-notice-title" className="font-medium">
            {t("title")}
          </h2>
          <p className="text-muted-foreground">
            {t("inForce", { date })}{" "}
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline underline-offset-4"
            >
              {t("read")}
            </a>
          </p>
          {state === "failed" && (
            <p className="text-red-600 dark:text-red-400">{t("failed")}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            size="sm"
            data-testid="terms-notice-accept"
            aria-disabled={isSaving}
            onClick={accept}
          >
            {t(acceptLabel)}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            data-testid="terms-notice-later"
            onClick={later}
          >
            {t("later")}
          </Button>
        </div>
      </div>
    </section>
  );
}

/**
 * Tells an account about new Terms of Service, above the page, with a link and
 * a button to accept them. It blocks nothing. The server decides whether there
 * is a notice, and keeps when it was first shown, put off or accepted.
 */
export function TermsNotice() {
  const { data: session } = useSession();
  const { notice, setNotice } = useTermsNotice(session?.user?.id);

  // Always in the page, so that a screen reader hears the notice, or an error, when it appears.
  return (
    <div aria-live="polite" className="shrink-0">
      {notice && <TermsNoticeBand notice={notice} onChange={setNotice} />}
    </div>
  );
}
