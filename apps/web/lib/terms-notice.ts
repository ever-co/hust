import { db, termsNotices } from "@ever-hust/db";
import { and, eq, sql } from "drizzle-orm";
import { announcedTerms, type AnnouncedTerms } from "./terms-notice-settings";

/** How many days after a user first saw the notice the new Terms apply to them. */
export const TERMS_NOTICE_DAYS = 30;

/** How many days "Later" hides the notice. */
export const TERMS_NOTICE_LATER_DAYS = 3;

/** The notice as the app shows it; the dates are ISO strings. */
export interface TermsNotice {
  version: string;
  url: string;
  /** Null until the app reports that the notice was on the screen. */
  firstShownAt: string | null;
  /** When the new Terms apply to this user if they do not accept them before. */
  appliesFrom: string;
}

interface NoticeUser {
  id: string;
  /** A string when the session comes out of its cookie. */
  createdAt: Date | string;
  isAnonymous?: boolean | null;
}

type TermsNoticeRow = typeof termsNotices.$inferSelect;
type TermsNoticeChanges = Pick<
  typeof termsNotices.$inferInsert,
  "hiddenUntil" | "acceptedAt"
>;

function addDays(moment: Date, days: number): Date {
  const date = new Date(moment);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

/** Accepted, put off for now, or already in force for this user. */
function isSettled(row: TermsNoticeRow, now: Date): boolean {
  const isAccepted = row.acceptedAt !== null;
  const isHidden = row.hiddenUntil !== null && row.hiddenUntil > now;
  const isInForce = addDays(row.firstShownAt, TERMS_NOTICE_DAYS) <= now;
  return isAccepted || isHidden || isInForce;
}

/**
 * The new Terms this user has to be told about, or null.
 *
 * A guest has no account yet, and an account opened after the new Terms were
 * published started with them: neither is told that something changed.
 */
export function termsAnnouncedTo(
  user: NoticeUser,
  now = new Date(),
): AnnouncedTerms | null {
  const terms = announcedTerms(now);
  if (!terms || user.isAnonymous) return null;

  const startedWithNewTerms = new Date(user.createdAt) >= terms.publishedAt;
  if (startedWithNewTerms) return null;
  return terms;
}

/** The notice to show this user now, or null. Reading it records nothing. */
export async function pendingTermsNotice(
  user: NoticeUser,
): Promise<TermsNotice | null> {
  const now = new Date();
  const terms = termsAnnouncedTo(user, now);
  if (!terms) return null;

  const [row] = await db
    .select()
    .from(termsNotices)
    .where(
      and(
        eq(termsNotices.userId, user.id),
        eq(termsNotices.version, terms.version),
      ),
    )
    .limit(1);
  if (row && isSettled(row, now)) return null;

  const firstShownAt = row?.firstShownAt ?? null;
  return {
    version: terms.version,
    url: terms.url,
    firstShownAt: firstShownAt?.toISOString() ?? null,
    appliesFrom: addDays(firstShownAt ?? now, TERMS_NOTICE_DAYS).toISOString(),
  };
}

function newRow(userId: string, { version, url }: AnnouncedTerms) {
  return { userId, version, url, firstShownAt: new Date() };
}

async function saveChanges(
  userId: string,
  terms: AnnouncedTerms,
  changes: TermsNoticeChanges,
  onSecondTime: Record<string, unknown> = changes,
): Promise<void> {
  await db
    .insert(termsNotices)
    .values({ ...newRow(userId, terms), ...changes })
    .onConflictDoUpdate({
      target: [termsNotices.userId, termsNotices.version],
      set: onSecondTime,
    });
}

/** Record that the notice was on the user's screen. The first time counts. */
export async function markTermsNoticeShown(
  userId: string,
  terms: AnnouncedTerms,
): Promise<void> {
  await db
    .insert(termsNotices)
    .values(newRow(userId, terms))
    .onConflictDoNothing();
}

/** Hide the notice for a few days, on every device of this user. */
export async function postponeTermsNotice(
  userId: string,
  terms: AnnouncedTerms,
): Promise<void> {
  const hiddenUntil = addDays(new Date(), TERMS_NOTICE_LATER_DAYS);
  await saveChanges(userId, terms, { hiddenUntil });
}

/** Record that the user accepted the new Terms. A repeated click keeps the first date. */
export async function acceptAnnouncedTerms(
  userId: string,
  terms: AnnouncedTerms,
): Promise<void> {
  const acceptedAt = new Date();
  const keptDate = sql`coalesce(${termsNotices.acceptedAt}, excluded.accepted_at)`;
  await saveChanges(userId, terms, { acceptedAt }, { acceptedAt: keptDate });
}
