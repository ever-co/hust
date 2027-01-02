import {
  announcedTerms,
  readTermsNoticeSettings,
} from "./terms-notice-settings";

const SETTINGS = {
  TERMS_UPDATE_NOTICE_VERSION: "2.0.0",
  TERMS_UPDATE_NOTICE_DATE: "2030-01-31",
  TERMS_UPDATE_NOTICE_URL: "https://example.com/terms",
};

describe("the settings of the notice about new Terms", () => {
  it("keep it off when nothing is set, without a complaint", () => {
    expect(readTermsNoticeSettings({})).toEqual({ terms: null, invalid: [] });
  });

  it("turn it on when all three are valid", () => {
    expect(readTermsNoticeSettings(SETTINGS)).toEqual({
      terms: {
        version: "2.0.0",
        publishedAt: new Date("2030-01-31T00:00:00.000Z"),
        url: "https://example.com/terms",
      },
      invalid: [],
    });
  });

  it.each([
    ["TERMS_UPDATE_NOTICE_VERSION", ""],
    ["TERMS_UPDATE_NOTICE_VERSION", "two"],
    ["TERMS_UPDATE_NOTICE_VERSION", "2.0"],
    ["TERMS_UPDATE_NOTICE_VERSION", "2.0.123456789012345678"],
    ["TERMS_UPDATE_NOTICE_DATE", ""],
    ["TERMS_UPDATE_NOTICE_DATE", "2030-02-31"],
    ["TERMS_UPDATE_NOTICE_DATE", "2030-02-31T22:30:00Z"],
    ["TERMS_UPDATE_NOTICE_DATE", "2030-01-31T25:00:00Z"],
    ["TERMS_UPDATE_NOTICE_DATE", "31.01.2030"],
    ["TERMS_UPDATE_NOTICE_DATE", "2030-01-31T09:00:00"],
    ["TERMS_UPDATE_NOTICE_URL", "/terms"],
    ["TERMS_UPDATE_NOTICE_URL", "javascript:alert(1)"],
    ["TERMS_UPDATE_NOTICE_URL", "https:example.com/terms"],
    ["TERMS_UPDATE_NOTICE_URL", "https://"],
  ])("keep it off, and name the setting, when %s is %j", (name, value) => {
    expect(readTermsNoticeSettings({ ...SETTINGS, [name]: value })).toEqual({
      terms: null,
      invalid: [name],
    });
  });

  it("read a time with its zone", () => {
    const { terms } = readTermsNoticeSettings({
      ...SETTINGS,
      TERMS_UPDATE_NOTICE_DATE: "2030-01-31T09:00:00+02:00",
    });
    expect(terms?.publishedAt.toISOString()).toBe("2030-01-31T07:00:00.000Z");
  });
});

describe("announcedTerms", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv, ...SETTINGS };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it("is empty until the date has come", () => {
    expect(announcedTerms(new Date("2030-01-30T23:59:59Z"))).toBeNull();
    expect(announcedTerms(new Date("2030-01-31T00:00:00Z"))?.version).toBe(
      "2.0.0",
    );
  });
});
