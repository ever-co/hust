import { integer, pgTable, text, timestamp, unique } from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * What happened with the notice about new Terms of Service: one row per user
 * and version, written once the notice was on the user's screen. The 30 days
 * until the new Terms apply run from `firstShownAt`, which never changes.
 */
export const termsNotices = pgTable(
  "terms_notices",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    /** Where the user could read that version. */
    url: text("url").notNull(),
    firstShownAt: timestamp("first_shown_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    hiddenUntil: timestamp("hidden_until", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [unique("terms_notices_user_version_unique").on(t.userId, t.version)],
);
