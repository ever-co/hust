import postgres from "postgres";

/**
 * Runs idempotent schema statements on startup.
 *
 * Has a hard 5-second timeout to prevent blocking app startup
 * when the database is unreachable.
 */
async function ensureSchema(
  databaseUrl: string,
  statements: string[],
  verified: string,
): Promise<void> {
  const timeoutMs = 5_000;

  const migration = async () => {
    const sql = postgres(databaseUrl, {
      prepare: false,
      idle_timeout: 3,
      connect_timeout: 4,
      max: 1,
    });

    try {
      for (const statement of statements) {
        await sql.unsafe(statement);
      }
      console.log(`[db] ${verified}`);
    } finally {
      await sql.end({ timeout: 2 }).catch(() => {});
    }
  };

  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Schema check timed out")), timeoutMs),
  );

  await Promise.race([migration(), timeout]);
}

/** Ensures that all expected columns of the jobs table exist. */
export async function ensureJobsColumns(databaseUrl: string): Promise<void> {
  await ensureSchema(
    databaseUrl,
    [
      `
        ALTER TABLE jobs
          ADD COLUMN IF NOT EXISTS latitude numeric,
          ADD COLUMN IF NOT EXISTS longitude numeric;
      `,
      `
        CREATE INDEX IF NOT EXISTS jobs_lat_lng_idx ON jobs (latitude, longitude);
      `,
    ],
    "Schema columns verified.",
  );
}

/**
 * Ensures that the table of the notice about new Terms exists. The names of
 * its constraints are the ones `drizzle-kit push` gives them.
 */
export async function ensureTermsNoticesTable(
  databaseUrl: string,
): Promise<void> {
  await ensureSchema(
    databaseUrl,
    [
      `
        CREATE TABLE IF NOT EXISTS "terms_notices" (
          "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
          "user_id" text NOT NULL
            CONSTRAINT "terms_notices_user_id_users_id_fk"
            REFERENCES "users"("id") ON DELETE CASCADE,
          "version" text NOT NULL,
          "url" text NOT NULL,
          "first_shown_at" timestamptz NOT NULL DEFAULT now(),
          "hidden_until" timestamptz,
          "accepted_at" timestamptz,
          CONSTRAINT "terms_notices_user_version_unique" UNIQUE ("user_id", "version")
        );
      `,
    ],
    "Terms notices table verified.",
  );
}
