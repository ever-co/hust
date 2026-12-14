"use client";

import { authClient } from "@ever-hust/auth/client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useAppTranslations } from "@/hooks/use-app-translations";

/**
 * Frictionless trial entry. Reached from the marketing site (hust.so) hero:
 * `app.hust.so/try?m=<message>`. Creates an anonymous session (no signup /
 * LinkedIn) and hands the message to the chat, which auto-sends it so the
 * guest immediately sees the AI respond. The dashboard then nudges them to
 * sign up to keep their progress. A guest never passes the sign-in page, so
 * the Terms and the Privacy Policy are named here.
 */
function TryFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const started = useRef(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const m = params.get("m") ?? "";
    const dest = m
      ? `/dashboard?m=${encodeURIComponent(m)}&trial=1`
      : "/dashboard?trial=1";

    (async () => {
      try {
        // Reuse an existing session if the visitor already has one. A signed-in
        // (non-guest) user then only gets the text pre-filled (lib/deep-link.ts).
        const { data } = await authClient.getSession();
        if (!data?.session) {
          const res = (await authClient.signIn.anonymous()) as {
            error?: unknown;
          };
          if (res?.error) throw new Error("anonymous sign-in failed");
        }
        router.replace(dest);
      } catch {
        setErrored(true);
        setTimeout(
          () => router.replace(`/login?callbackUrl=${encodeURIComponent(dest)}`),
          1600,
        );
      }
    })();
  }, [params, router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <div
        className="h-10 w-10 animate-spin rounded-full border-2 border-muted border-t-primary"
        aria-hidden
      />
      <p className="text-lg font-medium">
        {errored ? "Taking you to sign in…" : "Setting up your workspace…"}
      </p>
      <p className="max-w-sm text-sm text-muted-foreground">
        {errored
          ? "We couldn't start a guest session — you can continue by signing in."
          : "Starting a free guest session — no signup required."}
      </p>
      {!errored && <TermsLine />}
    </main>
  );
}

/**
 * Stands at the foot of the screen, out of the way of the block in the middle. Fixed: a phone's toolbar
 * covers the foot of a page that is `min-h-screen` high.
 */
function TermsLine() {
  const t = useAppTranslations("try");
  return (
    <p className="fixed inset-x-0 bottom-6 px-6 text-xs text-muted-foreground">
      {t.rich("terms", {
        terms: (words) => <LegalLink href="/terms">{words}</LegalLink>,
        privacy: (words) => <LegalLink href="/privacy">{words}</LegalLink>,
      })}
    </p>
  );
}

/** Opens in a new tab: this page moves on to the chat by itself. */
function LegalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline hover:text-foreground"
    >
      {children}
    </a>
  );
}

export default function TryPage() {
  return (
    <Suspense fallback={null}>
      <TryFlow />
    </Suspense>
  );
}
