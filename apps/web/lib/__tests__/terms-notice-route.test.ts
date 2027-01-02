/**
 * /api/user/terms-notice: an account opened before the new Terms is told about
 * them, the answer is stored with the user, the version and the time, and an
 * installation without the settings never shows anything.
 *
 * The db below is an in-memory terms_notices table. It answers the statements
 * of lib/terms-notice.ts: one row per user and version, and an upsert that
 * keeps the first acceptance. The SQL itself is checked by the last test.
 */
type Row = {
  userId: string;
  version: string;
  url: string;
  firstShownAt: Date;
  hiddenUntil: Date | null;
  acceptedAt: Date | null;
};

const mockRows: Row[] = [];
const mockUser = {
  id: "user-1",
  createdAt: new Date("2029-06-01T00:00:00Z") as Date | string,
  isAnonymous: false,
};
const mockDb = { fails: false };

const mockFind = (values: Partial<Row>) =>
  mockRows.find(
    (row) => row.userId === values.userId && row.version === values.version,
  );

jest.mock("@ever-hust/db", () => {
  const { termsNotices } = jest.requireActual("@ever-hust/db/schema");
  const { PgDialect } = jest.requireActual("drizzle-orm/pg-core");
  return {
    termsNotices,
    db: {
      select: () => ({
        from: () => ({
          where: (condition: never) => ({
            limit: async () => {
              if (mockDb.fails) throw new Error("no such table");
              const { params } = new PgDialect().sqlToQuery(condition);
              const [userId, version] = params as string[];
              const row = mockFind({ userId, version });
              if (!row) return [];
              return [{ ...row }];
            },
          }),
        }),
      }),
      insert: () => ({
        values: (values: Partial<Row>) => ({
          onConflictDoNothing: async () => {
            if (mockDb.fails) throw new Error("no such table");
            if (!mockFind(values)) mockInsert(values);
          },
          onConflictDoUpdate: async ({ set }: { set: Partial<Row> }) => {
            if (mockDb.fails) throw new Error("no such table");
            const row = mockFind(values);
            if (!row) mockInsert(values);
            else if (set.hiddenUntil) row.hiddenUntil = set.hiddenUntil;
            else row.acceptedAt ??= values.acceptedAt ?? null;
          },
        }),
      }),
    },
  };
});

function mockInsert(values: Partial<Row>) {
  mockRows.push({ hiddenUntil: null, acceptedAt: null, ...values } as Row);
}

jest.mock("../get-session-user", () => ({
  requireSessionUser: async () => mockUser,
}));
jest.mock("../rate-limit", () => ({ applyRateLimit: () => null }));

import { GET, POST } from "../../app/api/user/terms-notice/route";

const originalEnv = process.env;

const readNotice = async () => {
  const res = await GET();
  const body = (await res.json()) as { notice?: unknown };
  return body.notice;
};
const answer = (event: string, version = "2.0.0") =>
  POST(
    new Request("http://localhost/api/user/terms-notice", {
      method: "POST",
      body: JSON.stringify({ event, version }),
    }),
  );

beforeEach(() => {
  process.env = {
    ...originalEnv,
    TERMS_UPDATE_NOTICE_VERSION: "2.0.0",
    TERMS_UPDATE_NOTICE_DATE: "2030-01-31",
    TERMS_UPDATE_NOTICE_URL: "https://example.com/terms",
  };
  mockRows.length = 0;
  mockDb.fails = false;
  mockUser.createdAt = new Date("2029-06-01T00:00:00Z");
  mockUser.isAnonymous = false;
  jest.useFakeTimers({ now: new Date("2030-02-01T10:00:00Z") });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  process.env = originalEnv;
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("the notice about new Terms", () => {
  it("tells an existing account, and reading it records nothing", async () => {
    expect(await readNotice()).toEqual({
      version: "2.0.0",
      url: "https://example.com/terms",
      firstShownAt: null,
      appliesFrom: "2030-03-03T10:00:00.000Z",
    });
    expect(mockRows).toEqual([]);
  });

  it("stays off without the settings, and before the date", async () => {
    jest.setSystemTime(new Date("2030-01-30T10:00:00Z"));
    expect(await readNotice()).toBeNull();

    process.env = { ...originalEnv };
    jest.setSystemTime(new Date("2030-02-01T10:00:00Z"));
    expect(await readNotice()).toBeNull();
    expect((await answer("accept")).status).toBe(409);
    expect(mockRows).toEqual([]);
  });

  it("says nothing to a guest, or to an account opened with the new Terms, and stores nothing for them", async () => {
    mockUser.isAnonymous = true;
    expect(await readNotice()).toBeNull();
    expect((await answer("accept")).status).toBe(409);

    mockUser.isAnonymous = false;
    // The session that comes out of its cookie has the date as a string.
    mockUser.createdAt = "2030-01-31T00:00:00.000Z";
    expect(await readNotice()).toBeNull();
    expect((await answer("shown")).status).toBe(409);
    expect(mockRows).toEqual([]);
  });

  it("counts the 30 days from the first time it was on the screen", async () => {
    const res = await answer("shown");
    expect(await res.json()).toMatchObject({
      notice: {
        firstShownAt: "2030-02-01T10:00:00.000Z",
        appliesFrom: "2030-03-03T10:00:00.000Z",
      },
    });

    jest.setSystemTime(new Date("2030-02-05T10:00:00Z"));
    await answer("shown");
    expect(await readNotice()).toMatchObject({
      firstShownAt: "2030-02-01T10:00:00.000Z",
      appliesFrom: "2030-03-03T10:00:00.000Z",
    });

    jest.setSystemTime(new Date("2030-03-03T10:00:00Z"));
    expect(await readNotice()).toBeNull();
  });

  it("comes back three days after Later", async () => {
    await answer("shown");
    await answer("later");
    expect(await readNotice()).toBeNull();

    jest.setSystemTime(new Date("2030-02-04T10:00:00Z"));
    expect(await readNotice()).toMatchObject({
      firstShownAt: "2030-02-01T10:00:00.000Z",
    });
  });

  it("stores who accepted which version when, and keeps the first date", async () => {
    await answer("shown");
    expect((await answer("accept")).status).toBe(200);
    jest.setSystemTime(new Date("2030-02-05T10:00:00Z"));
    await answer("accept");

    expect(mockRows).toEqual([
      {
        userId: "user-1",
        version: "2.0.0",
        url: "https://example.com/terms",
        firstShownAt: new Date("2030-02-01T10:00:00Z"),
        hiddenUntil: null,
        acceptedAt: new Date("2030-02-01T10:00:00Z"),
      },
    ]);
    expect(await readNotice()).toBeNull();
  });

  it("refuses another version, and an unknown answer", async () => {
    expect((await answer("accept", "1.0.0")).status).toBe(409);
    expect((await answer("refuse")).status).toBe(400);
    expect(mockRows).toEqual([]);
  });

  it("answers an error when nothing could be stored", async () => {
    mockDb.fails = true;
    expect((await GET()).status).toBe(500);
    expect((await answer("accept")).status).toBe(500);
  });
});

it("keeps the first acceptance in the SQL of the upsert", async () => {
  const { drizzle } = jest.requireActual("drizzle-orm/pg-proxy");
  const statements: string[] = [];
  const realDb = drizzle(async (statement: string) => {
    statements.push(statement);
    return { rows: [] };
  });
  const { db } = jest.requireMock("@ever-hust/db");
  jest.spyOn(db, "insert").mockImplementation((table) => realDb.insert(table));

  await answer("accept");
  expect(statements).toHaveLength(1);
  expect(statements[0]).toContain(
    'on conflict ("user_id","version") do update set "accepted_at" = ' +
      'coalesce("terms_notices"."accepted_at", excluded.accepted_at)',
  );
});
